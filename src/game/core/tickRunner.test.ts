import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { runTick } from '@/game/core/tickRunner';
import { processOfflineProgress } from '@/game/offline/offlineCalc';
import { createInitialState } from '@/stores/initialState';

function advance(state: GameState, ticks: number, deltaSeconds: number): GameState {
  let current = state;
  for (let index = 0; index < ticks; index += 1) {
    current = runTick(current, deltaSeconds).newState;
  }
  return current;
}

describe('runTick', () => {
  it('produces identical results from identical input', () => {
    const base = createInitialState();
    const left = advance(structuredClone(base), 90, 1);
    const right = advance(structuredClone(base), 90, 1);
    expect(left).toEqual(right);
  });

  it('does not mutate the state it is given', () => {
    const base = createInitialState();
    const before = JSON.stringify(base);
    advance(base, 30, 1);
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe('processOfflineProgress', () => {
  it('is deterministic and stamps the reconcile time', () => {
    const now = 1_800_000_000_000;
    const base = { ...createInitialState(), lastUpdatedAt: now - 600_000 };
    const left = processOfflineProgress(structuredClone(base), now);
    const right = processOfflineProgress(structuredClone(base), now);
    expect(left).toEqual(right);
    expect(left.summary.elapsedSeconds).toBe(600);
    expect(left.summary.wasCapped).toBe(false);
    expect(left.newState.lastUpdatedAt).toBe(now);
  });
});
