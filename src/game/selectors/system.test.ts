import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { beltDeposits, readyMiningWings, visibleAnomalies, wingRateAt } from '@/game/selectors/system';
import { layoutSystem } from '@/ui/scene/system/systemLayout';
import type { GameState } from '@/types/game.types';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

function homeBelt(state: GameState) {
  const system = getSystemById(state.galaxy.seed, state.galaxy.currentSystemId);
  const body = system.bodies.find(candidate => candidate.type === 'asteroid-belt' && candidate.beltIds.length > 0);
  if (!body) throw new Error('home system has no belt');
  return { system, body };
}

describe('system belts', () => {
  it('lists each deposit with a status and marks a deposit as mined out until it grows back', () => {
    const state = fresh();
    const { system, body } = homeBelt(state);
    const beltId = body.beltIds[0];
    state.systems.mining.beltRespawnAt[beltId] = state.lastUpdatedAt + 60_000;
    const deposits = beltDeposits(state, system.id, body);
    expect(deposits.length).toBe(body.beltIds.length);
    expect(deposits.find(deposit => deposit.beltId === beltId)?.status).toBe('depleted');
  });

  it('offers the starter mining wing and estimates a positive rate on a free deposit', () => {
    const state = fresh();
    const { system, body } = homeBelt(state);
    const wings = readyMiningWings(state, system.id);
    expect(wings.length).toBeGreaterThan(0);
    const free = beltDeposits(state, system.id, body).find(deposit => deposit.status === 'free' || deposit.status === 'mining');
    expect(free).toBeDefined();
    const rate = wingRateAt(state, wings[0].fleetId, wings[0].wingId, free!.beltId);
    expect(rate).not.toBeNull();
    expect(rate!).toBeGreaterThan(0);
  });

  it('hides anomalies until exploration is unlocked', () => {
    const state = fresh();
    state.unlocks['system-exploration'] = false;
    expect(visibleAnomalies(state, state.galaxy.currentSystemId)).toEqual([]);
  });
});

describe('system layout', () => {
  it('places the same system the same way every time and keeps bodies inside the scene', () => {
    const state = fresh();
    const { system } = homeBelt(state);
    const first = layoutSystem(system, 1200, 800);
    const second = layoutSystem(system, 1200, 800);
    expect(second.bodies.map(entry => [entry.x, entry.y])).toEqual(first.bodies.map(entry => [entry.x, entry.y]));
    for (const entry of first.bodies) {
      expect(entry.x).toBeGreaterThan(0);
      expect(entry.x).toBeLessThan(1200);
      expect(entry.y).toBeGreaterThan(0);
      expect(entry.y).toBeLessThan(800);
    }
  });
});
