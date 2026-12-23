import type { GameState, ShipInstance } from '@/types/game.types';

const SEPARATOR = ':';

/**
 * <summary>The key a belt's pool and respawn timer are stored under. Belts of the same ore share an id across the galaxy, so the system is part of the key.</summary>
 * <param name="systemId">The system the belt is in.</param>
 * <param name="beltId">The belt's id, such as belt-ferrock.</param>
 * <returns>The storage key for that belt in that system.</returns>
 */
export function beltKey(systemId: string, beltId: string): string {
  return `${systemId}${SEPARATOR}${beltId}`;
}

/**
 * <summary>Splits a storage key back into its system and belt.</summary>
 * <param name="key">A key made by beltKey.</param>
 * <returns>The system and belt ids, or null when the key is not a per-system key.</returns>
 */
export function parseBeltKey(key: string): { systemId: string; beltId: string } | null {
  const at = key.lastIndexOf(SEPARATOR);
  if (at <= 0 || at === key.length - 1) return null;
  return { systemId: key.slice(0, at), beltId: key.slice(at + 1) };
}

/**
 * <summary>When a belt in a system respawns.</summary>
 * <param name="state">The game state.</param>
 * <param name="systemId">The system the belt is in.</param>
 * <param name="beltId">The belt's id.</param>
 * <returns>The respawn time in Unix ms, or 0 when the belt is not depleted.</returns>
 */
export function beltRespawnAtIn(state: GameState, systemId: string, beltId: string): number {
  return state.systems.mining.beltRespawnAt?.[beltKey(systemId, beltId)] ?? 0;
}

/**
 * <summary>How much ore is left in a belt in a system.</summary>
 * <param name="state">The game state.</param>
 * <param name="systemId">The system the belt is in.</param>
 * <param name="beltId">The belt's id.</param>
 * <returns>The units left, or undefined when the belt has not been mined yet and is full.</returns>
 */
export function beltPoolIn(state: GameState, systemId: string, beltId: string): number | undefined {
  return state.systems.mining.beltPool?.[beltKey(systemId, beltId)];
}

/**
 * <summary>The system a ship mines in: its fleet's location when it has a fleet, otherwise its own.</summary>
 * <param name="state">The game state.</param>
 * <param name="ship">The ship.</param>
 * <returns>The system id.</returns>
 */
export function shipMiningSystemId(state: GameState, ship: ShipInstance): string {
  const fleet = ship.fleetId ? state.systems.fleet.fleets[ship.fleetId] : null;
  return fleet?.currentSystemId ?? ship.systemId;
}

/**
 * <summary>Keeps only per-system belt entries, dropping entries keyed by belt id alone from older saves, so those belts start full again.</summary>
 * <param name="entries">A belt pool or respawn record.</param>
 * <returns>A copy holding only per-system keys.</returns>
 */
export function dropLegacyBeltKeys(entries: Record<string, number> | undefined): Record<string, number> {
  const kept: Record<string, number> = {};
  for (const [key, value] of Object.entries(entries ?? {})) {
    if (parseBeltKey(key)) kept[key] = value;
  }
  return kept;
}
