import { holds } from '@/game/licences/licences.logic';
import type { GameState } from '@/types/game.types';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { fleetOnContract } from '@/game/paths/contracts';

/** <summary>What keeps a fleet from any new job for a path, in plain words, or null when it can take one. A fleet that patrols, scans or stands still can.</summary> */
export function jobBlocker(state: GameState, fleetId: string): string | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.shipIds.length === 0) return 'No ships';
  if (fleet.awayUntil) return 'On an expedition';
  if (fleet.freight) return 'Carrying freight';
  if (fleetOnContract(state, fleetId)) return 'On a contract';
  return (state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId) ? 'Flying a trade route' : null;
}

/** <summary>What keeps a fleet from a fight for a path, in plain words, or null when it can take one.</summary> */
export function fightBlocker(state: GameState, fleetId: string): string | null {
  const blocker = jobBlocker(state, fleetId);
  if (blocker) return blocker;
  if (!holds(state, 'patrol')) return 'Needs the Patrols licence';
  return computeFleetCombatRating(state, fleetId) > 0 ? null : 'No warships';
}
