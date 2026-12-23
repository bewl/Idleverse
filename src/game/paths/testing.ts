import type { GameState } from '@/types/game.types';
import { foundCorporation } from '@/game/focus/founding';
import { FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { runTick } from '@/game/core/tickRunner';
import { RANK_STEPS, countPath } from '@/game/paths/ranks';
import { baseSystemId, systemsWithin } from '@/game/paths/places';

/** <summary>For tests: the state with a path raised to a rank.</summary> */
export function withRank(state: GameState, focus: FocusId, rank: number): GameState {
  return RANK_STEPS[focus].filter(step => step.rank <= rank).reduce((s, step) => countPath(s, step.counter, step.goal), state);
}

/** <summary>For tests: a founded corporation with ranks, marks and charts of everything near HQ.</summary> */
export function rankedCorp(focus: FocusId, ranks: Partial<Record<FocusId, number>>): GameState {
  const founded = foundCorporation({ name: 'Test', motto: '', focus });
  const state = FOCUS_IDS.reduce((s, id) => ranks[id] ? withRank(s, id, ranks[id]) : s, founded);
  const visitedSystems = { ...state.galaxy.visitedSystems };
  for (const system of systemsWithin(state.galaxy.seed, baseSystemId(state), 8)) visitedSystems[system.id] = true;
  return { ...state, resources: { ...state.resources, credits: 5_000_000 }, galaxy: { ...state.galaxy, visitedSystems } };
}

/** <summary>For tests: the first fleet's id.</summary> */
export function firstFleet(state: GameState): string {
  return Object.keys(state.systems.fleet.fleets)[0];
}

/** <summary>For tests: adds crewed cruisers to the first fleet.</summary> */
export function withCruisers(state: GameState, count: number): GameState {
  const fleetId = firstFleet(state);
  const fleet = state.systems.fleet.fleets[fleetId];
  const model = state.systems.fleet.ships[fleet.shipIds[0]];
  const ids = Array.from({ length: count }, (_, index) => `test-cruiser-${index}`);
  const ships = { ...state.systems.fleet.ships };
  const pilots = { ...state.systems.fleet.pilots };
  const [pilot] = Object.values(pilots);
  for (const id of ids) {
    ships[id] = { ...model, id, shipDefinitionId: 'cruiser', assignedPilotId: `pilot-${id}`, activity: 'idle', assignedBeltId: undefined };
    pilots[`pilot-${id}`] = { ...pilot, id: `pilot-${id}`, assignedShipId: id };
  }
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships, pilots, fleets: { ...state.systems.fleet.fleets, [fleetId]: { ...fleet, shipIds: [...fleet.shipIds, ...ids], wings: (fleet.wings ?? []).map((wing, index) => index === 0 ? { ...wing, shipIds: [...wing.shipIds, ...ids] } : wing) } } } } };
}

/** <summary>For tests: the state after some hours in one-minute ticks.</summary> */
export function afterHours(state: GameState, hours: number, stepSeconds = 60): GameState {
  let s = state;
  for (let i = 0; i < (hours * 3600) / stepSeconds; i++) s = runTick(s, stepSeconds).newState;
  return s;
}
