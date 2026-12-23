import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import {
  MARKET_EVENT_GRACE_HOURS,
  MARKET_EVENT_MAX_HOURS,
  MARKET_EVENT_MAX_LENGTH_FACTOR,
  MARKET_EVENT_UNTRADED_GOODS,
  activeMarketEvents,
  firstShortage,
  marketEventById,
  upcomingMarketEvents,
  marketEventIntensity,
  marketEventReach,
  marketEventStockFactor,
  type MarketEvent,
} from '@/game/systems/market/marketEvents';
import { getLocalPrice, industryInputs, industryOutputShare, recordMarketTrade } from '@/game/systems/market/market.logic';
import type { GameState } from '@/types/game.types';

const HOUR = 3_600_000;
const NOW = Date.UTC(2027, 0, 1);
const LONG_AGO = NOW - 90 * 24 * HOUR;

function stateAt(nowMs: number, foundedAt: number): GameState {
  const state = structuredClone(createInitialState());
  state.lastUpdatedAt = nowMs;
  state.corp.foundedAt = foundedAt;
  return state;
}

function findAtPeak(seed: number, accept: (event: MarketEvent) => boolean): { event: MarketEvent; at: number } {
  for (let hour = 0; hour < 24 * 60; hour++) {
    const at = NOW + hour * HOUR;
    const event = activeMarketEvents(seed, at, LONG_AGO).find(candidate => accept(candidate) && marketEventIntensity(candidate, at) === 1);
    if (event) return { event, at };
  }
  throw new Error('no matching event at its peak in sixty days');
}

describe('market events', () => {
  it('follow a fixed schedule for a seed and a moment', () => {
    const first = JSON.stringify(activeMarketEvents(7, NOW, LONG_AGO));
    activeMarketEvents(7, NOW + HOUR, LONG_AGO);
    expect(JSON.stringify(activeMarketEvents(7, NOW, LONG_AGO))).toBe(first);
    expect(JSON.stringify(activeMarketEvents(8, NOW, LONG_AGO))).not.toBe(first);
  });

  it('never touches goods that are not sold on station markets', () => {
    for (let hour = 0; hour < 24 * 30; hour += 4) {
      for (const event of activeMarketEvents(7, NOW + hour * HOUR, LONG_AGO)) {
        expect(event.goods.some(good => MARKET_EVENT_UNTRADED_GOODS.includes(good))).toBe(false);
      }
    }
  });

  it('keeps a handful under way across the galaxy at any time', () => {
    const counts = Array.from({ length: 24 * 14 }, (_, hour) => activeMarketEvents(7, NOW + hour * HOUR, LONG_AGO).length);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...counts)).toBeLessThanOrEqual(30);
  });

  it('only reports events that are under way and began after the grace period', () => {
    const foundedAt = NOW - (MARKET_EVENT_GRACE_HOURS + 6) * HOUR;
    expect(activeMarketEvents(7, foundedAt + HOUR, foundedAt).map(event => event.id)).toEqual([firstShortage(7, foundedAt).id]);
    for (const event of activeMarketEvents(7, NOW, foundedAt)) {
      expect(event.startMs).toBeGreaterThanOrEqual(foundedAt + MARKET_EVENT_GRACE_HOURS * HOUR);
      expect(event.startMs).toBeLessThanOrEqual(NOW);
      expect(event.endMs).toBeGreaterThan(NOW);
      expect(event.endMs - event.startMs).toBeLessThanOrEqual(MARKET_EVENT_MAX_HOURS * MARKET_EVENT_MAX_LENGTH_FACTOR * HOUR);
    }
  });

  it('sends a new corporation one shortage at HQ a few minutes after founding', () => {
    const foundedAt = NOW;
    const first = firstShortage(7, foundedAt);
    expect(first.kind).toBe('shortage');
    expect(first.centerSystemId).toBe('home');
    expect(activeMarketEvents(7, foundedAt + 60_000, foundedAt)).toEqual([]);
    expect(upcomingMarketEvents(7, foundedAt, foundedAt, HOUR).map(event => event.id)).toContain(first.id);
    expect(activeMarketEvents(7, first.startMs + HOUR, foundedAt).map(event => event.id)).toEqual([first.id]);
    expect(marketEventById(7, first.id)).toEqual(first);
  });

  it('still lifts the price at HQ when the player sold there before it began', () => {
    const state = structuredClone(createInitialState());
    state.lastUpdatedAt = state.corp.foundedAt + 2 * 60_000;
    state.galaxy = recordMarketTrade(state, 'ferrock', 'home', 600);
    const before = getLocalPrice(state, 'ferrock', 'home');
    const later = { ...state, lastUpdatedAt: state.corp.foundedAt + HOUR };
    expect(getLocalPrice(later, 'ferrock', 'home')).toBeGreaterThan(before * 1.2);
  });

  it('builds up, holds and winds down over its life, strongest at its centre', () => {
    const [event] = activeMarketEvents(7, NOW, LONG_AGO);
    const span = event.endMs - event.startMs;
    expect(marketEventIntensity(event, event.startMs)).toBe(0);
    expect(marketEventIntensity(event, event.startMs + span * 0.1)).toBeGreaterThan(0);
    expect(marketEventIntensity(event, event.startMs + span * 0.1)).toBeLessThan(1);
    expect(marketEventIntensity(event, event.startMs + span * 0.5)).toBe(1);
    expect(marketEventIntensity(event, event.endMs)).toBe(0);
    expect(marketEventReach(event, event.x, event.y)).toBe(1);
    expect(marketEventReach(event, event.x + event.radius * 0.5, event.y)).toBeGreaterThan(0);
    expect(marketEventReach(event, event.x + event.radius * 1.01, event.y)).toBe(0);
  });

  it('moves only the goods it names, by its strength at the centre and peak', () => {
    const { event, at } = findAtPeak(7, candidate => candidate.kind === 'shortage');
    expect(marketEventStockFactor([event], event.x, event.y, event.goods[0], at)).toBeCloseTo(event.strength, 6);
    expect(marketEventStockFactor([event], event.x, event.y, 'not-a-good', at)).toBe(1);
    expect(marketEventStockFactor([event], event.x + event.radius * 2, event.y, event.goods[0], at)).toBe(1);
  });

  it('raises prices where a good runs short and lowers them where it piles up', () => {
    const seed = createInitialState().galaxy.seed;
    for (const kind of ['shortage', 'glut'] as const) {
      const { event, at } = findAtPeak(seed, candidate => candidate.kind === kind);
      const good = event.goods[0];
      const withEvents = getLocalPrice(stateAt(at, LONG_AGO), good, event.centerSystemId);
      const calm = getLocalPrice(stateAt(at, at), good, event.centerSystemId);
      if (kind === 'shortage') expect(withEvents).toBeGreaterThan(calm);
      else expect(withEvents).toBeLessThan(calm);
    }
  });

  it('passes a glut of ore on to the minerals refined from it', () => {
    const seed = createInitialState().galaxy.seed;
    const { event, at } = findAtPeak(seed, candidate => candidate.kind === 'glut' && Object.keys(industryInputsByOre()).includes(candidate.goods[0]));
    const mineral = industryInputsByOre()[event.goods[0]];
    expect(industryOutputShare(stateAt(at, LONG_AGO), mineral, event.centerSystemId)).toBeGreaterThan(1);
    expect(industryOutputShare(stateAt(at, at), mineral, event.centerSystemId)).toBe(1);
  });
});

function industryInputsByOre(): Record<string, string> {
  const byOre: Record<string, string> = {};
  for (const mineral of ['ferrite', 'silite', 'vexirite', 'isorium', 'noxium', 'zyridium', 'megacite', 'voidsteel']) {
    for (const input of industryInputs(mineral)) byOre[input.resourceId] ??= mineral;
  }
  return byOre;
}
