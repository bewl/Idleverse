import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { evaluateLens } from '@/game/selectors/mapLens';
import {
  marketEventLink,
  marketEventPressure,
  marketEventSystems,
  marketEventTimeline,
  marketEventTitle,
  marketEventsAt,
  markReach,
  visibleMarketEvents,
  type MarketEventMark,
} from '@/game/selectors/marketEvents';
import type { GameState } from '@/types/game.types';

const HOUR = 3_600_000;

function mark(overrides: Partial<MarketEventMark>): MarketEventMark {
  return {
    id: 'm', kind: 'shortage', centerSystemId: 'sys-0', x: 0.5, y: 0.5, z: 0.5, radius: 0.05,
    goods: ['ferrite'], intensity: 1, known: true, startMs: 0, endMs: 40 * HOUR, relief: null, ...overrides,
  };
}

function chartedEverywhere(): GameState {
  const state = structuredClone(createInitialState());
  const systems = generateGalaxy(state.galaxy.seed);
  state.galaxy.visitedSystems = Object.fromEntries(systems.map(system => [system.id, true]));
  state.lastUpdatedAt = state.corp.foundedAt + 30 * HOUR;
  return state;
}

describe('market event details', () => {
  it('tells building, peak and easing apart', () => {
    const event = mark({});
    expect(marketEventTimeline(event, 5 * HOUR).phase).toBe('building');
    expect(marketEventTimeline(event, 20 * HOUR).phase).toBe('peak');
    expect(marketEventTimeline(event, 35 * HOUR).phase).toBe('easing');
    expect(marketEventTimeline(event, 0).peakStartMs).toBe(10 * HOUR);
  });

  it('fades from the centre to the edge', () => {
    const event = mark({});
    expect(markReach(event, 0.5, 0.5)).toBe(1);
    expect(markReach(event, 0.55, 0.5)).toBe(0);
    expect(markReach(event, 0.525, 0.5)).toBeCloseTo(0.5, 5);
  });

  it('reads shortages as negative pressure and gluts as positive, ignoring rumours', () => {
    const point = { x: 0.5, y: 0.5 };
    expect(marketEventPressure([mark({ kind: 'shortage' })], point)).toBeLessThan(0);
    expect(marketEventPressure([mark({ kind: 'boom' })], point)).toBeLessThan(0);
    expect(marketEventPressure([mark({ kind: 'glut' })], point)).toBeGreaterThan(0);
    expect(marketEventPressure([mark({ known: false })], point)).toBeNull();
    expect(marketEventPressure([mark({})], { x: 0.9, y: 0.9 })).toBeNull();
  });

  it('lists the events at a system strongest first', () => {
    const near = mark({ id: 'near' });
    const off = mark({ id: 'off', x: 0.53 });
    const rumour = mark({ id: 'rumour', known: false });
    expect(marketEventsAt([off, rumour, near], { x: 0.5, y: 0.5 }).map(event => event.id)).toEqual(['near', 'off']);
  });

  it('names events by good and kind', () => {
    expect(marketEventTitle(mark({ kind: 'glut' }))).toMatch(/glut$/);
    expect(marketEventTitle(mark({ kind: 'boom' }))).toBe('Construction boom');
    expect(marketEventTitle(mark({ known: false }))).toBe('Rumoured market event');
  });

  it('finds the systems an event reaches, nearest first', () => {
    const state = createInitialState();
    const systems = generateGalaxy(state.galaxy.seed);
    const centre = systems[100];
    const event = mark({ id: 'reach', centerSystemId: centre.id, x: centre.x, y: centre.y, radius: 0.03 });
    const reached = marketEventSystems(systems, event);
    expect(reached[0]).toBe(centre.id);
    expect(reached.length).toBeGreaterThan(1);
    const distances = reached.map(id => { const system = getSystemById(state.galaxy.seed, id); return Math.hypot(system.x - centre.x, system.y - centre.y); });
    expect(distances.every((distance, index) => distance < event.radius && (index === 0 || distances[index - 1] <= distance))).toBe(true);
    expect(systems.filter(system => Math.hypot(system.x - centre.x, system.y - centre.y) < event.radius).length).toBe(reached.length);
    expect(marketEventSystems(systems, event)).toBe(reached);
  });

  it('links an event to the nearest charted market outside it that can answer it', () => {
    const state = chartedEverywhere();
    const systems = generateGalaxy(state.galaxy.seed);
    const known = visibleMarketEvents(state.galaxy.seed, state.lastUpdatedAt, state.corp.foundedAt, state.galaxy);
    expect(known.length).toBeGreaterThan(0);
    for (const event of known) {
      const link = marketEventLink(state, systems, event);
      if (!link) continue;
      const system = getSystemById(state.galaxy.seed, link.systemId);
      expect(markReach(event, system.x, system.y)).toBe(0);
      expect(link.role).toBe(event.kind === 'glut' ? 'buyer' : 'supplier');
      expect(link.good).toBe(event.goods[0]);
      expect(link.jumps).toBeGreaterThan(0);
    }
    expect(known.some(event => marketEventLink(state, systems, event) !== null)).toBe(true);
    expect(marketEventLink(state, systems, { ...known[0], known: false })).toBeNull();
  });

  it('colours the events lens only where a known event reaches, shortages first', () => {
    const state = chartedEverywhere();
    const systems = generateGalaxy(state.galaxy.seed);
    const evaluation = evaluateLens(state, systems, { colorBy: 'events', good: '', filters: [] }, { originId: state.galaxy.currentSystemId, jumpRangeLY: 15 });
    const values = [...evaluation.colorValues.values()];
    expect(values.some(value => value === null)).toBe(true);
    expect(values.some(value => value !== null)).toBe(true);
    const ranked = evaluation.results.map(result => result.value as number);
    expect(ranked.every((value, index) => index === 0 || ranked[index - 1] <= value)).toBe(true);
  });
});
