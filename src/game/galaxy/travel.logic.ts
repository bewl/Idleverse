/**
 * Travel / warp logic.
 *
 * Design:
 * - Distance is measured in normalised [0,1]² galaxy units.
 * - BASE_WARP_LY_PER_SECOND is the default warp speed.
 * - Skills and ship upgrades can add to 'warp-speed' modifier.
 * - While in warp, mining is suspended (gated in tickRunner).
 * - Arriving in a new system marks it visited and resets mining belt targets.
 */

import type { GameState } from '@/types/game.types';
import { treeValue } from '@/game/tree/effects';
import type { StarSystem, WarpState } from '@/types/galaxy.types';
import { systemDistance, GALAXY_WIDTH_LY } from '@/game/galaxy/galaxy.gen';

/** Base warp speed in galaxy units per second: 4 LY/s, whatever the galaxy's width. */
export const BASE_WARP_SPEED = 4 / GALAXY_WIDTH_LY;

/** Minimum warp time in seconds regardless of speed/distance (transition feel). */
export const MIN_WARP_SECONDS = 6;

/** Maximum warp time cap in seconds (QoL — no 10-minute waits). */
export const MAX_WARP_SECONDS = 120;

export function getWarpSpeedMultiplier(state: GameState): number {
  return 1 + (state.modifiers['warp-speed'] ?? 0);
}

/** <summary>Fleet freight speed in galaxy units per second, set at 0.17 LY/s so a 15 LY jump takes about 90 seconds before bonuses, whatever the galaxy's width.</summary> */
export const FLEET_WARP_SPEED = 0.17 / GALAXY_WIDTH_LY;

/** <summary>Shortest time a fleet spends on one jump, covering alignment and docking, before skills.</summary> */
export const FLEET_MIN_LEG_SECONDS = 45;

/** <summary>Shortest time a fleet spends on one jump, with the corporation's skills.</summary> */
export function fleetMinLegSeconds(state: GameState): number {
  return FLEET_MIN_LEG_SECONDS * (1 - treeValue(state, 'align'));
}

/** <summary>Longest time a fleet spends on one jump.</summary> */
export const FLEET_MAX_LEG_SECONDS = 300;

/**
 * <summary>How long a fleet order takes to fly one jump. Fleets move freight, so they travel far slower than the corporation's own ship.</summary>
 * <param name="extraWarpSpeedMultiplier">The fleet's transit warp multiplier; 1 for no bonus.</param>
 * <returns>Seconds for the jump, between fleetMinLegSeconds and FLEET_MAX_LEG_SECONDS.</returns>
 */
export function calcFleetLegDuration(
  state: GameState,
  from: StarSystem,
  to: StarSystem,
  extraWarpSpeedMultiplier = 1,
): number {
  const risky = to.security === 'highsec' ? 1 : 1 + treeValue(state, 'speedNull');
  const speed = FLEET_WARP_SPEED * getWarpSpeedMultiplier(state) * extraWarpSpeedMultiplier * risky;
  const raw = systemDistance(from, to) / speed;
  return Math.max(fleetMinLegSeconds(state), Math.min(FLEET_MAX_LEG_SECONDS, raw));
}

/** Compute warp duration for a given pair of systems. */
export function calcWarpDuration(
  state: GameState,
  from: StarSystem,
  to: StarSystem,
  extraWarpSpeedMultiplier = 1,
): number {
  const dist     = systemDistance(from, to);
  const speed    = BASE_WARP_SPEED * getWarpSpeedMultiplier(state) * extraWarpSpeedMultiplier;
  const raw      = dist / speed;
  return Math.max(MIN_WARP_SECONDS, Math.min(MAX_WARP_SECONDS, raw));
}

/** Returns warp progress [0, 1] at a given timestamp. */
export function getWarpProgress(warp: WarpState, nowMs: number): number {
  const elapsed = (nowMs - warp.startedAt) / 1000;
  return Math.min(1, elapsed / warp.durationSeconds);
}

/** True if the warp has completed. */
export function isWarpComplete(warp: WarpState, nowMs: number): boolean {
  return getWarpProgress(warp, nowMs) >= 1;
}

/** Estimated time remaining in seconds. */
export function warpEtaSeconds(warp: WarpState, nowMs: number): number {
  const elapsed = (nowMs - warp.startedAt) / 1000;
  return Math.max(0, warp.durationSeconds - elapsed);
}

export function formatEta(seconds: number): string {
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  return `${m}m ${s}s`;
}

/** Tick function: advance warp progress, return arrival system ID if complete. */
export interface TravelTickResult {
  arrivedAt: string | null;
  newWarp: WarpState | null;
}

export function tickTravel(
  warp: WarpState | null,
  nowMs: number,
): TravelTickResult {
  if (!warp) return { arrivedAt: null, newWarp: null };

  if (isWarpComplete(warp, nowMs)) {
    return { arrivedAt: warp.toSystemId, newWarp: null };
  }

  const progress = getWarpProgress(warp, nowMs);
  return { arrivedAt: null, newWarp: { ...warp, progress } };
}
