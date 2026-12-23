import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { beltDeposits, readyMiningWings, visibleAnomalies, wingRateAt } from '@/game/selectors/system';
import type { GameState } from '@/types/game.types';
import { beltKey } from '@/game/systems/mining/beltKeys';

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
    state.systems.mining.beltRespawnAt[beltKey(system.id, beltId)] = state.lastUpdatedAt + 60_000;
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

describe('ore left in a belt', () => {
  it('starts full, follows what was mined, and is empty while mined out', () => {
    const state = fresh();
    const { system, body } = homeBelt(state);
    const beltId = body.beltIds[0];
    const left = () => beltDeposits(state, system.id, body).find(deposit => deposit.beltId === beltId)!;
    expect(left().unitsLeft).toBe(left().unitsFull);
    state.systems.mining.beltPool[beltKey(system.id, beltId)] = 1200;
    expect(left().unitsLeft).toBe(1200);
    state.systems.mining.beltRespawnAt[beltKey(system.id, beltId)] = state.lastUpdatedAt + 60_000;
    expect(left().unitsLeft).toBe(0);
  });
});
