import type { GameState } from '@/types/game.types';
import type { FleetSummary } from '@/game/selectors/fleets';
import { getFleetStoredCargo, getHaulingWings, hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';

export type FleetPrimaryActionKind = 'haul' | 'dispatch-haulers' | 'orders' | 'locate';

export interface FleetPrimaryAction {
  kind: FleetPrimaryActionKind;
  label: string;
}

export interface HoldSample {
  at: number;
  used: number;
}

export const HAUL_PROMPT_FRACTION = 0.6;

const MIN_SAMPLE_SPAN_MS = 5_000;

/** <summary>True when the whole fleet can fly its cargo home right now: it has cargo, no orders, no hauling wings, and is away from HQ.</summary> */
export function canHaulFleetToHq(state: GameState, fleetId: string): boolean {
  const homeSystemId = state.systems.factions.homeStationSystemId;
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!homeSystemId || !fleet) return false;
  if (fleet.fleetOrder || hasDispatchedHaulingWing(fleet)) return false;
  if (getHaulingWings(fleet).length > 0) return false;
  if (fleet.currentSystemId === homeSystemId) return false;
  return getFleetStoredCargo(fleet) > 0;
}

/** <summary>True when the fleet holds cargo and has a crewed hauling wing that is not already on a run to HQ.</summary> */
export function canDispatchHaulers(state: GameState, fleetId: string): boolean {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!state.systems.factions.homeStationSystemId || !fleet || fleet.fleetOrder) return false;
  return getHaulingWings(fleet).some(wing => !wing.isDispatched && wing.shipIds.length > 0) && getFleetStoredCargo(fleet) > 0;
}

/**
 * <summary>The one action a fleet most needs right now, used as the fleet's main button in the Command panel.</summary>
 * <returns>Find on map while travelling or fighting, a haul action once the hold is at least 60% full, otherwise orders.</returns>
 */
export function selectFleetPrimaryAction(state: GameState, summary: FleetSummary): FleetPrimaryAction {
  if (summary.state === 'combat' || summary.state === 'transit') return { kind: 'locate', label: 'Find on map' };
  const nearlyFull = summary.holdFraction !== null && summary.holdFraction >= HAUL_PROMPT_FRACTION;
  if (nearlyFull && canDispatchHaulers(state, summary.id)) return { kind: 'dispatch-haulers', label: 'Send haulers' };
  if (nearlyFull && canHaulFleetToHq(state, summary.id)) return { kind: 'haul', label: 'Haul to HQ now' };
  if (summary.state === 'idle') return { kind: 'orders', label: summary.shipCount > 0 ? 'Give orders' : 'Add ships' };
  return { kind: 'orders', label: 'Orders' };
}

/**
 * <summary>Estimates how long until a hold fills, from recent samples of how full it was.</summary>
 * <returns>Seconds until full, 0 when already full, or null when the hold is not filling or there is too little history.</returns>
 */
export function estimateSecondsToFull(samples: ReadonlyArray<HoldSample>, capacity: number): number | null {
  if (capacity <= 0 || samples.length === 0) return null;
  const last = samples[samples.length - 1];
  if (last.used >= capacity) return 0;
  const first = samples[0];
  const spanMs = last.at - first.at;
  if (spanMs < MIN_SAMPLE_SPAN_MS) return null;
  const perSecond = (last.used - first.used) / (spanMs / 1000);
  if (perSecond <= 0) return null;
  return (capacity - last.used) / perSecond;
}
