import { licenceName, meets } from '@/game/licences/licences.logic';
import type { Anomaly, AnomalyType, GameState, PlayerFleet, FleetWing } from '@/types/game.types';
import type { CelestialBody, StarSystem } from '@/types/galaxy.types';
import type { OutpostState, StationDefinition } from '@/types/faction.types';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { assignWingToMiningBelt } from '@/game/systems/fleet/wings.logic';
import { getFleetMiningResourceRates } from '@/game/hooks/useResourceRates';
import { getOutpostInSystem, getStationInSystem } from '@/game/systems/factions/faction.logic';
import { beltPoolIn, beltRespawnAtIn } from '@/game/systems/mining/beltKeys';

/** <summary>What a single ore deposit inside a belt is doing right now.</summary> */
export type DepositStatus = 'locked' | 'depleted' | 'mining' | 'free';

/** <summary>One ore deposit in a belt, with who is working it and how fast.</summary> */
export interface BeltDeposit {
  beltId: string;
  name: string;
  oreNames: string[];
  richness: number;
  status: DepositStatus;
  lockedBy: string | null;
  respawnAt: number | null;
  /** <summary>Units of ore left, and how many the deposit holds when full.</summary> */
  unitsLeft: number;
  unitsFull: number;
  miningShips: number;
  miningWingNames: string[];
  ratePerSecond: number;
}

/** <summary>A mining wing that is in the system, idle or mining, and free to take a new belt.</summary> */
export interface ReadyWing {
  fleetId: string;
  fleetName: string;
  wingId: string;
  wingName: string;
  shipCount: number;
  currentBeltId: string | null;
}

/** <summary>The station or outpost in a system and what the corporation can do with it.</summary> */
export interface SystemStructures {
  station: StationDefinition | null;
  outpost: OutpostState | null;
  standing: number;
  isDocked: boolean;
  isRegistered: boolean;
  isHq: boolean;
  isOutpostHq: boolean;
  canDock: boolean;
  canRegister: boolean;
  registerBlocker: string | null;
  canSetHq: boolean;
  canDeployPos: boolean;
}

/** <summary>Plain-language names for each anomaly type.</summary> */
export const ANOMALY_LABEL: Record<AnomalyType, string> = {
  'ore-pocket': 'Ore pocket',
  'data-site': 'Archive',
  'relic-site': 'Ruin',
  'combat-site': 'Hideout',
  wormhole: 'Wormhole',
};

/** <summary>Plain-language names for each body type.</summary> */
export const BODY_LABEL: Record<CelestialBody['type'], string> = {
  rocky: 'Rocky planet',
  barren: 'Barren planet',
  'gas-giant': 'Gas giant',
  'ice-giant': 'Ice giant',
  'asteroid-belt': 'Asteroid belt',
  moon: 'Moon',
  'water-world': 'Ocean world',
  'lava-world': 'Lava world',
};

/** <summary>The total of a set of rates.</summary> */
export function sumRates(rates: Record<string, number>): number {
  return Object.values(rates).reduce((sum, value) => sum + value, 0);
}

/** <summary>The state as if only the kept ships existed, for measuring what they do on their own.</summary> */
export function withOnlyShips(state: GameState, keep: (shipId: string) => boolean): GameState {
  const ships = Object.fromEntries(Object.entries(state.systems.fleet.ships).filter(([shipId]) => keep(shipId)));
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } };
}

function fleetsIn(state: GameState, systemId: string): PlayerFleet[] {
  return Object.values(state.systems.fleet.fleets).filter(fleet => fleet.currentSystemId === systemId && fleet.shipIds.length > 0);
}

/** <summary>Ore per second currently coming out of one deposit in one system.</summary> */
export function depositRate(state: GameState, systemId: string, beltId: string): number {
  const ships = state.systems.fleet.ships;
  return sumRates(getFleetMiningResourceRates(withOnlyShips(state, shipId => {
    const ship = ships[shipId];
    return ship.systemId === systemId && ship.activity === 'mining' && ship.assignedBeltId === beltId;
  })));
}

/** <summary>Every deposit in a belt body, with its lock, depletion and mining state.</summary> */
export function beltDeposits(state: GameState, systemId: string, body: CelestialBody): BeltDeposit[] {
  const fleets = fleetsIn(state, systemId);
  return body.beltIds.flatMap(beltId => {
    const def = ORE_BELTS[beltId];
    if (!def) return [];
    const wingNames: string[] = [];
    let miningShips = 0;
    for (const fleet of fleets) {
      for (const wing of fleet.wings ?? []) {
        const count = wing.shipIds.filter(shipId => {
          const ship = state.systems.fleet.ships[shipId];
          return ship?.activity === 'mining' && ship.assignedBeltId === beltId && ship.systemId === systemId;
        }).length;
        if (count > 0) {
          miningShips += count;
          wingNames.push(wing.name);
        }
      }
    }
    const requirement = def.requiredLicence;
    const locked = !meets(state, requirement);
    const respawnAt = beltRespawnAtIn(state, systemId, beltId);
    const depleted = respawnAt > 0 && state.lastUpdatedAt < respawnAt;
    const unitsFull = Math.floor(def.poolSize * (1 + (state.modifiers['belt-pool-size'] ?? 0)));
    const status: DepositStatus = locked ? 'locked' : depleted ? 'depleted' : miningShips > 0 ? 'mining' : 'free';
    return [{
      beltId,
      name: def.name,
      oreNames: def.outputs.map(output => RESOURCE_REGISTRY[output.resourceId]?.name ?? output.resourceId),
      richness: body.richness[beltId] ?? 1,
      status,
      lockedBy: locked && requirement ? licenceName(requirement) : null,
      respawnAt: depleted ? respawnAt : null,
      unitsLeft: depleted ? 0 : respawnAt > 0 ? unitsFull : Math.min(unitsFull, beltPoolIn(state, systemId, beltId) ?? unitsFull),
      unitsFull,
      miningShips,
      miningWingNames: wingNames,
      ratePerSecond: miningShips > 0 ? depositRate(state, systemId, beltId) : 0,
    }];
  });
}

function currentBeltOf(state: GameState, wing: FleetWing): string | null {
  for (const shipId of wing.shipIds) {
    const ship = state.systems.fleet.ships[shipId];
    if (ship?.activity === 'mining' && ship.assignedBeltId) return ship.assignedBeltId;
  }
  return null;
}

/** <summary>Mining wings in the system that can be sent to a belt now, idle ones first.</summary> */
export function readyMiningWings(state: GameState, systemId: string): ReadyWing[] {
  const result: ReadyWing[] = [];
  for (const fleet of fleetsIn(state, systemId)) {
    if (fleet.fleetOrder) continue;
    for (const wing of fleet.wings ?? []) {
      if (wing.type !== 'mining' || wing.isDispatched || wing.shipIds.length === 0) continue;
      result.push({
        fleetId: fleet.id,
        fleetName: fleet.name,
        wingId: wing.id,
        wingName: wing.name,
        shipCount: wing.shipIds.length,
        currentBeltId: currentBeltOf(state, wing),
      });
    }
  }
  return result.sort((a, b) => Number(!!a.currentBeltId) - Number(!!b.currentBeltId));
}

/** <summary>Ore per second a wing would pull from a deposit if it were sent there, or null if it cannot go.</summary> */
export function wingRateAt(state: GameState, fleetId: string, wingId: string, beltId: string): number | null {
  const next = assignWingToMiningBelt(state, fleetId, wingId, beltId);
  if (!next) return null;
  const wing = next.systems.fleet.fleets[fleetId]?.wings?.find(candidate => candidate.id === wingId);
  if (!wing) return null;
  const members = new Set(wing.shipIds);
  return sumRates(getFleetMiningResourceRates(withOnlyShips(next, shipId => members.has(shipId))));
}

/** <summary>Anomalies worth showing: everything once exploration is unlocked, minus the spent ones.</summary> */
export function visibleAnomalies(state: GameState, systemId: string): Anomaly[] {
  if (!state.unlocks['system-exploration']) return [];
  return (state.galaxy?.anomalies?.[systemId] ?? []).filter(anomaly => !anomaly.depleted);
}

/** <summary>Station and outpost state for a system, with the reasons an action is unavailable.</summary> */
export function systemStructures(state: GameState, system: StarSystem, systemIndex: number): SystemStructures {
  const galaxy = state.galaxy;
  const factions = state.systems.factions;
  const station = galaxy ? getStationInSystem(system, galaxy.seed, systemIndex) : null;
  const outpost = getOutpostInSystem(state, system.id);
  const standing = station ? factions.rep[station.factionId] ?? 0 : 0;
  const credits = state.resources.credits ?? 0;
  const inWarp = !!galaxy?.warp;
  const isDocked = !!station && factions.dockedStationId === station.id;
  const isRegistered = !!station && (factions.registeredStations ?? []).includes(station.id);
  const isHq = !!station && factions.homeStationId === station.id;
  const isOutpostHq = !!outpost && factions.homeStationId === outpost.id;
  let registerBlocker: string | null = null;
  if (station && !isRegistered) {
    if (!isDocked) registerBlocker = 'Dock here first';
    else if (standing < station.registrationRepRequired) registerBlocker = `Needs ${station.registrationRepRequired} standing (you have ${standing})`;
    else if (credits < station.registrationCost) registerBlocker = 'Not enough marks';
  }
  return {
    station,
    outpost,
    standing,
    isDocked,
    isRegistered,
    isHq,
    isOutpostHq,
    canDock: !!station && !isDocked && !inWarp && standing >= station.minRepToDock,
    canRegister: !!station && !isRegistered && registerBlocker === null,
    registerBlocker,
    canSetHq: !!station && isRegistered && !isHq,
    canDeployPos: !inWarp && !outpost && (state.resources['pos-core'] ?? 0) > 0 && fleetsIn(state, system.id).length > 0,
  };
}
