import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getReachableSystems } from '@/game/galaxy/route.logic';
import { ROUTE_RESUME_HEALTHY_MS, forecastRouteRun, getMarketProfile, tickTradeRoutes } from '@/game/systems/market/market.logic';
import { routeLossCause } from '@/game/selectors/routeHealth';
import { tradeGoodIds, tradeLanes, tradeRouteStatus } from '@/game/selectors/trade';
import { selectLeads } from '@/game/selectors/leads';
import { buildTickNotifications } from '@/game/notifications/notification.logic';
import type { GameState, TradeRoute } from '@/types/game.types';
import type { TickResult } from '@/game/core/tickRunner';

function setup(): { state: GameState; route: TradeRoute } {
  const state = structuredClone(createInitialState());
  const systems = generateGalaxy(state.galaxy.seed);
  const to = [...getReachableSystems(systems, state.galaxy.currentSystemId, 15)].find(id => id !== state.galaxy.currentSystemId)!;
  state.galaxy.visitedSystems = { ...state.galaxy.visitedSystems, [to]: true };
  state.resources['credits'] = 50_000_000;
  const fleetId = Object.keys(state.systems.fleet.fleets)[0];
  state.systems.fleet.fleets[fleetId].currentSystemId = state.galaxy.currentSystemId;
  const route: TradeRoute = {
    id: 'route-health',
    name: 'Health test',
    fleetId,
    fromSystemId: state.galaxy.currentSystemId,
    toSystemId: to,
    resourceId: tradeGoodIds(state.systems.market.prices)[0],
    amountPerRun: 5,
    enabled: true,
    inTransit: 0,
    buyCostForTransit: 0,
    lastRunProfit: null,
    totalRunsCompleted: 0,
  };
  state.systems.fleet.tradeRoutes = [route];
  return { state, route };
}

function setStock(state: GameState, route: TradeRoute, fromShare: number, toShare: number): GameState {
  const stockOf = (systemId: string, share: number) => ({ units: getMarketProfile(state, route.resourceId, systemId).normalStock * share, at: state.lastUpdatedAt });
  return {
    ...state,
    galaxy: {
      ...state.galaxy,
      marketStock: {
        [route.fromSystemId]: { [route.resourceId]: stockOf(route.fromSystemId, fromShare) },
        [route.toSystemId]: { [route.resourceId]: stockOf(route.toSystemId, toShare) },
      },
    },
  };
}

const losing = (state: GameState, route: TradeRoute) => setStock(state, route, 0.2, 20);
const healthy = (state: GameState, route: TradeRoute) => setStock(state, route, 20, 0.2);

function noResult(state: GameState): TickResult {
  return { newState: state, completedManufacturing: {}, completedResearch: [], completedCopies: [], completedReprocessing: [], relievedEvents: [] };
}

describe('trade route health', () => {
  it('judges the next run from both markets', () => {
    const { state, route } = setup();
    expect(forecastRouteRun(losing(state, route), route)?.health).toBe('losing');
    const good = forecastRouteRun(healthy(state, route), route);
    expect(good?.health).toBe('healthy');
    expect(good!.profit).toBeGreaterThan(0);
  });

  it('pauses before a losing run instead of buying', () => {
    const { state, route } = setup();
    const before = losing(state, route);
    const next = tickTradeRoutes(before);
    const paused = next.systems.fleet.tradeRoutes[0];
    expect(paused.enabled).toBe(false);
    expect(paused.pausedForLoss).toBe(true);
    expect(paused.inTransit).toBe(0);
    expect(next.resources['credits']).toBe(before.resources['credits']);
    expect(tradeRouteStatus(next, paused)).toBe('paused-loss');
    expect(tradeLanes(next, generateGalaxy(next.galaxy.seed))[0]?.health).toBe('losing');
  });

  it('keeps running a losing route when auto-pause is off', () => {
    const { state, route } = setup();
    state.systems.fleet.tradeRoutes = [{ ...route, autoPause: false }];
    const next = tickTradeRoutes(losing(state, route));
    expect(next.systems.fleet.tradeRoutes[0].enabled).toBe(true);
    expect(next.systems.fleet.tradeRoutes[0].inTransit).toBeGreaterThan(0);
    expect(next.systems.fleet.tradeRoutes[0].health).toBe('losing');
  });

  it('restarts by itself after half an hour of healthy margin', () => {
    const { state, route } = setup();
    const paused = tickTradeRoutes(losing(state, route));
    const recovered = healthy(paused, route);
    const firstLook = tickTradeRoutes(recovered);
    expect(firstLook.systems.fleet.tradeRoutes[0].enabled).toBe(false);
    expect(firstLook.systems.fleet.tradeRoutes[0].healthySince).toBe(recovered.lastUpdatedAt);
    const early = tickTradeRoutes({ ...firstLook, lastUpdatedAt: firstLook.lastUpdatedAt + ROUTE_RESUME_HEALTHY_MS / 2 });
    expect(early.systems.fleet.tradeRoutes[0].enabled).toBe(false);
    const later = tickTradeRoutes({ ...firstLook, lastUpdatedAt: firstLook.lastUpdatedAt + ROUTE_RESUME_HEALTHY_MS + 1000 });
    expect(later.systems.fleet.tradeRoutes[0].enabled).toBe(true);
    expect(later.systems.fleet.tradeRoutes[0].pausedForLoss).toBe(false);
  });

  it('names the player flooding the destination as the cause', () => {
    const { state, route } = setup();
    expect(routeLossCause(losing(state, route), route)).toMatch(/flooded/);
  });

  it('warns in the Inbox once when it pauses and tells when it resumes', () => {
    const { state, route } = setup();
    const before = losing(state, route);
    const paused = tickTradeRoutes(before);
    const warn = buildTickNotifications(before, paused, noResult(paused), []).entries.filter(entry => entry.sourceSystem === 'trade-routes');
    expect(warn).toHaveLength(1);
    expect(warn[0].title).toMatch(/paused/);
    expect(buildTickNotifications(paused, tickTradeRoutes(paused), noResult(paused), []).entries.filter(entry => entry.sourceSystem === 'trade-routes')).toHaveLength(0);
    const firstLook = tickTradeRoutes(healthy(paused, route));
    const resumed = tickTradeRoutes({ ...firstLook, lastUpdatedAt: firstLook.lastUpdatedAt + ROUTE_RESUME_HEALTHY_MS + 1000 });
    const back = buildTickNotifications(firstLook, resumed, noResult(resumed), []).entries.filter(entry => entry.sourceSystem === 'trade-routes');
    expect(back.map(entry => entry.title)).toEqual([`${route.name} is running again`]);
  });

  it('suggests pausing a losing route that has auto-pause off', () => {
    const { state, route } = setup();
    state.systems.fleet.tradeRoutes = [{ ...route, autoPause: false }];
    const next = tickTradeRoutes(losing(state, route));
    const leads = selectLeads(next, generateGalaxy(next.galaxy.seed));
    const lead = leads.find(candidate => candidate.id === `route-pause|${route.id}`);
    expect(lead?.order).toEqual({ type: 'toggleRoute', routeId: route.id });
    expect(lead?.urgent).toBe(true);
  });
});
