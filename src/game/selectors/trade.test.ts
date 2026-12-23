import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { runTick } from '@/game/core/tickRunner';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getReachableSystems } from '@/game/galaxy/route.logic';
import {
  availableStock,
  calculateSellValue,
  getDemandMultiplier,
  getEffectiveSellPrice,
  getLocalPrice,
  getMarketProfile,
  industryInputs,
  industryOutputShare,
  recordMarketTrade,
  tickMarketStock,
  tickTradeRoutes,
} from '@/game/systems/market/market.logic';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import {
  bestFlowPerHour,
  exportOpportunities,
  priceLeanBySystem,
  settledPrices,
  tradeGoodIds,
  tradeLanes,
  tradeOpportunities,
  tradeRouteStatus,
} from '@/game/selectors/trade';
import type { GameState, TradeRoute } from '@/types/game.types';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

function withNeighboursVisited(state: GameState, count: number): GameState {
  const systems = generateGalaxy(state.galaxy.seed);
  const reachable = [...getReachableSystems(systems, state.galaxy.currentSystemId, 15)]
    .filter(id => id !== state.galaxy.currentSystemId)
    .slice(0, count);
  state.galaxy.visitedSystems = { [state.galaxy.currentSystemId]: true, ...Object.fromEntries(reachable.map(id => [id, true])) };
  state.resources['credits'] = 50_000_000;
  return state;
}

function route(state: GameState, fromSystemId: string, toSystemId: string): TradeRoute {
  const fleetId = Object.keys(state.systems.fleet.fleets)[0];
  return {
    id: 'route-test',
    name: 'Test',
    fleetId,
    fromSystemId,
    toSystemId,
    resourceId: tradeGoodIds(state.systems.market.prices)[0],
    amountPerRun: 10,
    enabled: true,
    inTransit: 0,
    buyCostForTransit: 0,
    lastRunProfit: null,
    totalRunsCompleted: 0,
  };
}

describe('trade opportunities', () => {
  it('finds profitable runs to visited systems, ranked by marks per hour', () => {
    const state = withNeighboursVisited(fresh(), 8);
    const systems = generateGalaxy(state.galaxy.seed);
    const runs = tradeOpportunities(state, state.galaxy.currentSystemId, null, systems);
    expect(runs.length).toBeGreaterThan(0);
    for (const run of runs) {
      expect(run.marginPerUnit).toBeGreaterThan(0);
      expect(run.path[0]).toBe(state.galaxy.currentSystemId);
      expect(run.path[run.path.length - 1]).toBe(run.toSystemId);
      expect(run.roundTripSeconds).toBeGreaterThan(0);
    }
    for (let index = 1; index < runs.length; index += 1) {
      expect(runs[index - 1].iskPerHour).toBeGreaterThanOrEqual(runs[index].iskPerHour);
    }
  });

  it('offers nothing when no other system has been visited', () => {
    const state = fresh();
    state.galaxy.visitedSystems = { [state.galaxy.currentSystemId]: true };
    expect(tradeOpportunities(state, state.galaxy.currentSystemId, null, generateGalaxy(state.galaxy.seed))).toEqual([]);
  });

  it('settles lane prices by the share of production taken and use supplied, and sizes flow for the most profit', () => {
    const market = { basePrice: 100, buyLean: 0.9, sellLean: 1.1, producesPerHour: 1000, usesPerHour: 1000, takenPerHour: 0, addedPerHour: 0, buyTargetShare: 1, sellTargetShare: 1 };
    expect(settledPrices(market, 0)).toEqual({ buy: 90, sell: 110 });
    const busy = settledPrices(market, 500);
    expect(busy.buy).toBeGreaterThan(90);
    expect(busy.sell).toBeLessThan(110);
    expect(settledPrices(market, 1000).buy).toBe(140);
    const earn = (flow: number) => { const p = settledPrices(market, flow); return flow * (p.sell - p.buy); };
    const best = bestFlowPerHour(market, 1000);
    expect(best).toBeGreaterThan(0);
    expect(earn(best)).toBeGreaterThanOrEqual(earn(best * 0.5));
    expect(earn(best)).toBeGreaterThanOrEqual(earn(Math.min(1000, best * 1.6)));
    expect(bestFlowPerHour(market, best / 4)).toBeCloseTo(best / 4, 3);
    expect(bestFlowPerHour({ ...market, sellLean: 0.85 }, 1000)).toBe(0);
    expect(bestFlowPerHour({ ...market, takenPerHour: 400 }, 1000)).toBeLessThan(best);
  });

  it('buying thins stock and lifts the price, then the market restocks and forgets the trade', () => {
    const state = fresh();
    state.corp.foundedAt = state.lastUpdatedAt - 400 * 3_600_000;
    const systemId = state.galaxy.currentSystemId;
    const goodId = tradeGoodIds(state.systems.market.prices).find(id => getMarketProfile(state, id, systemId).normalStock > 50)!;
    const profile = getMarketProfile(state, goodId, systemId);
    const before = getLocalPrice(state, goodId, systemId);
    state.galaxy = recordMarketTrade(state, goodId, systemId, -profile.normalStock / 2);
    expect(availableStock(state, goodId, systemId)).toBeCloseTo(profile.normalStock / 2, 3);
    expect(getLocalPrice(state, goodId, systemId)).toBeGreaterThan(before);
    const later = { ...state, lastUpdatedAt: state.lastUpdatedAt + 3_600_000 };
    const restocked = availableStock(later, goodId, systemId);
    expect(restocked).toBeGreaterThan(profile.normalStock / 2);
    expect(restocked).toBeLessThan(profile.normalStock);
    const muchLater = tickMarketStock({ ...state, lastUpdatedAt: state.lastUpdatedAt + 200 * 3_600_000 });
    expect(muchLater.galaxy.marketStock[systemId]?.[goodId]).toBeUndefined();
  });

  it('never buys more than the market has in stock', () => {
    const state = withNeighboursVisited(fresh(), 2);
    const visited = Object.keys(state.galaxy.visitedSystems).filter(id => id !== state.galaxy.currentSystemId);
    const tradeRoute = { ...route(state, state.galaxy.currentSystemId, visited[0]), amountPerRun: 500, autoPause: false };
    state.systems.fleet.tradeRoutes = [tradeRoute];
    state.systems.fleet.fleets[tradeRoute.fleetId].currentSystemId = state.galaxy.currentSystemId;
    state.galaxy.marketStock = { [tradeRoute.fromSystemId]: { [tradeRoute.resourceId]: { units: 3.5, at: state.lastUpdatedAt } } };
    const next = tickTradeRoutes(state);
    expect(next.systems.fleet.tradeRoutes[0].inTransit).toBe(3);
    expect(availableStock(next, tradeRoute.resourceId, tradeRoute.fromSystemId)).toBeCloseTo(0.5, 3);
  });

  it('counts what other routes already take when sizing a run on the same lane', () => {
    const state = withNeighboursVisited(fresh(), 12);
    const systems = generateGalaxy(state.galaxy.seed);
    const best = tradeOpportunities(state, state.galaxy.currentSystemId, null, systems, 1)[0];
    expect(best).toBeDefined();
    const otherFleetId = 'fleet-other';
    state.systems.fleet.fleets[otherFleetId] = { ...state.systems.fleet.fleets[Object.keys(state.systems.fleet.fleets)[0]], id: otherFleetId, shipIds: [] };
    state.systems.fleet.tradeRoutes = [{ ...route(state, best.fromSystemId, best.toSystemId), fleetId: otherFleetId, resourceId: best.resourceId, amountPerRun: best.amount * 3 }];
    const again = tradeOpportunities(state, state.galaxy.currentSystemId, null, systems, 50)
      .find(run => run.resourceId === best.resourceId && run.toSystemId === best.toSystemId);
    expect(again?.iskPerHour ?? 0).toBeLessThan(best.iskPerHour);
  });

  it('prices goods alike in neighbouring systems and differently far away', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const goodId = tradeGoodIds(state.systems.market.prices)[0];
    const home = systems[0];
    const distance = (system: (typeof systems)[number]) => Math.hypot(system.x - home.x, system.y - home.y);
    const peers = systems.filter(system => system.security === home.security && system.id !== home.id);
    const near = [...peers].sort((x, y) => distance(x) - distance(y)).slice(0, 6);
    const far = peers.filter(system => distance(system) > 0.3);
    const lean = (id: string) => getDemandMultiplier(state.galaxy.seed, id, goodId);
    const meanGap = (group: typeof systems) => group.reduce((sum, system) => sum + Math.abs(lean(system.id) - lean(home.id)), 0) / group.length;
    expect(near.length).toBe(6);
    expect(far.length).toBeGreaterThan(0);
    expect(meanGap(near)).toBeLessThan(0.12);
    expect(meanGap(far)).toBeGreaterThan(meanGap(near));
  });

  it('only tints systems the corporation has visited', () => {
    const state = withNeighboursVisited(fresh(), 3);
    const leans = priceLeanBySystem(state, tradeGoodIds(state.systems.market.prices)[0], generateGalaxy(state.galaxy.seed));
    expect(Object.keys(leans).sort()).toEqual(Object.keys(state.galaxy.visitedSystems).sort());
  });
});

describe('trade routes', () => {
  it('sends an idle fleet that is away from the buy system there first', () => {
    const state = withNeighboursVisited(fresh(), 4);
    const systems = generateGalaxy(state.galaxy.seed);
    const visited = Object.keys(state.galaxy.visitedSystems).filter(id => id !== state.galaxy.currentSystemId);
    const tradeRoute = route(state, visited[0], visited[1]);
    state.systems.fleet.tradeRoutes = [tradeRoute];
    expect(tradeRouteStatus(state, tradeRoute)).toBe('positioning');

    const next = tickTradeRoutes(state);
    const fleet = next.systems.fleet.fleets[tradeRoute.fleetId];
    expect(fleet.fleetOrder?.destinationSystemId).toBe(visited[0]);
    expect(tradeLanes(next, systems)).toHaveLength(1);
  });

  it('keeps flying runs after the first one instead of drifting back to mining', () => {
    let state = withNeighboursVisited(fresh(), 12);
    const systems = generateGalaxy(state.galaxy.seed);
    const fleetId = Object.keys(state.systems.fleet.fleets)[0];
    const best = tradeOpportunities(state, state.galaxy.currentSystemId, fleetId, systems, 1)[0];
    expect(best).toBeDefined();
    state.systems.fleet.tradeRoutes = [{ ...route(state, best.fromSystemId, best.toSystemId), resourceId: best.resourceId, amountPerRun: best.amount }];
    const seconds = Math.ceil(best.roundTripSeconds * 3.5);
    for (let elapsed = 0; elapsed < seconds; elapsed += 2) state = runTick(state, 2).newState;
    expect(state.systems.fleet.tradeRoutes[0].totalRunsCompleted).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('never buys more than fits in the fleet hold', () => {
    const state = withNeighboursVisited(fresh(), 2);
    const visited = Object.keys(state.galaxy.visitedSystems).filter(id => id !== state.galaxy.currentSystemId);
    const tradeRoute = { ...route(state, state.galaxy.currentSystemId, visited[0]), amountPerRun: 1_000_000 };
    state.systems.fleet.tradeRoutes = [tradeRoute];
    const fleet = state.systems.fleet.fleets[tradeRoute.fleetId];
    fleet.currentSystemId = state.galaxy.currentSystemId;
    const next = tickTradeRoutes(state);
    const capacity = computeFleetCargoCapacity(fleet, state.systems.fleet.ships);
    expect(next.systems.fleet.tradeRoutes[0].inTransit).toBe(unitsThatFit(capacity, tradeRoute.resourceId));
  });
});

describe('connected production', () => {
  function makerOf(state: GameState, systems: ReturnType<typeof generateGalaxy>) {
    for (const goodId of ['hull-plate', 'ferrite']) {
      const inputs = industryInputs(goodId);
      for (const system of systems.slice(0, 80)) {
        const profile = getMarketProfile(state, goodId, system.id);
        if (profile.producesPerHour > profile.usesPerHour * 1.5) return { goodId, inputs, systemId: system.id };
      }
    }
    throw new Error('no maker found');
  }

  it('knows what local industry needs: recipe inputs for parts, ores for minerals', () => {
    expect(industryInputs('hull-plate').map(input => input.resourceId).sort()).toEqual(['ferrite', 'silite']);
    expect(industryInputs('ferrite').some(input => input.resourceId === 'ferrock')).toBe(true);
    expect(industryInputs('ferrock')).toEqual([]);
  });

  it('raises a maker system\'s output, and lowers its price, when its inputs are delivered', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const { goodId, inputs, systemId } = makerOf(state, systems);
    const priceBefore = getLocalPrice(state, goodId, systemId);
    expect(industryOutputShare(state, goodId, systemId)).toBe(1);
    for (const input of inputs) {
      const profile = getMarketProfile(state, input.resourceId, systemId);
      state.galaxy = recordMarketTrade(state, input.resourceId, systemId, profile.normalStock);
    }
    expect(industryOutputShare(state, goodId, systemId)).toBeGreaterThan(1.3);
    expect(getLocalPrice(state, goodId, systemId)).toBeLessThan(priceBefore);
    for (const input of inputs) {
      const profile = getMarketProfile(state, input.resourceId, systemId);
      state.galaxy = recordMarketTrade(state, input.resourceId, systemId, -profile.normalStock * 1.9);
    }
    expect(industryOutputShare(state, goodId, systemId)).toBeLessThan(1);
    expect(getLocalPrice(state, goodId, systemId)).toBeGreaterThan(priceBefore);
  });

  it('pays less per unit as a large sale floods the local market, and records the extra stock', () => {
    const state = fresh();
    const systemId = state.galaxy.currentSystemId;
    const goodId = tradeGoodIds(state.systems.market.prices).find(id => (state.systems.market.prices[id] ?? 0) > 1000 && getMarketProfile(state, id, systemId).normalStock > 100)!;
    const normal = getMarketProfile(state, goodId, systemId).normalStock;
    const amount = Math.round(normal * 3);
    expect(calculateSellValue(state, goodId, amount, systemId)).toBeLessThan(getEffectiveSellPrice(state, goodId) * amount);
    state.galaxy = recordMarketTrade(state, goodId, systemId, amount);
    expect(availableStock(state, goodId, systemId)).toBeCloseTo(normal + amount, 3);
  });

  it('auto-selling at HQ adds the sold goods to the local market', () => {
    let state = fresh();
    const systemId = state.galaxy.currentSystemId;
    const goodId = 'ferrock';
    state.unlocks['system-market'] = true;
    state.resources[goodId] = 50_000;
    state.systems.market.autoSell = { [goodId]: { enabled: true, threshold: 0 } };
    state = runTick(state, 1).newState;
    expect(state.galaxy.marketStock[systemId]?.[goodId]).toBeDefined();
  });

  it('exports goods held at HQ without buying them, then sells them elsewhere', () => {
    const state = withNeighboursVisited(fresh(), 12);
    const systems = generateGalaxy(state.galaxy.seed);
    const hq = state.systems.factions.homeStationSystemId!;
    for (const id of tradeGoodIds(state.systems.market.prices)) {
      if ((state.systems.market.prices[id] ?? 0) > 5000) state.resources[id] = 400;
    }
    const run = exportOpportunities(state, null, systems, 50)[0];
    expect(run).toBeDefined();
    const goodId = run!.resourceId;
    expect(run!.mode).toBe('export');
    const creditsBefore = state.resources['credits'];
    const tradeRoute: TradeRoute = { ...route(state, hq, run!.toSystemId), resourceId: goodId, amountPerRun: 5, mode: 'export' };
    state.systems.fleet.tradeRoutes = [tradeRoute];
    state.systems.fleet.fleets[tradeRoute.fleetId].currentSystemId = hq;
    const loaded = tickTradeRoutes(state);
    expect(loaded.systems.fleet.tradeRoutes[0].inTransit).toBe(5);
    expect(loaded.resources['credits']).toBe(creditsBefore);
    expect(loaded.galaxy.marketStock[hq]?.[goodId]).toBeUndefined();
    const arrived = structuredClone(loaded);
    arrived.systems.fleet.fleets[tradeRoute.fleetId].fleetOrder = null;
    arrived.systems.fleet.fleets[tradeRoute.fleetId].currentSystemId = run!.toSystemId;
    const sold = tickTradeRoutes(arrived);
    expect(sold.resources[goodId]).toBe(395);
    expect(sold.resources['credits']).toBeGreaterThan(creditsBefore);
    expect(sold.systems.fleet.tradeRoutes[0].lastRunProfit).toBeGreaterThan(0);
  });

  it('imports cargo to HQ for industry without selling it there', () => {
    const state = withNeighboursVisited(fresh(), 12);
    const hq = state.systems.factions.homeStationSystemId!;
    const visited = Object.keys(state.galaxy.visitedSystems).filter(id => id !== hq);
    const goodId = tradeGoodIds(state.systems.market.prices)[0];
    const tradeRoute: TradeRoute = { ...route(state, visited[0], hq), resourceId: goodId, amountPerRun: 20, mode: 'import', inTransit: 20, buyCostForTransit: 1 };
    state.systems.fleet.tradeRoutes = [tradeRoute];
    state.resources[goodId] = 20;
    const fleet = state.systems.fleet.fleets[tradeRoute.fleetId];
    fleet.currentSystemId = hq;
    fleet.fleetOrder = null;
    const creditsBefore = state.resources['credits'];
    const next = tickTradeRoutes(state);
    expect(next.resources[goodId]).toBe(20);
    expect(next.resources['credits']).toBe(creditsBefore);
    expect(next.systems.fleet.tradeRoutes[0].inTransit).toBe(0);
    expect(next.systems.fleet.tradeRoutes[0].totalRunsCompleted).toBe(1);
    expect(next.galaxy.marketStock[hq]?.[goodId]).toBeUndefined();
  });
});

describe('market size', () => {
  it('puts small outposts in Dark space and big hubs in Lit space', async () => {
    const { marketSize, marketTier } = await import('@/game/systems/market/marketStock');
    const state = createInitialState();
    const systems = generateGalaxy(state.galaxy.seed);
    const sizes = (security: string) => systems.filter(system => system.security === security).map(system => marketSize(state.galaxy.seed, system.id));
    const nullsec = sizes('nullsec');
    const highsec = sizes('highsec');
    expect(Math.max(...nullsec)).toBeLessThan(Math.min(...highsec));
    expect(nullsec.some(size => marketTier(size) === 'outpost')).toBe(true);
    expect(highsec.some(size => marketTier(size) === 'hub')).toBe(true);
    expect(highsec.every(size => marketTier(size) !== 'outpost')).toBe(true);
  });

  it('prices cheap goods to the hundredth of an marks', async () => {
    const { clampLocalPrice } = await import('@/game/systems/market/marketStock');
    expect(clampLocalPrice(5, 4.3456)).toBe(4.35);
    expect(clampLocalPrice(5, 1)).toBe(3);
    expect(clampLocalPrice(5, 100)).toBe(7);
  });
});
