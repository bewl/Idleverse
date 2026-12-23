import type { GameState, PilotInstance, ShipInstance } from '@/types/game.types';
import { HULL_DEFINITIONS, MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { BASE_SHIP_CARGO_M3 } from '@/game/balance/constants';
import { getPilotModifier } from '@/game/systems/fleet/pilot.logic';

/** <summary>The hull classes whose hold counts as an ore hold for the Exhumers skill and ore bay bonuses.</summary> */
export const ORE_HOLD_CLASSES: ReadonlySet<string> = new Set(['mining-frigate', 'exhumer']);

/** <summary>The hull classes that count as haulers for Industrial bonuses.</summary> */
export const HAULER_CLASSES: ReadonlySet<string> = new Set(['hauler']);

/** <summary>The corporation modifiers and pilots that size a ship's hold.</summary> */
export interface CargoSkills {
  modifiers: Record<string, number>;
  pilots: Record<string, PilotInstance>;
}

/** <summary>The corporation modifiers and pilots from a game state, for cargo sizing.</summary> */
export function cargoSkillsOf(state: GameState): CargoSkills {
  return { modifiers: state.modifiers, pilots: state.systems.fleet.pilots };
}

/**
 * <summary>The extra hold a ship gets: hauler cargo for haulers and ore hold for mining hulls, from the corporation and from the ship's own pilot.</summary>
 * <param name="ship">The ship.</param>
 * <param name="skills">Corporation modifiers and pilots; omit for none.</param>
 * <returns>The bonus fraction, such as 0.3 for +30%.</returns>
 */
export function shipCargoBonus(ship: ShipInstance, skills?: CargoSkills): number {
  if (!skills) return 0;
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  if (!hull) return 0;
  const pilot = ship.assignedPilotId ? skills.pilots[ship.assignedPilotId] : null;
  const modifier = HAULER_CLASSES.has(hull.shipClass) ? 'hauler-cargo-bonus' : ORE_HOLD_CLASSES.has(hull.shipClass) ? 'ore-hold-capacity' : null;
  if (!modifier) return 0;
  return (skills.modifiers[modifier] ?? 0) + getPilotModifier(pilot, modifier);
}

/**
 * <summary>A ship's hold in m³, with skill bonuses when skills are given.</summary>
 * <param name="ship">The ship.</param>
 * <param name="skills">Corporation modifiers and pilots; omit for the bare hull.</param>
 */
export function shipCargoM3(ship: ShipInstance | undefined, skills?: CargoSkills): number {
  const hull = ship ? HULL_DEFINITIONS[ship.shipDefinitionId] : null;
  if (!ship || !hull) return 0;
  return BASE_SHIP_CARGO_M3 * hull.baseCargoMultiplier * (1 + shipCargoBonus(ship, skills));
}

/**
 * <summary>How hard a ship's fitted modules work. The Module Tuning of the pilot flying it raises what they do.</summary>
 * <param name="modifiers">The corporation modifiers.</param>
 * <param name="pilot">The ship's pilot, or nothing when it has none.</param>
 * <returns>The multiplier, such as 1.15 for +15%.</returns>
 */
export function moduleEffectScale(modifiers: Record<string, number>, pilot?: PilotInstance | null): number {
  return 1 + (modifiers['cpu-capacity'] ?? 0) + getPilotModifier(pilot, 'cpu-capacity');
}

/**
 * <summary>The total of one effect across a ship's fitted modules, before Module Tuning.</summary>
 * <param name="ship">The ship.</param>
 * <param name="effectKey">The module effect key.</param>
 */
export function fittedModuleEffect(ship: ShipInstance | undefined, effectKey: string): number {
  if (!ship) return 0;
  let total = 0;
  for (const slot of ['high', 'mid', 'low'] as const) {
    for (const moduleId of ship.fittedModules?.[slot] ?? []) {
      total += MODULE_DEFINITIONS[moduleId]?.effects[effectKey] ?? 0;
    }
  }
  return total;
}

/**
 * <summary>The extra mining yield the corporation gives a ship's class.</summary>
 * <param name="modifiers">The corporation modifiers.</param>
 * <param name="shipClass">The ship's hull class.</param>
 */
export function corpMiningClassBonus(modifiers: Record<string, number>, shipClass: string): number {
  if (shipClass === 'mining-frigate') return modifiers['mining-frigate-bonus'] ?? 0;
  if (shipClass === 'exhumer') return modifiers['mining-barge-bonus'] ?? 0;
  return 0;
}
