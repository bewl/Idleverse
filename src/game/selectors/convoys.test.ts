import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy, GALAXY_WIDTH_LY } from '@/game/galaxy/galaxy.gen';
import { AMBIENT_CONVOYS, NPC_STUB_SHARE, ambientConvoys, convoyFade, convoyPosition, ladenConvoys, npcLaneLines } from '@/game/selectors/convoys';
import { UNCHARTED_SYSTEM_NAME } from '@/game/galaxy/charted';
import { npcLaneFlow, npcLanesAt } from '@/game/systems/market/npcTrade';
import {
  MARKET_FORECAST_EXACT_LEVEL,
  FORECAST_HOURS,
  marketEventForecasts,
} from '@/game/selectors/marketEvents';
import { activeMarketEvents, upcomingMarketEvents } from '@/game/systems/market/marketEvents';
import type { GameState, TradeRoute } from '@/types/game.types';

const HOUR = 3_600_000;
const NOW = Date.UTC(2027, 0, 1);

function charted(radiusLy: number): GameState {
  const state = structuredClone(createInitialState());
  state.lastUpdatedAt = NOW;
  state.corp.foundedAt = NOW - 30 * 24 * HOUR;
  const systems = generateGalaxy(state.galaxy.seed);
  const home = systems.find(system => system.id === state.galaxy.currentSystemId)!;
  state.galaxy.visitedSystems = Object.fromEntries(systems
    .filter(system => Math.hypot(system.x - home.x, system.y - home.y) * GALAXY_WIDTH_LY <= radiusLy)
    .map(system => [system.id, true]));
  return state;
}

describe('NPC lane lines', () => {
  const state = charted(60);
  const systems = generateGalaxy(state.galaxy.seed);
  const lines = npcLaneLines(state, systems);

  it('shows only routes that touch a charted system, richest first, and never names an uncharted end', () => {
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.map(line => line.iskPerHour)).toEqual(lines.map(line => line.iskPerHour).sort((a, b) => b - a));
    for (const line of lines) {
      expect(line.fromCharted || line.toCharted).toBe(true);
      if (!line.toCharted) expect(line.toName).toBe(UNCHARTED_SYSTEM_NAME);
      expect(line.corpLabel).toMatch(/^Unidentified/);
    }
  });

  it('draws heavier lines for routes worth more an hour', () => {
    const sorted = [...lines].sort((x, y) => x.iskPerHour - y.iskPerHour);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].weight).toBeGreaterThanOrEqual(sorted[i - 1].weight);
    expect(sorted[sorted.length - 1].weight).toBeGreaterThan(sorted[0].weight);
  });

  it('includes every running route of a charted system', () => {
    const far = systems.find(system => system.id !== state.galaxy.currentSystemId && state.galaxy.visitedSystems[system.id] && npcLanesAt(state, system.id).some(lane => npcLaneFlow(state, lane) > 0))!;
    const own = npcLanesAt(state, far.id).filter(lane => npcLaneFlow(state, lane) > 0).map(lane => lane.id);
    expect(lines.map(line => line.id)).toEqual(expect.arrayContaining(own));
  });

  it('marks routes the player shares', () => {
    const line = lines[0];
    const route = { id: 'r', name: 'r', fleetId: 'f', fromSystemId: line.fromId, toSystemId: line.toId, resourceId: line.good, amountPerRun: 1, enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0 } as TradeRoute;
    const shared = npcLaneLines({ ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: [route] } } }, systems).filter(other => other.shared);
    expect(lines.some(other => other.shared)).toBe(false);
    expect(shared.map(other => other.id)).toContain(line.id);
  });

  it('fades a convoy out where the charted part of its route ends', () => {
    expect(convoyFade({ fromCharted: true, toCharted: true }, 0.5)).toBe(1);
    expect(convoyFade({ fromCharted: true, toCharted: true }, 0)).toBe(0);
    expect(convoyFade({ fromCharted: true, toCharted: false }, NPC_STUB_SHARE + 0.01)).toBe(0);
    expect(convoyFade({ fromCharted: true, toCharted: false }, 0.15)).toBe(1);
    expect(convoyFade({ fromCharted: false, toCharted: true }, 0.5)).toBe(0);
    expect(convoyFade({ fromCharted: false, toCharted: true }, 0.8)).toBe(1);
  });

  it('keeps a few laden convoys flying, one a route, near the view and steady', () => {
    const few = ambientConvoys(lines, () => 0, NOW, new Set());
    expect(few.length).toBe(Math.min(AMBIENT_CONVOYS, lines.filter(line => ladenConvoys(line, NOW).length > 0).length));
    expect(new Set(few.map(convoy => convoy.line.id)).size).toBe(few.length);
    const keys = new Set(few.map(convoy => convoy.key));
    const next = ambientConvoys(lines, line => (keys.has(`${line.id}#0`) ? 5 : 0), NOW + 1000, keys);
    expect(next.filter(convoy => keys.has(convoy.key)).length).toBeGreaterThanOrEqual(few.length - 3);
    const target = lines[lines.length - 1];
    const close = lines.filter(line => ladenConvoys(line, NOW).length > 0).find(line => line === target);
    if (close) expect(ambientConvoys(lines, line => (line === target ? 0 : 500), NOW, new Set())[0].line).toBe(target);
  });

  it('follows the clock alone: laden on the way out, empty on the way back', () => {
    const line = { fromId: 'a', toId: 'b', legMs: 1000 };
    expect(convoyPosition(line, 0, 500)).toEqual({ fromId: 'a', toId: 'b', progress: 0.5, laden: true });
    expect(convoyPosition(line, 0, 1500)).toEqual({ fromId: 'b', toId: 'a', progress: 0.5, laden: false });
    expect(npcLaneLines(state, systems)).toEqual(lines);
  });
});

describe('market event forecasts', () => {
  it('sees nothing without the Market forecasts licence', () => {
    expect(marketEventForecasts(charted(200))).toEqual([]);
  });

  it('looks further ahead with each step and names the system from the second', () => {
    const state = charted(400);
    state.licences = { 'market-forecasts': 1 };
    const one = marketEventForecasts(state);
    state.licences = { 'market-forecasts': 3 };
    const three = marketEventForecasts(state);
    expect(three.length).toBeGreaterThan(one.length);
    for (const forecast of one) {
      expect(forecast.startMs).toBeGreaterThan(NOW);
      expect(forecast.startMs).toBeLessThanOrEqual(NOW + FORECAST_HOURS[1] * HOUR);
      expect(forecast.exact).toBe(false);
    }
    expect(three.every(forecast => forecast.exact)).toBe(true);
    expect(MARKET_FORECAST_EXACT_LEVEL).toBe(2);
  });

  it('forecasts exactly the events that later begin', () => {
    const seed = createInitialState().galaxy.seed;
    const founded = NOW - 30 * 24 * HOUR;
    const upcoming = upcomingMarketEvents(seed, NOW, founded, 20 * HOUR);
    expect(upcoming.length).toBeGreaterThan(0);
    for (const event of upcoming) {
      expect(activeMarketEvents(seed, NOW, founded).some(active => active.id === event.id)).toBe(false);
      expect(activeMarketEvents(seed, event.startMs, founded).map(active => active.id)).toContain(event.id);
    }
  });
});
