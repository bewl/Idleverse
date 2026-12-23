import type { LicencesHeld } from '@/types/licence.types';
import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import type { FocusId } from '@/game/focus/focus.config';
import { acceptContract, contractOffers } from '@/game/paths/contracts';
import { freeLeaders } from '@/game/paths/leaders';
import { withPaths } from '@/game/paths/ranks';
import { workingRegions } from '@/game/paths/regions';
import { firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { PATROL_ENGAGE_RATIO } from '@/game/systems/combat/combat.config';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { selectLeads, type Lead, type LeadOrder } from '@/game/selectors/leads';

const leadsOf = (state: GameState, only?: FocusId, dismissed: ReadonlySet<string> = new Set()) => selectLeads(state, generateGalaxy(state.galaxy.seed), dismissed, 30, only);
const orderOf = <T extends LeadOrder['type']>(leads: readonly Lead[], type: T) => leads.map(lead => lead.order).find((order): order is Extract<LeadOrder, { type: T }> => order.type === type);
const licensed = (state: GameState, licences: LicencesHeld): GameState => ({ ...state, licences: { ...state.licences, ...licences } });
const fighters = (ranks: Parameters<typeof rankedCorp>[1], count = 12) => licensed(withCruisers(rankedCorp('mercenary', ranks), count), { patrol: 1, raid: 1, destroyers: 1, cruisers: 1 });

describe('leads from the paths', () => {
  it('stay away before any rank opens something', () => {
    const kinds = leadsOf(rankedCorp('trader', {})).map(lead => lead.kind);
    expect(kinds).not.toContain('contract');
    expect(kinds).not.toContain('credit');
    expect(kinds).not.toContain('charter');
  });

  it('only name a leader the fleet can beat', () => {
    const state = fighters({ mercenary: 2 });
    const hunt = orderOf(leadsOf(state), 'hunt');
    const rating = computeFleetCombatRating(state, firstFleet(state));
    const beatable = workingRegions(state).flatMap(region => freeLeaders(state, region)).filter(leader => rating >= leader.strength * PATROL_ENGAGE_RATIO);
    expect(!!hunt).toBe(beatable.length > 0);
    if (hunt) expect(beatable.map(leader => leader.id)).toContain(hunt.leaderId);
    expect(orderOf(leadsOf(rankedCorp('mercenary', { mercenary: 2 })), 'hunt')).toBeUndefined();
  });

  it('give one fleet one job', () => {
    const state = fighters({ mercenary: 4, explorer: 4, trader: 4, industrialist: 4 });
    const fleets = leadsOf(state).filter(lead => lead.fleetId && !lead.problem).map(lead => lead.fleetId);
    expect(new Set(fleets).size).toBe(fleets.length);
  });

  it('point at a contract that can be taken as suggested', () => {
    const state = fighters({ mercenary: 3 }, 30);
    const taken = leadsOf(state, 'mercenary').map(lead => lead.order).filter(order => order.type === 'acceptContract');
    for (const order of taken) expect(order.type === 'acceptContract' && acceptContract(state, order.offerId, order.fleetId)).toBeTruthy();
    expect(contractOffers(state).length).toBeGreaterThan(0);
  });

  it('take an order, then hand the goods over once they are in stock', () => {
    const state = licensed(rankedCorp('industrialist', { industrialist: 2 }), { factory: 1, electronics: 1, 'tech-parts': 1 });
    const offer = contractOffers(state).find(entry => entry.kind === 'bulk')!;
    const open = acceptContract(state, offer.id, null)!;
    expect(orderOf(leadsOf(open), 'deliverContract')).toBeUndefined();
    const stocked = { ...open, resources: { ...open.resources, [offer.resourceId!]: offer.units! } };
    expect(orderOf(leadsOf(stocked), 'deliverContract')).toBeDefined();
  });

  it('keep promised goods out of sell suggestions', () => {
    const state = licensed(rankedCorp('industrialist', { industrialist: 2 }), { factory: 1, electronics: 1, 'tech-parts': 1 });
    const offer = contractOffers(state).find(entry => entry.kind === 'bulk')!;
    const open = acceptContract(state, offer.id, null)!;
    const stocked = { ...open, resources: { ...open.resources, [offer.resourceId!]: offer.units! } };
    const sells = leadsOf(stocked).map(lead => lead.order).filter(order => order.type === 'sell' && order.resourceId === offer.resourceId);
    expect(sells).toEqual([]);
  });

  it('list one path when asked to', () => {
    const state = { ...fighters({ mercenary: 4, trader: 4 }) };
    const both = { ...state, corp: { ...state.corp, focuses: ['mercenary', 'trader'] as FocusId[] } };
    expect(leadsOf(both, 'mercenary').some(lead => lead.kind === 'credit')).toBe(false);
  });

  it('remind of charter points left to spend', () => {
    const state = rankedCorp('trader', { trader: 5 });
    const charter = { regionIndex: 0, systemId: 'none', openedAt: 0, points: 2, plan: { steps: { war: 0, survey: 0, port: 0, forge: 0 }, quiet: [] } };
    expect(orderOf(leadsOf(withPaths(state, { charters: [charter] })), 'openPaths')).toEqual({ type: 'openPaths', tab: 'charters' });
  });
});

describe('charter points left over', () => {
  it('are among the five moves shown, even when every path has work', () => {
    const base = fighters({ mercenary: 5, explorer: 5, trader: 5, industrialist: 5 });
    const charter = { regionIndex: 0, systemId: 'home', openedAt: 0, points: 7, plan: { steps: { war: 3, survey: 0, port: 0, forge: 0 }, quiet: [] } };
    const state = withPaths({ ...base, corp: { ...base.corp, moreFocuses: ['explorer', 'trader', 'industrialist'] } }, { charters: [charter] });
    expect(selectLeads(state, generateGalaxy(state.galaxy.seed)).map(lead => lead.title)).toContainEqual(expect.stringContaining('Spend 4 charter points'));
  });
});
