import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { createInitialState } from '@/stores/initialState';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { estimateSecondsToFull, selectFleetPrimaryAction } from '@/game/selectors/fleetActions';

function baseState(): GameState {
  const state = structuredClone(createInitialState());
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    fleet.fleetOrder = null;
    fleet.combatOrder = null;
    fleet.hqOffloadStartedAt = null;
    fleet.wings = [];
  }
  return state;
}

function summaryFor(state: GameState, overrides: Partial<FleetSummary> = {}): FleetSummary {
  const summary = selectFleetSummaries(state)[0];
  return { ...summary, ...overrides };
}

describe('fleet primary action', () => {
  it('points to the map while a fleet travels or fights', () => {
    const state = baseState();
    expect(selectFleetPrimaryAction(state, summaryFor(state, { state: 'transit' })).kind).toBe('locate');
    expect(selectFleetPrimaryAction(state, summaryFor(state, { state: 'combat' })).kind).toBe('locate');
  });

  it('offers to haul home once the hold is nearly full and the fleet is away from HQ', () => {
    const state = baseState();
    const fleet = Object.values(state.systems.fleet.fleets)[0];
    state.systems.factions.homeStationSystemId = 'home-system';
    fleet.currentSystemId = 'belt-system';
    fleet.cargoHold = { veldspar: 500 };
    const action = selectFleetPrimaryAction(state, summaryFor(state, { state: 'mining', holdFraction: 0.92 }));
    expect(action).toEqual({ kind: 'haul', label: 'Haul to HQ now' });
  });

  it('falls back to orders when the hold has room', () => {
    const state = baseState();
    const fleet = Object.values(state.systems.fleet.fleets)[0];
    state.systems.factions.homeStationSystemId = 'home-system';
    fleet.currentSystemId = 'belt-system';
    fleet.cargoHold = { veldspar: 10 };
    expect(selectFleetPrimaryAction(state, summaryFor(state, { state: 'mining', holdFraction: 0.2 })).kind).toBe('orders');
    expect(selectFleetPrimaryAction(state, summaryFor(state, { state: 'idle', holdFraction: 0.2 })).label).toBe('Give orders');
  });
});

describe('hold fill estimate', () => {
  it('projects the time left from the recent fill rate', () => {
    const samples = [{ at: 0, used: 100 }, { at: 10_000, used: 200 }];
    expect(estimateSecondsToFull(samples, 1000)).toBe(80);
  });

  it('reports a full hold as zero and an idle hold as unknown', () => {
    expect(estimateSecondsToFull([{ at: 0, used: 1000 }], 1000)).toBe(0);
    expect(estimateSecondsToFull([{ at: 0, used: 300 }, { at: 20_000, used: 300 }], 1000)).toBeNull();
  });

  it('waits for enough history before guessing', () => {
    expect(estimateSecondsToFull([{ at: 0, used: 100 }, { at: 2_000, used: 150 }], 1000)).toBeNull();
  });
});
