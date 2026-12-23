import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState, TradeRoute } from '@/types/game.types';
import { FOCUS_DEFINITIONS, FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { CORP_NAME_MAX, createUnfoundedState, foundCorporation } from '@/game/focus/founding';
import { FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { systemById } from '@/game/galaxy/jumpGraph';
import { STARTING_SYSTEM_ID } from '@/game/galaxy/charted';
import { leadSystemIds, selectLeads, type Lead, type LeadKind } from '@/game/selectors/leads';
import { SHIP_RESOURCE_IDS } from '@/game/resources/resourceRegistry';
import { buildHqCards } from '@/game/selectors/hq';
import { PATROL_REGROUP_SECONDS } from '@/game/systems/combat/combat.config';
import { fleetReadyToFightAt } from '@/game/systems/combat/combat.logic';
import { affordableUnits, getLocalPrice } from '@/game/systems/market/market.logic';
import { useGameStore } from '@/stores/gameStore';
import { FOCUS_FACT_LABELS, foundingFacts } from '@/ui/features/founding/focusFacts';

const NOW = new Date('2026-12-22T08:00:00Z').getTime();
const found = (focus: FocusId): GameState => foundCorporation({ name: 'Iron Lantern', motto: 'Onward', focus });
const starter = (state: GameState) => state.systems.fleet.fleets['fleet-starter'];
const store = () => useGameStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => vi.useRealTimers());

function tickSeconds(seconds: number, step = 10): void {
  for (let passed = 0; passed < seconds; passed += step) {
    vi.setSystemTime(Date.now() + step * 1000);
    store().tick(step);
  }
}

describe('founding a corporation', () => {
  it('marks a new save as waiting to be founded, and founding clears that', () => {
    expect(createUnfoundedState().corp.awaitingFounding).toBe(true);
    const corp = found('trader').corp;
    expect(corp.awaitingFounding).toBeUndefined();
    expect(corp).toMatchObject({ name: 'Iron Lantern', motto: 'Onward', focus: 'trader' });
  });

  it('trims the name and cuts it to length', () => {
    const { corp } = foundCorporation({ name: `  ${'x'.repeat(60)}`, motto: '   ', focus: 'explorer' });
    expect(corp.name).toHaveLength(CORP_NAME_MAX);
    expect(corp.motto).toBeUndefined();
  });

  it.each(FOCUS_IDS)('gives a %s the ships, marks, goods and licences it lists', focus => {
    const state = found(focus);
    const { start } = FOCUS_DEFINITIONS[focus];
    const ships = starter(state).shipIds.map(id => state.systems.fleet.ships[id]);
    expect(ships.map(ship => ship.shipDefinitionId)).toEqual([...start.hulls]);
    expect(state.resources.credits).toBe(start.credits);
    expect(state.resources).toMatchObject(start.goods);
    expect(state.licences).toEqual(FOCUS_LICENCES[focus].start);
    const system = systemById(generateGalaxy(state.galaxy.seed), starter(state).currentSystemId)!;
    if (start.place === 'border') expect(system.security).toBe('lowsec');
    else expect(system.id).toBe(STARTING_SYSTEM_ID);
    expect(foundingFacts(focus, state.galaxy.seed).map(fact => fact.label)).toEqual([...FOCUS_FACT_LABELS]);
  });
});

describe('suggestions that agree with each other', () => {
  const leadsOf = (state: GameState): Lead[] => selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 50);
  const sold = (state: GameState): string[] => leadsOf(state).flatMap(lead => lead.order.type === 'sell' || lead.order.type === 'autoSell' ? [lead.order.resourceId] : []);

  it.each(['mercenary', 'explorer', 'trader'] as const)('never tells a %s to sell a ship from the hangar', focus => {
    for (const hull of SHIP_RESOURCE_IDS) {
      const state = found(focus);
      state.resources = { ...state.resources, [hull]: 1, credits: 200_000 };
      expect(sold(state)).not.toContain(hull);
    }
  });

  it('tells an explorer who bought a Frigate to deploy it', () => {
    const state = found('explorer');
    state.resources = { ...state.resources, 'ship-frigate': 1, credits: 200_000 };
    expect(leadsOf(state).some(lead => lead.order.type === 'deploy' && lead.order.hullId === 'frigate')).toBe(true);
    expect(sold(state)).toEqual([]);
  });

  it('follows bought factory inputs with the job they were bought for, and never with selling them', () => {
    const state = found('industrialist');
    state.licences = { ...state.licences, 'broker-seat': 1, 'trade-routes': 1, haulers: 1, frigates: 1, electronics: 1 };
    state.resources = { ...state.resources, credits: 400_000 };
    const inputs = leadsOf(state).find(lead => lead.order.type === 'buyList');
    if (inputs?.order.type !== 'buyList') throw new Error('no inputs suggested');
    const bought = inputs.order.items;
    state.resources = { ...state.resources, credits: 200_000 };
    for (const item of bought) state.resources[item.resourceId] = (state.resources[item.resourceId] ?? 0) + item.amount;
    const next = leadsOf(state);
    expect(next.find(lead => lead.id.startsWith('build|'))?.id).toBe(inputs.id.replace('inputs|', 'build|'));
    expect(next.some(lead => lead.order.type === 'buyList')).toBe(false);
    for (const item of bought) expect(sold(state)).not.toContain(item.resourceId);
  });
});

describe('systems a move is about', () => {
  const base = { systemId: 'home' } as Lead;

  it('names both ends of a trade route, new or changed', () => {
    const trade = { ...base, order: { type: 'trade', fleetId: 'f', fromSystemId: 'a', toSystemId: 'b', resourceId: 'ferrite', amountPerRun: 1, mode: 'trade', name: '' } } as Lead;
    expect(leadSystemIds(trade)).toEqual(['a', 'b']);
    const change = { ...base, order: { type: 'changeRoute', routeId: 'r', change: { name: '', toSystemId: 'c', resourceId: 'ferrite', amountPerRun: 1 } } } as Lead;
    expect(leadSystemIds(change, [{ id: 'r', fromSystemId: 'a', toSystemId: 'b' } as TradeRoute])).toEqual(['a', 'c']);
  });

  it('names where the work happens, and nothing for a licence', () => {
    expect(leadSystemIds({ ...base, systemId: 'x', order: { type: 'patrol', fleetId: 'f', systemId: 'x' } } as Lead)).toEqual(['x']);
    expect(leadSystemIds({ ...base, order: { type: 'licence', id: 'trade-routes', step: 1 } } as Lead)).toEqual([]);
  });
});

describe('Next moves with a focus', () => {
  const FIRST: Record<FocusId, LeadKind> = { mercenary: 'patrol', explorer: 'explore', trader: 'trade', industrialist: 'produce' };

  it.each(FOCUS_IDS)('starts a %s with its own first move and ends with one from another focus', focus => {
    const state = found(focus);
    const leads = selectLeads(state, generateGalaxy(state.galaxy.seed), new Set());
    expect(leads[0].kind).toBe(FIRST[focus]);
    expect(leads.filter(lead => lead.otherFocus)).toHaveLength(1);
    expect(leads[leads.length - 1].otherFocus).toBeDefined();
    expect(leads[leads.length - 1].otherFocus).not.toBe(focus);
  });

  it('puts the HQ card of the focus first', () => {
    expect(FOCUS_IDS.map(focus => buildHqCards(found(focus))[0].id)).toEqual(['command', 'command', 'earn', 'produce']);
  });

  it('does not call a patrolling fleet idle', () => {
    useGameStore.setState({ state: found('mercenary') });
    expect(buildHqCards(store().state)[0].needsYou).toBe(true);
    store().issuePatrolOrder('fleet-starter');
    expect(buildHqCards(store().state)[0]).toMatchObject({ needsYou: false, line: '1 fleet, 1 on patrol.' });
  });
});

describe('changing focus', () => {
  it('works at any time and keeps ships, marks and licences', () => {
    useGameStore.setState({ state: found('mercenary') });
    const before = store().state;
    expect(store().toggleCorpFocus('mercenary')).toBe(false);
    expect(store().toggleCorpFocus('trader')).toBe(true);
    const after = store().state;
    expect(after.corp.focus).toBe('trader');
    expect(after.resources).toEqual(before.resources);
    expect(after.licences).toEqual(before.licences);
    expect(after.systems).toEqual(before.systems);
    expect(store().toggleCorpFocus('explorer')).toBe(true);
    expect(store().state.corp).toMatchObject({ focus: 'explorer', moreFocuses: [] });
  });
});

describe('fleets that move on', () => {
  it('sends a patrol to its next fight after it has regrouped, not before', () => {
    useGameStore.setState({ state: found('mercenary') });
    const home = starter(store().state).currentSystemId;
    store().issuePatrolOrder('fleet-starter');
    tickSeconds(60);
    const fought = starter(store().state);
    expect(fought.lastFightAt).toBeDefined();
    expect(fleetReadyToFightAt(fought)).toBe(fought.lastFightAt! + PATROL_REGROUP_SECONDS * 1000);
    expect(store().state.systems.fleet.combatLog).toHaveLength(1);
    expect(fought.currentSystemId).toBe(home);
    tickSeconds(3 * 3600);
    const log = store().state.systems.fleet.combatLog;
    expect(log.length).toBeGreaterThan(2);
    expect(log.length).toBeLessThanOrEqual(1 + (3 * 3600) / PATROL_REGROUP_SECONDS);
    expect(starter(store().state).combatOrder?.anchorSystemId).toBe(home);
  });

  it('sends a survey fleet on once its system is worked out, without entering riskier space', () => {
    useGameStore.setState({ state: found('explorer') });
    store().exploreSystem('fleet-starter', STARTING_SYSTEM_ID);
    const systems = generateGalaxy(store().state.galaxy.seed);
    const seen = new Set<string>();
    for (let step = 0; step < 60; step++) {
      tickSeconds(60);
      seen.add(starter(store().state).currentSystemId);
    }
    expect(seen.size).toBeGreaterThan(1);
    for (const id of seen) expect(systemById(systems, id)?.security).toBe('highsec');
  });
});

describe('trade routes and the bank', () => {
  const route = (state: GameState): TradeRoute => state.systems.fleet.tradeRoutes[0];

  function withRoute(): void {
    useGameStore.setState({ state: found('trader') });
    const lead = selectLeads(store().state, generateGalaxy(store().state.galaxy.seed), new Set())[0];
    if (lead.order.type !== 'trade') throw new Error('expected a trade lead');
    store().createTradeRoute({ ...lead.order, name: 'Route' });
  }

  function untilLoaded(): void {
    for (let step = 0; step < 60 && route(store().state).inTransit === 0; step++) tickSeconds(30);
  }

  it('finds the most units the bank can pay for', () => {
    const state = found('trader');
    const price = getLocalPrice(state, 'ferrock', STARTING_SYSTEM_ID);
    const units = affordableUnits({ ...state, resources: { ...state.resources, credits: price * 10.5 } }, 'ferrock', STARTING_SYSTEM_ID, 1000);
    expect(units).toBeGreaterThan(5);
    expect(units).toBeLessThanOrEqual(10);
    expect(affordableUnits({ ...state, resources: { ...state.resources, credits: 0 } }, 'ferrock', STARTING_SYSTEM_ID, 1000)).toBe(0);
  });

  it('carries what the bank can pay for instead of waiting for the full load', () => {
    withRoute();
    const { state } = store();
    const wanted = { ...route(state), amountPerRun: 100_000 };
    useGameStore.setState({ state: { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: [wanted] } } } });
    untilLoaded();
    expect(route(store().state).inTransit).toBeGreaterThan(0);
    expect(store().state.resources.credits).toBeGreaterThanOrEqual(0);
  });

  it('takes on a changed run only once its fleet is empty', () => {
    withRoute();
    untilLoaded();
    const old = route(store().state);
    expect(old.inTransit).toBeGreaterThan(0);
    store().changeTradeRoute(old.id, { name: 'Ferrock run', toSystemId: old.toSystemId, resourceId: 'ferrock', amountPerRun: 50 });
    tickSeconds(10);
    expect(route(store().state).resourceId).toBe(old.resourceId);
    for (let step = 0; step < 60 && route(store().state).nextRun; step++) tickSeconds(30);
    const changed = route(store().state);
    expect(changed).toMatchObject({ resourceId: 'ferrock', amountPerRun: 50, name: 'Ferrock run', totalRunsCompleted: 1 });
    expect(changed.changedAt).toBeGreaterThan(NOW);
  });
});
