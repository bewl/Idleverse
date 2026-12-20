import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { createInitialState } from '@/stores/initialState';
import { selectRunningTimers } from '@/game/selectors/runningTimers';
import { trainingSecondsForNextLevel } from '@/game/systems/skills/skills.logic';
import { BATCH_TIME_SECONDS } from '@/game/systems/reprocessing/reprocessing.config';

const NOW = 1_800_000_000_000;

function baseState(): GameState {
  const state = structuredClone(createInitialState());
  state.systems.skills = { ...state.systems.skills, activeSkillId: null, activeProgress: 0, queue: [] };
  state.systems.manufacturing = { ...state.systems.manufacturing, queue: [], researchJobs: [], copyJobs: [] };
  state.systems.reprocessing = { ...state.systems.reprocessing, queue: [] };
  state.systems.mining = { ...state.systems.mining, beltRespawnAt: {} };
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    fleet.fleetOrder = null;
    fleet.hqOffloadStartedAt = null;
    fleet.wings = fleet.wings.map(wing => ({ ...wing, isDispatched: false }));
  }
  for (const ship of Object.values(state.systems.fleet.ships)) ship.fleetOrder = null;
  if (state.galaxy) state.galaxy.warp = null;
  return state;
}

describe('selectRunningTimers', () => {
  it('returns nothing when nothing is running', () => {
    expect(selectRunningTimers(baseState(), NOW)).toEqual([]);
  });

  it('reports skill training with remaining time and queue depth', () => {
    const state = baseState();
    const total = trainingSecondsForNextLevel('mining', state.systems.skills.levels['mining'] ?? 0);
    state.systems.skills.activeSkillId = 'mining';
    state.systems.skills.activeProgress = 10;
    state.systems.skills.queue = [{ skillId: 'mining', targetLevel: 5 }, { skillId: 'astrogeology', targetLevel: 1 }];

    const [timer] = selectRunningTimers(state, NOW);
    expect(timer.kind).toBe('skill');
    expect(timer.remainingSeconds).toBe(total - 10);
    expect(timer.totalSeconds).toBe(total);
    expect(timer.detail).toBe('+1 queued');
    expect(timer.panelId).toBe('skills');
  });

  it('scales manufacturing time by the speed multiplier', () => {
    const state = baseState();
    state.modifiers = { ...state.modifiers, 'manufacturing-speed': 1 };
    state.systems.manufacturing.queue = [{ recipeId: 'craft-hull-plate', progress: 0, quantity: 2 }];

    const [timer] = selectRunningTimers(state, NOW);
    expect(timer.kind).toBe('manufacturing');
    expect(timer.totalSeconds).not.toBeNull();
    expect(timer.remainingSeconds).toBeCloseTo((timer.totalSeconds ?? 0), 5);
    expect(timer.label).toContain('×2');
  });

  it('sorts by remaining time and puts open-ended entries last', () => {
    const state = baseState();
    state.systems.reprocessing.queue = [{ oreId: 'ferrock', amount: 100, progress: BATCH_TIME_SECONDS - 5 }];
    state.systems.mining.beltRespawnAt = { 'belt-ferrock': NOW + 120_000, 'belt-corite': NOW - 1 };
    const fleet = Object.values(state.systems.fleet.fleets)[0];
    if (fleet) fleet.hqOffloadStartedAt = NOW - 1000;

    const timers = selectRunningTimers(state, NOW);
    expect(timers.map(timer => timer.kind)).toEqual(
      fleet ? ['reprocessing', 'belt-respawn', 'haul'] : ['reprocessing', 'belt-respawn'],
    );
    expect(timers[0].remainingSeconds).toBe(5);
    expect(timers[1].remainingSeconds).toBe(120);
  });

  it('interpolates the current transit leg from its departure time', () => {
    const state = baseState();
    const fleet = Object.values(state.systems.fleet.fleets)[0];
    expect(fleet).toBeDefined();
    if (!fleet) return;
    fleet.fleetOrder = {
      destinationSystemId: 'sys-3',
      route: ['sys-1', 'sys-2', 'sys-3'],
      currentLeg: 0,
      securityFilter: 'shortest',
      pauseOnArrival: false,
      legDepartedAt: NOW - 20_000,
      legDurationSeconds: 50,
    };

    const [timer] = selectRunningTimers(state, NOW);
    expect(timer.kind).toBe('transit');
    expect(timer.remainingSeconds).toBe(30);
    expect(timer.detail).toBe('Jump 1 of 2');
    expect(timer.systemId).toBe('sys-3');
  });
});
