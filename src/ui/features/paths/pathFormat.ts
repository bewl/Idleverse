import type { GameState } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { baseSystemId, hopsFrom, regionName, systemOf } from '@/game/paths/places';
import { formatCountdown } from '@/ui/primitives';

/** <summary>A fleet that could be picked for a job, and what keeps it from it.</summary> */
export interface FleetChoice {
  id: string;
  name: string;
  detail: string;
  blocker: string | null;
}

/** <summary>The corporation's fleets for a job, the ones that can take it first.</summary> */
export function fleetChoices(state: GameState, blocker: (fleetId: string) => string | null, detail: (fleetId: string) => string): FleetChoice[] {
  return Object.values(state.systems.fleet.fleets)
    .map(fleet => ({ id: fleet.id, name: fleet.name, detail: detail(fleet.id), blocker: blocker(fleet.id) }))
    .sort((a, b) => Number(!!a.blocker) - Number(!!b.blocker));
}

const SECURITY_TEXT: Record<SystemSecurity, string> = { highsec: 'high-sec', lowsec: 'low-sec', nullsec: 'null-sec' };

/** <summary>The name of a system.</summary> */
export function systemName(state: GameState, systemId: string): string {
  return systemOf(state.galaxy.seed, systemId)?.name ?? systemId;
}

/** <summary>Where a system is: its name, region, security and jumps from HQ.</summary> */
export function placeText(state: GameState, systemId: string): string {
  const system = systemOf(state.galaxy.seed, systemId);
  if (!system) return systemId;
  const hops = hopsFrom(state.galaxy.seed, baseSystemId(state)).get(systemId);
  const jumps = hops === undefined ? null : hops === 0 ? 'at HQ' : `${hops} ${hops === 1 ? 'jump' : 'jumps'} from HQ`;
  return [system.name, regionName(state.galaxy.seed, system.regionIndex), SECURITY_TEXT[system.security], jumps].filter(Boolean).join(' · ');
}

/** <summary>The time left until a moment.</summary> */
export function timeLeft(state: GameState, at: number): string {
  return formatCountdown(Math.max(0, (at - state.lastUpdatedAt) / 1000));
}

/** <summary>A fleet's combat rating in words.</summary> */
export function ratingText(state: GameState, fleetId: string): string {
  return `Rating ${Math.round(computeFleetCombatRating(state, fleetId))}`;
}
