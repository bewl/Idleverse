import { describe, expect, it } from 'vitest';
import type { GameState, ShipInstance } from '@/types/game.types';
import { createInitialState } from '@/stores/initialState';
import { classifyFleet, countHulls, selectFleetOverview, selectFleetSummaries } from '@/game/selectors/fleets';

function baseState(): GameState {
  const state = structuredClone(createInitialState());
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    fleet.fleetOrder = null;
    fleet.combatOrder = null;
    fleet.hqOffloadStartedAt = null;
    fleet.wings = fleet.wings.map(wing => ({ ...wing, isDispatched: false }));
  }
  return state;
}

function ship(definitionId: string): ShipInstance {
  return { shipDefinitionId: definitionId } as ShipInstance;
}

describe('fleet selectors', () => {
  it('counts hulls by class with the biggest classes first', () => {
    const hulls = countHulls([ship('hauler'), ship('mining-frigate'), ship('mining-frigate'), ship('destroyer')]);
    expect(hulls).toEqual([
      { shipClass: 'destroyer', count: 1 },
      { shipClass: 'mining-frigate', count: 2 },
      { shipClass: 'hauler', count: 1 },
    ]);
  });

  it('classifies a fleet by its largest hull group', () => {
    expect(classifyFleet(countHulls([ship('mining-frigate'), ship('hauler')]))).toBe('mining');
    expect(classifyFleet(countHulls([ship('destroyer'), ship('frigate'), ship('hauler')]))).toBe('combat');
    expect(classifyFleet(countHulls([ship('hauler'), ship('hauler'), ship('mining-frigate')]))).toBe('hauling');
    expect(classifyFleet(countHulls([ship('shuttle')]))).toBe('empty');
  });

  it('summarises every fleet with its location and hold', () => {
    const state = baseState();
    const summaries = selectFleetSummaries(state);
    expect(summaries).toHaveLength(Object.keys(state.systems.fleet.fleets).length);
    for (const summary of summaries) {
      const fleet = state.systems.fleet.fleets[summary.id];
      expect(summary.systemId).toBe(fleet.currentSystemId);
      expect(summary.shipCount).toBe(fleet.shipIds.length);
      if (summary.holdFraction !== null) {
        expect(summary.holdFraction).toBeGreaterThanOrEqual(0);
        expect(summary.holdFraction).toBeLessThanOrEqual(1);
      }
    }
  });

  it('reports a fleet on a multi-jump route as in transit with the leg end time', () => {
    const state = baseState();
    const fleet = Object.values(state.systems.fleet.fleets)[0];
    fleet.fleetOrder = {
      destinationSystemId: 'sys-b',
      route: [fleet.currentSystemId, 'sys-a', 'sys-b'],
      currentLeg: 1,
      legDepartedAt: 1_000_000,
      legDurationSeconds: 30,
    } as NonNullable<typeof fleet.fleetOrder>;

    const summary = selectFleetSummaries(state).find(entry => entry.id === fleet.id);
    expect(summary?.state).toBe('transit');
    expect(summary?.transit).toEqual({ leg: 2, legs: 2, destinationSystemId: 'sys-b', endsAt: 1_030_000, durationSeconds: 30 });
    expect(selectFleetOverview(state).transitCount).toBe(1);
  });

  it('lets combat orders override every other state', () => {
    const state = baseState();
    const fleet = Object.values(state.systems.fleet.fleets)[0];
    fleet.combatOrder = {} as NonNullable<typeof fleet.combatOrder>;
    expect(selectFleetSummaries(state).find(entry => entry.id === fleet.id)?.state).toBe('combat');
  });
});
