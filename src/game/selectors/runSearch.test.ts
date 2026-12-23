import { describe, expect, it } from 'vitest';
import type { GameState, TradeRoute } from '@/types/game.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { baseSystemId, systemsWithin } from '@/game/paths/places';
import { afterHours, firstFleet, rankedCorp } from '@/game/paths/testing';
import { routeGrowthLeads } from '@/game/selectors/focusLeads';
import { leadSystemIds } from '@/game/selectors/leads';
import { bestRunsNearby } from '@/game/selectors/runSearch';
import { routeFlows, tradeOpportunities } from '@/game/selectors/trade';
import { useGameStore } from '@/stores/gameStore';

const BANK = 5_000_000;
const CHARTED = 30;
const systemsOf = (state: GameState) => generateGalaxy(state.galaxy.seed);

function trader(): GameState {
  const state = rankedCorp('trader', { trader: 2 });
  const near = systemsWithin(state.galaxy.seed, baseSystemId(state), 8).slice(0, CHARTED);
  return { ...state, galaxy: { ...state.galaxy, visitedSystems: Object.fromEntries(near.map(system => [system.id, true])) } };
}

function weakRoute(state: GameState, id: string, fleetId: string): TradeRoute {
  const from = state.systems.fleet.fleets[fleetId].currentSystemId;
  const run = tradeOpportunities(state, from, fleetId, systemsOf(state), 1)[0];
  return {
    id, name: id, fleetId, fromSystemId: from, toSystemId: run.toSystemId, resourceId: run.resourceId, amountPerRun: 1,
    enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0,
  };
}

function withRoutes(state: GameState, tradeRoutes: TradeRoute[]): GameState {
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes } } };
}

function withSecondFleet(state: GameState): GameState {
  const { fleet } = state.systems;
  const id = firstFleet(state);
  const ship = fleet.ships[fleet.fleets[id].shipIds[0]];
  const twin = { ...ship, id: 'twin-ship', fleetId: 'twin' };
  return {
    ...state,
    systems: { ...state.systems, fleet: { ...fleet, ships: { ...fleet.ships, [twin.id]: twin }, fleets: { ...fleet.fleets, twin: { ...fleet.fleets[id], id: 'twin', name: 'Twin', shipIds: [twin.id], wings: [] } } } },
  };
}

describe('searching for runs between known markets', () => {
  it('finds the run a full search of every nearby market finds', () => {
    const state = trader();
    const fleetId = firstFleet(state);
    const systems = systemsOf(state);
    const near = state.systems.fleet.fleets[fleetId].currentSystemId;
    const [found] = bestRunsNearby(state, near, fleetId, systems, BANK);
    const every = Object.keys(state.galaxy.visitedSystems)
      .flatMap(id => tradeOpportunities(state, id, fleetId, systems, 1))
      .sort((a, b) => b.iskPerHour - a.iskPerHour)[0];
    expect(found.iskPerHour).toBeGreaterThan(every.iskPerHour * 0.9);
  });

  it('beats the best run that starts where the fleet is', () => {
    const state = trader();
    const fleetId = firstFleet(state);
    const systems = systemsOf(state);
    const near = state.systems.fleet.fleets[fleetId].currentSystemId;
    const [found] = bestRunsNearby(state, near, fleetId, systems, BANK);
    expect(found.run.fromSystemId).not.toBe(near);
    expect(found.iskPerHour).toBeGreaterThan(tradeOpportunities(state, near, fleetId, systems, 1)[0].iskPerHour);
  });

  it('only joins charted markets, and keeps a load within the bank', () => {
    const state = trader();
    const fleetId = firstFleet(state);
    const near = state.systems.fleet.fleets[fleetId].currentSystemId;
    const runs = bestRunsNearby(state, near, fleetId, systemsOf(state), 20_000, 5);
    expect(runs.length).toBeGreaterThan(0);
    for (const { run } of runs) {
      expect(state.galaxy.visitedSystems[run.fromSystemId]).toBe(true);
      expect(state.galaxy.visitedSystems[run.toSystemId]).toBe(true);
      expect(run.amount * run.buyPrice).toBeLessThanOrEqual(20_000);
    }
  });

  it('finds nothing with one known market', () => {
    const base = trader();
    const near = base.systems.fleet.fleets[firstFleet(base)].currentSystemId;
    const state = { ...base, galaxy: { ...base.galaxy, visitedSystems: { [near]: true } } };
    expect(bestRunsNearby(state, near, firstFleet(state), systemsOf(state), BANK)).toEqual([]);
  });
});

describe('moving a trade route to better markets', () => {
  it('suggests a run from another system when it pays well above the current one', () => {
    const base = trader();
    const state = withRoutes(base, [weakRoute(base, 'weak', firstFleet(base))]);
    const [lead] = routeGrowthLeads(state, systemsOf(state));
    if (lead?.order.type !== 'changeRoute') throw new Error('expected a route change');
    const { change } = lead.order;
    expect(change.fromSystemId).toBeDefined();
    expect(change.fromSystemId).not.toBe(state.systems.fleet.tradeRoutes[0].fromSystemId);
    expect(leadSystemIds(lead, state.systems.fleet.tradeRoutes)).toEqual([change.fromSystemId, change.toSystemId]);
    expect(lead.facts?.map(fact => fact.label)).toEqual(['Now', 'After', 'Runs between', 'Upfront each run']);
  });

  it('does not send two routes to the same markets', () => {
    const base = withSecondFleet(trader());
    const state = withRoutes(base, [weakRoute(base, 'one', firstFleet(base)), weakRoute(base, 'two', 'twin')]);
    const lanes = routeGrowthLeads(state, systemsOf(state)).map(lead => lead.order.type === 'changeRoute' ? `${lead.order.change.resourceId}|${lead.order.change.fromSystemId}|${lead.order.change.toSystemId}` : '');
    expect(lanes).toHaveLength(2);
    expect(new Set(lanes).size).toBe(2);
  });

  it('counts a route about to change at its new markets', () => {
    const base = trader();
    const route = weakRoute(base, 'weak', firstFleet(base));
    const systems = systemsOf(base);
    const [{ run }] = bestRunsNearby(base, route.fromSystemId, route.fleetId, systems, BANK);
    const flows = routeFlows(withRoutes(base, [{ ...route, nextRun: { name: 'New', fromSystemId: run.fromSystemId, toSystemId: run.toSystemId, resourceId: run.resourceId, amountPerRun: run.amount } }]), systems);
    expect(flows.get(`${run.fromSystemId}|${run.resourceId}`)?.taken).toBeGreaterThan(0);
    expect(flows.get(`${route.fromSystemId}|${route.resourceId}`)).toBeUndefined();
  });

  it('flies the fleet to the new system and earns there', () => {
    const base = trader();
    const route = weakRoute(base, 'weak', firstFleet(base));
    const [{ run }] = bestRunsNearby(base, route.fromSystemId, route.fleetId, systemsOf(base), BANK);
    useGameStore.setState({ state: withRoutes(base, [route]) });
    expect(useGameStore.getState().changeTradeRoute('weak', { name: 'New', fromSystemId: run.fromSystemId, toSystemId: run.toSystemId, resourceId: run.resourceId, amountPerRun: run.amount })).toBe(true);
    const [moved] = afterHours(useGameStore.getState().state, 2).systems.fleet.tradeRoutes;
    expect(moved).toMatchObject({ name: 'New', fromSystemId: run.fromSystemId, toSystemId: run.toSystemId, resourceId: run.resourceId });
    expect(moved.nextRun).toBeUndefined();
    expect(moved.totalRunsCompleted).toBeGreaterThan(1);
    expect(moved.lastRunProfit).toBeGreaterThan(0);
  });
});
