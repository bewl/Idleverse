import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import type { Contract } from '@/types/paths.types';
import { foundCorporation } from '@/game/focus/founding';
import type { FocusId } from '@/game/focus/focus.config';
import { runTick } from '@/game/core/tickRunner';
import { RANK_STEPS, countPath, pathCount, pathsOf } from '@/game/paths/ranks';
import { MAX_CONTRACTS, acceptContract, contractFleetBlocker, contractOffers, contractWorth, deliverContract, dropContract, offersChangeAt, supplySource, unitsReady } from '@/game/paths/contracts';
import { openContracts, promisedUnits, unitsLeft } from '@/game/paths/contract.rules';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { baseSystemId, systemsWithin } from '@/game/paths/places';
import { withCruisers } from '@/game/paths/testing';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';

const HOUR_MS = 3_600_000;
const withRank = (state: GameState, focus: FocusId, rank: number): GameState =>
  RANK_STEPS[focus].filter(step => step.rank <= rank).reduce((s, step) => countPath(s, step.counter, step.goal), state);

function ready(focus: FocusId, rank: number): GameState {
  const state = withRank(foundCorporation({ name: 'Test', motto: '', focus }), focus, rank);
  const visitedSystems = { ...state.galaxy.visitedSystems };
  for (const system of systemsWithin(state.galaxy.seed, baseSystemId(state), 8)) visitedSystems[system.id] = true;
  return { ...state, resources: { ...state.resources, credits: 5_000_000 }, galaxy: { ...state.galaxy, visitedSystems } };
}

const offersOf = (state: GameState, kind: Contract['kind']) => contractOffers(state).filter(offer => offer.kind === kind);
const fleetIdOf = (state: GameState) => Object.keys(state.systems.fleet.fleets)[0];
const run = (state: GameState, hours: number, step = 60) => {
  let s = state;
  for (let i = 0; i < hours * 3600 / step; i++) s = runTick(s, step).newState;
  return s;
};

describe('contract offers', () => {
  it('shows nothing before a rank opens it, then three of that kind', () => {
    expect(contractOffers(ready('industrialist', 1))).toEqual([]);
    expect(offersOf(ready('industrialist', 2), 'bulk')).toHaveLength(3);
    expect(offersOf(ready('industrialist', 2), 'tech')).toHaveLength(0);
    expect(offersOf(ready('industrialist', 3), 'tech')).toHaveLength(3);
    expect(offersOf(ready('mercenary', 3), 'protect')).toHaveLength(3);
    expect(offersOf(ready('trader', 3), 'supply')).toHaveLength(3);
  });

  it('stays the same until the board changes', () => {
    const state = ready('trader', 3);
    const later = { ...state, lastUpdatedAt: offersChangeAt(state.lastUpdatedAt) - 1 };
    expect(contractOffers(later)).toEqual(contractOffers(state));
    expect(contractOffers({ ...state, lastUpdatedAt: offersChangeAt(state.lastUpdatedAt) }).map(offer => offer.id)).not.toEqual(contractOffers(state).map(offer => offer.id));
  });

  it('pays more than any market does, and asks harder guard work for more pay', () => {
    const trader = ready('trader', 3);
    for (const offer of offersOf(trader, 'supply')) expect(offer.unitPrice!).toBeGreaterThan(getLocalPrice(trader, offer.resourceId!, offer.systemId));
    const guards = offersOf(ready('mercenary', 3), 'protect');
    expect(guards[2].minRating!).toBeGreaterThan(guards[0].minRating!);
    expect(contractWorth(guards[2])).toBeGreaterThan(0);
  });

  it('offers warships only to a corporation at rank 3 in both paths', () => {
    expect(offersOf(ready('industrialist', 3), 'warship')).toHaveLength(0);
    expect(offersOf(withRank(ready('industrialist', 3), 'mercenary', 3), 'warship')).toHaveLength(1);
  });
});

describe('orders filled from stock', () => {
  it('takes parts of an order by hand, keeps promised goods from auto-sell and closes when full', () => {
    const base = ready('industrialist', 2);
    const offer = offersOf(base, 'bulk')[0];
    const taken = acceptContract(base, offer.id, null)!;
    expect(contractOffers(taken).some(entry => entry.id === offer.id)).toBe(false);
    expect(acceptContract(taken, offer.id, null)).toBeNull();
    expect(promisedUnits(taken, offer.resourceId!)).toBe(offer.units);
    const part = Math.max(1, Math.floor(offer.units! / 2));
    const stocked = { ...taken, resources: { ...taken.resources, [offer.resourceId!]: part } };
    expect(unitsReady(stocked, openContracts(stocked)[0])).toBe(part);
    const half = deliverContract(stocked, offer.id)!;
    expect(half.resources.credits).toBe(taken.resources.credits + Math.round(part * offer.unitPrice!));
    expect(half.resources[offer.resourceId!]).toBe(0);
    expect(unitsLeft(openContracts(half)[0])).toBe(offer.units! - part);
    const full = runTick({ ...half, resources: { ...half.resources, [offer.resourceId!]: offer.units! } }, 1);
    expect(openContracts(full.newState)).toEqual([]);
    expect(pathCount(full.newState, 'bulkDelivered')).toBe(1);
    expect(full.pathNews?.[0].title).toContain('Bulk order filled');
    expect(full.newState.resources[offer.resourceId!]).toBe(part);
    expect(Object.values(pathsOf(full.newState).influence ?? {})).toEqual([2]);
  });

  it('ends late orders and allows only so many at once', () => {
    let state = ready('industrialist', 3);
    for (const offer of contractOffers(state).slice(0, MAX_CONTRACTS)) state = acceptContract(state, offer.id, null)!;
    expect(openContracts(state)).toHaveLength(MAX_CONTRACTS);
    const late = runTick({ ...state, lastUpdatedAt: state.lastUpdatedAt + 100 * HOUR_MS }, 1);
    expect(openContracts(late.newState)).toEqual([]);
    expect(pathCount(late.newState, 'bulkDelivered')).toBe(pathCount(state, 'bulkDelivered'));
  });
});

describe('protection', () => {
  it('pays by the hour while the fleet stands guard, then sends it back to roaming patrol', () => {
    const base = ready('mercenary', 3);
    const fleetId = fleetIdOf(base);
    const weak = offersOf(base, 'protect')[2];
    expect(contractFleetBlocker(base, { ...weak, minRating: 10_000 }, fleetId)).toContain('Rating');
    const offer = offersOf(base, 'protect')[0];
    const strong = withCruisers(base, 14);
    expect(computeFleetCombatRating(strong, fleetId)).toBeGreaterThan(offer.minRating!);
    const taken = acceptContract(strong, offer.id, fleetId)!;
    const done = run(taken, offer.dueHours - 1);
    expect(openContracts(done)).toEqual([]);
    expect(pathCount(done, 'protectionDone')).toBe(1);
    expect(done.systems.fleet.fleets[fleetId].combatOrder?.anchorSystemId).toBe(offer.systemId);
  });
});

describe('supply', () => {
  it('flies its own route, is paid the contract price and ends with the contract', () => {
    const base = ready('trader', 3);
    const fleetId = fleetIdOf(base);
    const offer = offersOf(base, 'supply')[0];
    expect(supplySource(base, offer)).not.toBeNull();
    const small = { ...offer, units: 40 };
    const taken = acceptContract(base, offer.id, fleetId)!;
    const eased: GameState = { ...taken, paths: { ...taken.paths!, contracts: [{ ...openContracts(taken)[0], units: small.units }] } };
    const routes = eased.systems.fleet.tradeRoutes!;
    expect(routes).toHaveLength(1);
    const done = run(eased, 10);
    expect(pathCount(done, 'supplyFilled')).toBe(1);
    expect(done.systems.fleet.tradeRoutes).toEqual([]);
    expect(done.resources.credits).toBeGreaterThan(base.resources.credits);
  });

  it('can be given up', () => {
    const base = ready('trader', 3);
    const taken = acceptContract(base, offersOf(base, 'supply')[0].id, fleetIdOf(base))!;
    const dropped = run(dropContract(taken, openContracts(taken)[0].id)!, 6);
    expect(dropped.systems.fleet.tradeRoutes).toEqual([]);
  });
});
