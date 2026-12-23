import type { FleetWing, GameState, PilotInstance, ShipInstance } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { createInitialState } from '@/stores/initialState';
import { FOCUS_DEFINITIONS, type FocusId } from '@/game/focus/focus.config';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { STARTING_SYSTEM_ID } from '@/game/galaxy/charted';
import { computeFleetJumpRange } from '@/game/systems/fleet/fleet.logic';
import { CORP_BASE_MODIFIERS } from '@/game/licences/corpBase';
import { FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { licenceUnlocks } from '@/game/licences/licences.logic';

/** <summary>What the player enters when founding a corporation.</summary> */
export interface FoundingChoice {
  name: string;
  motto: string;
  focus: FocusId;
}

/** <summary>The longest corporation name.</summary> */
export const CORP_NAME_MAX = 32;

/** <summary>The longest corporation motto.</summary> */
export const CORP_MOTTO_MAX = 80;

const STARTER_FLEET_ID = 'fleet-starter';
const STARTER_BELT_ID = 'belt-ferrock';

/**
 * <summary>A fresh game whose corporation has not been founded yet, so the game asks the player to describe it.</summary>
 * <returns>The usual starting state, marked as waiting for its founding.</returns>
 */
export function createUnfoundedState(): GameState {
  const state = createInitialState();
  return { ...state, corp: { ...state.corp, awaitingFounding: true } };
}

function distance(a: StarSystem, b: StarSystem): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * <summary>The low-security systems nearest to the starting system, nearest first.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <param name="count">How many to return.</param>
 */
export function nearestLowsec(seed: number, count: number): StarSystem[] {
  const systems = generateGalaxy(seed);
  const home = systems.find(system => system.id === STARTING_SYSTEM_ID);
  if (!home) return [];
  return systems
    .filter(system => system.security === 'lowsec')
    .sort((a, b) => distance(home, a) - distance(home, b))
    .slice(0, count);
}

/**
 * <summary>Starts a new game for a corporation the player has described: its name, motto and focus, with the ships, marks, licences, starting place and charts that focus begins with. Nothing is locked by the choice.</summary>
 * <param name="choice">What the player entered; the name and motto are trimmed and cut to length.</param>
 * <returns>The new game state.</returns>
 */
export function foundCorporation(choice: FoundingChoice): GameState {
  const base = createInitialState();
  const { start } = FOCUS_DEFINITIONS[choice.focus];
  const lowsec = nearestLowsec(base.galaxy.seed, Math.max(1, start.chartedLowsec));
  const systemId = start.place === 'border' ? lowsec[0]?.id ?? STARTING_SYSTEM_ID : STARTING_SYSTEM_ID;
  const mines = start.hulls.includes('mining-frigate');
  const founder = Object.values(base.systems.fleet.pilots)[0];
  const starter = Object.values(base.systems.fleet.ships)[0];
  const fleet = base.systems.fleet.fleets[STARTER_FLEET_ID];

  const ships: Record<string, ShipInstance> = {};
  start.hulls.forEach((hullId, index) => {
    const id = index === 0 ? starter.id : `${starter.id}-${index + 1}`;
    ships[id] = {
      ...starter,
      id,
      shipDefinitionId: hullId,
      customName: undefined,
      activity: mines ? 'mining' : 'idle',
      assignedBeltId: mines ? STARTER_BELT_ID : undefined,
      assignedPilotId: index === 0 ? founder.id : null,
      systemId,
    };
  });
  const shipIds = Object.keys(ships);
  const pilot: PilotInstance = { ...founder, currentSystemId: systemId, assignedShipId: shipIds[0] };
  const wing: FleetWing = { ...fleet.wings[0], name: start.wingName, type: start.wingType, shipIds };

  const visitedSystems = { ...base.galaxy.visitedSystems };
  if (start.chartedLowsec > 0) for (const system of lowsec) visitedSystems[system.id] = true;

  const licences = { ...FOCUS_LICENCES[choice.focus].start };
  const name = choice.name.trim().slice(0, CORP_NAME_MAX) || base.corp.name;
  const motto = choice.motto.trim().slice(0, CORP_MOTTO_MAX);
  const state: GameState = {
    ...base,
    corp: { name, foundedAt: base.corp.foundedAt, focus: choice.focus, ...(motto ? { motto } : {}) },
    resources: { ...base.resources, ...start.goods, credits: start.credits },
    galaxy: { ...base.galaxy, visitedSystems },
    unlocks: { ...base.unlocks, ...licenceUnlocks(licences) },
    licences,
    modifiers: { ...base.modifiers, ...CORP_BASE_MODIFIERS },
    systems: {
      ...base.systems,
      fleet: {
        ...base.systems.fleet,
        ships,
        pilots: { [pilot.id]: pilot },
        fleets: { [STARTER_FLEET_ID]: { ...fleet, name: start.fleetName, shipIds, currentSystemId: systemId, wings: [wing] } },
      },
    },
  };
  state.systems.fleet.fleets[STARTER_FLEET_ID].maxJumpRangeLY = computeFleetJumpRange(state, shipIds);
  return state;
}
