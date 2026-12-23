import { fleetSlots } from '@/game/paths/focuses';
import type { GameState, PlayerFleet, ShipClass, ShipInstance } from '@/types/game.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getTotalFleetPayroll } from '@/game/systems/fleet/fleet.logic';
import { getFleetStorageCapacity, getFleetStoredCargo } from '@/game/systems/fleet/wings.logic';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { getFleetMiningResourceRates } from '@/game/hooks/useResourceRates';
import { fleetState, fleetTransit, type FleetState, type FleetTransit } from '@/game/systems/fleet/fleetState';
import { beltRespawnAtIn } from '@/game/systems/mining/beltKeys';

export type { FleetState, FleetTransit };

export type FleetKind = 'mining' | 'combat' | 'hauling' | 'empty';

/** <summary>Why a fleet told to mine is bringing in nothing: its hold is full, every belt it works is mined out, or no miner has a pilot.</summary> */
export type FleetStall = 'hold-full' | 'mined-out' | 'no-pilot';

export interface FleetHullCount {
  shipClass: ShipClass;
  count: number;
}

export interface FleetSummary {
  id: string;
  name: string;
  systemId: string;
  shipCount: number;
  hulls: FleetHullCount[];
  kind: FleetKind;
  state: FleetState;
  holdUsed: number;
  holdCapacity: number;
  holdFraction: number | null;
  transit: FleetTransit | null;
  combatRating: number;
  oreRate: number;
  commanderId: string | null;
  stall: FleetStall | null;
  stallEndsAt: number | null;
}

export interface FleetOverview {
  fleetCount: number;
  maxFleets: number;
  shipCount: number;
  reserveShipCount: number;
  workingCount: number;
  transitCount: number;
  oreRate: number;
  holdUsed: number;
  holdCapacity: number;
  combatRating: number;
  strongestFleetId: string | null;
  payrollPerDay: number;
}

const HULL_GROUP: Record<ShipClass, Exclude<FleetKind, 'empty'> | null> = {
  'mining-frigate': 'mining',
  exhumer: 'mining',
  hauler: 'hauling',
  frigate: 'combat',
  destroyer: 'combat',
  cruiser: 'combat',
  battleship: 'combat',
  shuttle: null,
};

const HULL_ORDER: ShipClass[] = ['battleship', 'cruiser', 'exhumer', 'destroyer', 'mining-frigate', 'hauler', 'frigate', 'shuttle'];

function fleetShips(state: GameState, fleet: PlayerFleet): ShipInstance[] {
  return fleet.shipIds.map(id => state.systems.fleet.ships[id]).filter((ship): ship is ShipInstance => !!ship);
}

/** <summary>Counts a fleet's hulls by class, largest classes first.</summary> */
export function countHulls(ships: ShipInstance[]): FleetHullCount[] {
  const counts = new Map<ShipClass, number>();
  for (const ship of ships) {
    const shipClass = HULL_DEFINITIONS[ship.shipDefinitionId]?.shipClass;
    if (shipClass) counts.set(shipClass, (counts.get(shipClass) ?? 0) + 1);
  }
  return HULL_ORDER.filter(shipClass => counts.has(shipClass)).map(shipClass => ({ shipClass, count: counts.get(shipClass) ?? 0 }));
}

/** <summary>Classifies a fleet by the hull group it fields most of; ties favour mining, then combat.</summary> */
export function classifyFleet(hulls: FleetHullCount[]): FleetKind {
  const totals: Record<Exclude<FleetKind, 'empty'>, number> = { mining: 0, combat: 0, hauling: 0 };
  for (const { shipClass, count } of hulls) {
    const group = HULL_GROUP[shipClass];
    if (group) totals[group] += count;
  }
  const best = (['mining', 'combat', 'hauling'] as const).reduce((winner, kind) => (totals[kind] > totals[winner] ? kind : winner), 'mining' as const);
  return totals[best] > 0 ? best : 'empty';
}

function fleetStall(state: GameState, fleet: PlayerFleet, ships: ShipInstance[], holdUsed: number, holdCapacity: number): { stall: FleetStall | null; endsAt: number | null } {
  const miners = ships.filter(ship => ship.activity === 'mining' && ship.assignedBeltId);
  if (miners.length === 0) return { stall: null, endsAt: null };
  if (holdCapacity > 0 && holdUsed >= holdCapacity - 0.5) return { stall: 'hold-full', endsAt: null };
  const respawns = miners.map(ship => beltRespawnAtIn(state, fleet.currentSystemId, ship.assignedBeltId ?? ''));
  if (respawns.every(at => at > state.lastUpdatedAt)) return { stall: 'mined-out', endsAt: Math.min(...respawns) };
  if (!miners.some(ship => ship.assignedPilotId)) return { stall: 'no-pilot', endsAt: null };
  return { stall: null, endsAt: null };
}

function fleetOreRate(state: GameState, ships: ShipInstance[], rates: Record<string, number>, totalRate: number): number {
  const miners = ships.filter(ship => ship.activity === 'mining' && ship.assignedPilotId && ship.assignedBeltId).length;
  const allMiners = Object.values(state.systems.fleet.ships).filter(ship => ship.activity === 'mining' && ship.assignedPilotId && ship.assignedBeltId).length;
  if (miners === 0 || allMiners === 0 || Object.keys(rates).length === 0) return 0;
  return totalRate * (miners / allMiners);
}

/** <summary>One display summary per fleet, in the player's fleet order.</summary> */
export function selectFleetSummaries(state: GameState): FleetSummary[] {
  const rates = getFleetMiningResourceRates(state);
  const totalRate = Object.values(rates).reduce((sum, rate) => sum + rate, 0);
  const { fleets, ships: allShips, pilots } = state.systems.fleet;
  return Object.values(fleets).map(fleet => {
    const ships = fleetShips(state, fleet);
    const hulls = countHulls(ships);
    const transit = fleetTransit(fleet);
    const holdCapacity = getFleetStorageCapacity(fleet, allShips, pilots, state.modifiers);
    const holdUsed = getFleetStoredCargo(fleet);
    const stalled = transit || fleet.fleetOrder ? { stall: null, endsAt: null } : fleetStall(state, fleet, ships, holdUsed, holdCapacity);
    return {
      id: fleet.id,
      name: fleet.name,
      systemId: fleet.currentSystemId,
      shipCount: ships.length,
      hulls,
      kind: classifyFleet(hulls),
      state: fleetState(fleet, ships, transit),
      holdUsed,
      holdCapacity,
      holdFraction: holdCapacity > 0 ? Math.min(1, holdUsed / holdCapacity) : null,
      transit,
      combatRating: computeFleetCombatRating(state, fleet.id),
      oreRate: fleetOreRate(state, ships, rates, totalRate),
      commanderId: fleet.commanderId,
      stall: stalled.stall,
      stallEndsAt: stalled.endsAt,
    };
  });
}

/** <summary>Corp-wide fleet totals for the panel header, derived from the fleet summaries.</summary> */
export function selectFleetOverview(state: GameState, summaries: FleetSummary[] = selectFleetSummaries(state)): FleetOverview {
  const ships = Object.values(state.systems.fleet.ships);
  const rates = getFleetMiningResourceRates(state);
  const strongest = summaries.reduce<FleetSummary | null>((best, fleet) => (fleet.combatRating > (best?.combatRating ?? 0) ? fleet : best), null);
  return {
    fleetCount: summaries.length,
    maxFleets: fleetSlots(state),
    shipCount: ships.length,
    reserveShipCount: ships.filter(ship => ship.fleetId === null).length,
    workingCount: summaries.filter(fleet => fleet.state === 'mining' || fleet.state === 'hauling' || fleet.state === 'combat').length,
    transitCount: summaries.filter(fleet => fleet.state === 'transit').length,
    oreRate: Object.values(rates).reduce((sum, rate) => sum + rate, 0),
    holdUsed: summaries.reduce((sum, fleet) => sum + fleet.holdUsed, 0),
    holdCapacity: summaries.reduce((sum, fleet) => sum + fleet.holdCapacity, 0),
    combatRating: summaries.reduce((sum, fleet) => sum + fleet.combatRating, 0),
    strongestFleetId: strongest?.id ?? null,
    payrollPerDay: getTotalFleetPayroll(state),
  };
}
