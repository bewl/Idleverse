import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getReachableSystems } from '@/game/galaxy/route.logic';
import { forecastRouteRun, tickTradeRoutes } from '@/game/systems/market/market.logic';
import { tradeGoodIds, tradeRouteStatus } from '@/game/selectors/trade';
import { POST_STORAGE_M3, postStash, postStashRoom } from '@/game/systems/factions/posts';
import { unitVolumeM3 } from '@/game/resources/cargoVolume';
import type { GameState, TradeRoute } from '@/types/game.types';

function setup() {
  const state = structuredClone(createInitialState());
  const systems = generateGalaxy(state.galaxy.seed);
  const home = state.galaxy.currentSystemId;
  const [depot, market] = [...getReachableSystems(systems, home, 15)].filter(id => id !== home);
  state.galaxy.visitedSystems = { ...state.galaxy.visitedSystems, [depot]: true, [market]: true };
  state.resources['credits'] = 50_000_000;
  state.systems.factions.outposts[depot] = { id: `outpost-${depot}`, systemId: depot, name: 'Hop Depot', builtAt: 0, level: 2, storageBonus: 0, tier: 2, damagedAt: null };
  const fleetId = Object.keys(state.systems.fleet.fleets)[0];
  state.systems.fleet.fleets[fleetId].currentSystemId = home;
  state.systems.fleet.fleets[fleetId].fleetOrder = null;
  const good = tradeGoodIds(state.systems.market.prices)[0];
  const base: TradeRoute = {
    id: 'leg', name: 'Leg', fleetId, fromSystemId: home, toSystemId: depot, resourceId: good, amountPerRun: 5,
    enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0, autoPause: false,
  };
  return { state, home, depot, market, fleetId, good, base };
}

function arrive(state: GameState, fleetId: string, systemId: string): GameState {
  const next = structuredClone(state);
  next.systems.fleet.fleets[fleetId].currentSystemId = systemId;
  next.systems.fleet.fleets[fleetId].fleetOrder = null;
  return next;
}

describe('trade route hops through posts', () => {
  it('unloads into post storage with its cost instead of selling', () => {
    const { state, depot, fleetId, good, base } = setup();
    state.systems.fleet.tradeRoutes = [{ ...base, dropAtPost: true }];
    const bought = tickTradeRoutes(state);
    const route = bought.systems.fleet.tradeRoutes![0];
    expect(route.inTransit).toBe(5);
    const credits = bought.resources.credits;
    const stored = tickTradeRoutes(arrive(bought, fleetId, depot));
    const stash = postStash(stored.systems.factions.outposts[depot], good);
    expect(stash.units).toBe(5);
    expect(stash.cost).toBeCloseTo(route.buyCostForTransit);
    expect(stored.resources.credits).toBe(credits);
    expect(stored.galaxy.marketStock?.[depot]?.[good]).toBeUndefined();
    expect(stored.systems.fleet.tradeRoutes![0].inTransit).toBe(0);
  });

  it('loads stored goods and judges the sale against what they cost', () => {
    const { state, depot, market, fleetId, good, base } = setup();
    state.systems.factions.outposts[depot].storage = { [good]: { units: 10, cost: 1 } };
    const route: TradeRoute = { ...base, fromSystemId: depot, toSystemId: market, pickFromPost: true };
    state.systems.fleet.tradeRoutes = [route];
    const atDepot = arrive(state, fleetId, depot);
    const forecast = forecastRouteRun(atDepot, route)!;
    expect(forecast.cost).toBeCloseTo(0.5);
    expect(forecast.health).toBe('healthy');
    const loaded = tickTradeRoutes(atDepot);
    expect(postStash(loaded.systems.factions.outposts[depot], good).units).toBe(5);
    expect(loaded.systems.fleet.tradeRoutes![0].buyCostForTransit).toBeCloseTo(0.5);
    const sold = tickTradeRoutes(arrive(loaded, fleetId, market));
    const leg = sold.systems.fleet.tradeRoutes![0];
    expect(leg.lastRunProfit).toBeCloseTo(sold.resources.credits - loaded.resources.credits - 0.5);
  });

  it('keeps goods stored while selling them would lose money', () => {
    const { state, depot, market, fleetId, good, base } = setup();
    state.systems.factions.outposts[depot].storage = { [good]: { units: 10, cost: 1e9 } };
    state.systems.fleet.tradeRoutes = [{ ...base, fromSystemId: depot, toSystemId: market, pickFromPost: true, autoPause: true }];
    const after = tickTradeRoutes(arrive(state, fleetId, depot));
    expect(after.systems.fleet.tradeRoutes![0].pausedForLoss).toBe(true);
    expect(postStash(after.systems.factions.outposts[depot], good).units).toBe(10);
  });

  it('waits while the post is damaged or its storage is empty', () => {
    const { state, depot, market, fleetId, base } = setup();
    const route: TradeRoute = { ...base, fromSystemId: depot, toSystemId: market, pickFromPost: true };
    state.systems.fleet.tradeRoutes = [route];
    const atDepot = arrive(state, fleetId, depot);
    expect(tradeRouteStatus(atDepot, route)).toBe('storage-empty');
    expect(tickTradeRoutes(atDepot).systems.fleet.tradeRoutes![0].inTransit).toBe(0);
    atDepot.systems.factions.outposts[depot].damagedAt = 1;
    expect(tradeRouteStatus(atDepot, route)).toBe('post-down');
  });

  it('unloads only what fits and waits with the rest', () => {
    const { state, depot, fleetId, good, base } = setup();
    const fill = Math.floor(POST_STORAGE_M3[2] / unitVolumeM3(good)) - 2;
    state.systems.factions.outposts[depot].storage = { [good]: { units: fill, cost: 0 } };
    state.systems.fleet.tradeRoutes = [{ ...base, dropAtPost: true, inTransit: 5, buyCostForTransit: 50 }];
    state.resources[good] = 5;
    const after = tickTradeRoutes(arrive(state, fleetId, depot));
    const route = after.systems.fleet.tradeRoutes![0];
    expect(postStashRoom(after.systems.factions.outposts[depot], good)).toBe(0);
    expect(route.inTransit).toBe(3);
    expect(route.buyCostForTransit).toBeCloseTo(30);
    expect(tradeRouteStatus(after, route)).toBe('storage-full');
  });
});
