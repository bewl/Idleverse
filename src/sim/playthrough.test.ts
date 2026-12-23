import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIM_START, playthrough, type SimCheckpoint } from '@/sim/playthrough';
import { takeOverWorld, type SimWorld } from '@/sim/world';

let world: SimWorld | null = null;

function play(marks: number[], luck = 1, from?: SimCheckpoint): SimCheckpoint[] {
  const found: SimCheckpoint[] = [];
  world = takeOverWorld(SIM_START + (from?.hour ?? 0) * 3_600_000, from?.randomState ?? luck);
  try {
    playthrough(world, { focus: 'mercenary', marks, stepSeconds: 10, from }, checkpoint => found.push(JSON.parse(JSON.stringify(checkpoint)) as SimCheckpoint));
  } finally {
    world.restore();
  }
  return found;
}

beforeEach(() => vi.useRealTimers());
afterEach(() => world?.restore());

describe('a simulated playthrough', () => {
  it('plays out the same way every time, and carries on from a checkpoint as if it never stopped', () => {
    const [first, second] = play([1, 2]);
    expect(second.worth).toBeGreaterThan(first.worth);
    expect(Object.keys(second.orders).length).toBeGreaterThan(0);
    expect(play([1])[0]).toEqual(first);
    expect(play([2], 1, first)[0]).toEqual(second);
  }, 60_000);

  it('gives other random events with another luck value', () => {
    expect(play([1], 2)[0].randomState).not.toBe(play([1], 1)[0].randomState);
  }, 60_000);

  it('refuses a step that would miss a check', () => {
    expect(() => playthrough(world ?? takeOverWorld(SIM_START, 1), { focus: 'trader', marks: [1], stepSeconds: 7 }, () => undefined)).toThrow('does not divide');
  });
});

describe('the simulated world', () => {
  it('controls the clocks and random numbers, and gives the real ones back', () => {
    const [realDate, realRandom] = [Date, Math.random];
    world = takeOverWorld(5_000, 1);
    world.setNow(9_000);
    expect([Date.now(), new Date().getTime(), performance.now()]).toEqual([9_000, 9_000, 4_000]);
    expect(new Date(1).getTime()).toBe(1);
    const numbers = [Math.random(), Math.random()];
    world.restore();
    expect(Date).toBe(realDate);
    expect(Math.random).toBe(realRandom);
    world = takeOverWorld(5_000, 1);
    expect([Math.random(), Math.random()]).toEqual(numbers);
  });
});
