import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { tradeGoodIds } from '@/game/selectors/trade';
import { describeFilter, evaluateLens, jumpsFrom, lensValue, passesFilter, type MapLens } from '@/game/selectors/mapLens';
import { lensColor, paintLens, scalePosition } from '@/ui/scene/galaxy/lensView';
import type { GameState } from '@/types/game.types';

function visitedAll(): GameState {
  const state = structuredClone(createInitialState());
  const systems = generateGalaxy(state.galaxy.seed);
  state.galaxy.visitedSystems = Object.fromEntries(systems.map(system => [system.id, true]));
  return state;
}

describe('map lens', () => {
  const state = visitedAll();
  const systems = generateGalaxy(state.galaxy.seed);
  const origin = state.galaxy.currentSystemId;
  const good = tradeGoodIds(state.systems.market.prices)[0];

  it('counts jumps outward from the origin', () => {
    const jumps = jumpsFrom(systems, origin, 15, state.galaxy.seed);
    expect(jumps.get(origin)).toBe(0);
    const counts = [...jumps.values()];
    expect(Math.max(...counts)).toBeGreaterThan(3);
    expect(counts.filter(n => n === 1).length).toBeGreaterThan(0);
  });

  it('hides market readings for systems not yet visited', () => {
    const fresh = structuredClone(createInitialState());
    const far = systems.find(system => system.id !== fresh.galaxy.currentSystemId && !fresh.galaxy.visitedSystems[system.id])!;
    expect(lensValue(fresh, far, 'price', good, null)).toBeNull();
    expect(lensValue(fresh, far, 'security', good, null)).not.toBeNull();
  });

  it('keeps only systems that answer every question', () => {
    const lens: MapLens = { colorBy: 'price', good, filters: [
      { id: 'a', metric: 'price', max: 0.95 },
      { id: 'b', metric: 'jumps', max: 5 },
    ] };
    const evaluation = evaluateLens(state, systems, lens, { originId: origin, jumpRangeLY: 15 });
    expect(evaluation.matches).not.toBeNull();
    expect(evaluation.matches!.size).toBeGreaterThan(0);
    const jumps = jumpsFrom(systems, origin, 15, state.galaxy.seed);
    for (const id of evaluation.matches!) {
      expect(evaluation.colorValues.get(id)!).toBeLessThanOrEqual(0.95 + 1e-9);
      expect(jumps.get(id)!).toBeLessThanOrEqual(5);
    }
    const values = evaluation.results.map(result => result.value!);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it('ranks without questions when only colouring', () => {
    const lens: MapLens = { colorBy: 'marketSize', good: '', filters: [] };
    const evaluation = evaluateLens(state, systems, lens, { originId: origin, jumpRangeLY: 15 }, 5);
    expect(evaluation.matches).toBeNull();
    expect(evaluation.results).toHaveLength(5);
    expect(evaluation.results[0].value!).toBeGreaterThanOrEqual(evaluation.results[4].value!);
    expect(evaluation.domain![0]).toBeLessThan(evaluation.domain![2]);
  });

  it('reads filters plainly and tests bounds inclusively', () => {
    expect(describeFilter({ id: 'x', metric: 'price', max: 0.95 })).toBe('Price at most 95% of base');
    expect(describeFilter({ id: 'x', metric: 'jumps', max: 4 })).toBe('Within 4 jumps');
    expect(passesFilter({ id: 'x', metric: 'jumps', max: 4 }, 4)).toBe(true);
    expect(passesFilter({ id: 'x', metric: 'jumps', max: 4 }, null)).toBe(false);
  });

  it('paints matches bright and the rest faded', () => {
    const lens: MapLens = { colorBy: 'security', good: '', filters: [{ id: 'a', metric: 'security', min: 2 }] };
    const evaluation = evaluateLens(state, systems, lens, { originId: origin, jumpRangeLY: 15 });
    const paint = paintLens(lens, evaluation, systems.map(system => system.id))!;
    const high = systems.find(system => system.security === 'highsec')!;
    const low = systems.find(system => system.security === 'nullsec')!;
    expect(paint.get(high.id)!.dim).toBe(false);
    expect(paint.get(low.id)!.dim).toBe(true);
    expect(scalePosition(1, [0.8, 1, 1.2])).toBe(0.5);
    expect(lensColor('price', 0.7, [0.8, 1, 1.2])).toBe('#22d3ee');
  });
});
