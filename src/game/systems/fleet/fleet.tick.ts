import { getPilotDeepOreBonus } from './pilot.logic';
import { FORGE_BELT_YIELD, hasStep } from '@/game/paths/charter.rules';
import { isLeaderId } from '@/game/paths/leaders';
import type { GameState, PilotInstance, FleetState } from '@/types/game.types';
import { HULL_DEFINITIONS } from './fleet.config';
import { tickPilotSkillTraining, tickMorale, getPilotMoraleMultiplier, getPilotMiningBonus } from './pilot.logic';
import { corpMiningClassBonus, fittedModuleEffect, moduleEffectScale } from './shipSkills';
import { tickCommanderSkillTraining, getCombinedCommanderBonus } from './commander.logic';
import { treeValue } from '@/game/tree/effects';
import { fleetOreBonus } from '@/game/tree/industrialistRules';
import { SCAR_DAMAGE } from '@/game/tree/mercenaryRules';
import { idleRepairRate } from '@/game/tree/siteRules';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { getBeltRichnessForSystem, getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { getCorpHqBonusFromState, getHomeStationDefinition } from '@/game/systems/factions/faction.logic';
import { getOperationalFleetShipIds, getWingByShipId } from './wings.logic';
import { beltKey } from '@/game/systems/mining/beltKeys';

// ─── Tick result ───────────────────────────────────────────────────────────

export interface FleetTickResult {
  /**
   * Ore deltas from fleet mining ships this tick.
   * Outer key = fleetId, inner key = resourceId → ore units produced.
   * Apply each fleet's deltas to its cargoHold in tickRunner.
   */
  oreDeltas: Record<string, Record<string, number>>;
  /**
   * Belt pool units consumed by fleet mining this tick.
   * beltId → total units removed from pool.
   * Applied in tickRunner step 8 with depletion/respawn handling.
   */
  beltPoolDeltas: Record<string, number>;
  /** <summary>Ore units each ship mined this tick.</summary> */
  shipOre: Record<string, number>;
  /** Updated fleet state (pilot skills, morale, statuses). */
  newFleetState: FleetState;
}

// ─── Internal helpers ──────────────────────────────────────────────────────



// ─── Main tick ─────────────────────────────────────────────────────────────

/**
 * Advance the entire fleet by deltaSeconds:
 * - Tick each pilot's morale and personal skill training.
 * - Calculate mining ore deltas from active mining ships.
 *
 * Fleet mining output is additive on top of the existing mining tick
 * and keyed to belt output per the current system's belt pool.
 */
export function tickFleet(state: GameState, deltaSeconds: number): FleetTickResult {
  const fleet = state.systems.fleet;
  const oreDeltas: Record<string, Record<string, number>> = {};
  const beltPoolDeltas: Record<string, number> = {};
  const shipOre: Record<string, number> = {};

  const corpSkillMult = 1 + (state.modifiers['mining-yield'] ?? 0);
  const deepOreBonus  = 1 + (state.modifiers['deep-ore-yield'] ?? 0);
  const beltRespawnAt = state.systems.mining.beltRespawnAt ?? {};
  const homeStation = getHomeStationDefinition(state);
  const hqBonus = getCorpHqBonusFromState(state);
  const systemFactionCache = new Map<string, import('@/types/faction.types').FactionId | null>();
  const systemBeltCache = new Map<string, Set<string>>();

  const getSystemBeltSet = (systemId: string): Set<string> => {
    let beltSet = systemBeltCache.get(systemId);
    if (!beltSet) {
      beltSet = new Set(getBeltsForSystem(systemId, state.galaxy.seed));
      systemBeltCache.set(systemId, beltSet);
    }
    return beltSet;
  };

  // Build map: pilotId → fleet for fast commander lookup.
  // Wing commanders train command skills too; a fleet commander can also be a wing commander.
  const commanderFleetMap = new Map<string, import('@/types/game.types').PlayerFleet>();
  for (const f of Object.values(fleet.fleets)) {
    if (f.commanderId) commanderFleetMap.set(f.commanderId, f);
    for (const wing of f.wings ?? []) {
      if (wing.commanderId) commanderFleetMap.set(wing.commanderId, f);
    }
  }

  const newPilots: Record<string, PilotInstance> = {};

  // ── Iterate pilots — tick morale + skill training ──────────────────────
  for (const [pilotId, pilot] of Object.entries(fleet.pilots)) {
    const skillResult = tickPilotSkillTraining(pilot, deltaSeconds);
    const newMorale   = tickMorale(pilot, deltaSeconds);

    // Tick commander skill training if this pilot commands a fleet
    const commandedFleet = commanderFleetMap.get(pilotId);
    const commandResult = commandedFleet
      ? tickCommanderSkillTraining(
          { ...pilot, skills: skillResult.newSkillState, morale: newMorale },
          commandedFleet,
          deltaSeconds,
        )
      : null;

    // Accumulate stats if the pilot is flying a mining ship this tick
    let oreMinedDelta = 0;
    const assignedShip = pilot.assignedShipId ? fleet.ships[pilot.assignedShipId] : null;
    if (assignedShip?.activity === 'mining') {
      const hull = HULL_DEFINITIONS[assignedShip.shipDefinitionId];
      if (hull) {
        const hullMining  = hull.baseMiningBonus;
        const moduleMining = fittedModuleEffect(assignedShip, 'mining-yield') * moduleEffectScale(state.modifiers, pilot);
        const pilotMining  = getPilotMiningBonus(pilot, hull.shipClass);
        const moraleMult   = getPilotMoraleMultiplier({ ...pilot, morale: newMorale });
        // Yield per second (normalized; actual rate scaled by the system/belt later in mining.tick)
        oreMinedDelta = (hullMining + moduleMining + pilotMining) * moraleMult * deltaSeconds;
      }
    }

    newPilots[pilotId] = {
      ...pilot,
      morale:     newMorale,
      skills:     skillResult.newSkillState,
      commandSkills: commandResult ? commandResult.newCommandSkills : (pilot.commandSkills ?? { levels: {}, queue: [], activeSkillId: null, activeProgress: 0 }),
      experience: pilot.experience + deltaSeconds * (assignedShip?.activity !== 'idle' ? 1 : 0),
      stats: {
        ...pilot.stats,
        oreMinedTotal: pilot.stats.oreMinedTotal + oreMinedDelta,
      },
    };
  }

  // ── Iterate ships — calculate fleet mining contribution ────────────────
  for (const ship of Object.values(fleet.ships)) {
    if (ship.activity !== 'mining') continue;
    if (ship.fleetOrder) continue;
    if (!ship.assignedPilotId) continue;

    const fleetGroupForShip = fleet.fleets[ship.fleetId ?? ''];
    const shipWing = fleetGroupForShip ? getWingByShipId(fleetGroupForShip, ship.id) : null;
    if (fleetGroupForShip && !shipWing) continue;
    if (fleetGroupForShip?.fleetOrder) continue;
    if (fleetGroupForShip && ship.systemId !== fleetGroupForShip.currentSystemId) continue;

    const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
    if (!hull) continue;

    const pilot = newPilots[ship.assignedPilotId];
    if (!pilot) continue;

    // Determine which belts to mine: use the ship's assigned belt if set,
    // otherwise contribute to nothing (belt assignment required for fleet ships).
    if (!ship.assignedBeltId) continue;

    const miningSystemId = fleetGroupForShip?.currentSystemId ?? ship.systemId;
    if (!getSystemBeltSet(miningSystemId).has(ship.assignedBeltId)) continue;

    const beltDef = ORE_BELTS[ship.assignedBeltId];
    if (!beltDef) continue;

    // Skip belt if currently in respawn state
    if ((beltRespawnAt[beltKey(miningSystemId, ship.assignedBeltId)] ?? 0) > 0) continue;

    const hullMining   = hull.baseMiningBonus;
    const moduleMining = fittedModuleEffect(ship, 'mining-yield') * moduleEffectScale(state.modifiers, pilot);
    const pilotMining  = getPilotMiningBonus(pilot, hull.shipClass);
    const classMult    = 1 + corpMiningClassBonus(state.modifiers, hull.shipClass);
    const moraleMult   = getPilotMoraleMultiplier(pilot);

    // Belt richness from the fleet's current system
    const fleetGroup = fleetGroupForShip;
    const fleetSystemId = fleetGroup?.currentSystemId;
    const richnessFactor = (fleetSystemId && state.galaxy)
      ? getBeltRichnessForSystem(state.galaxy, ship.assignedBeltId, fleetSystemId) * (hasStep(state, fleetSystemId, 'forge', 1) ? FORGE_BELT_YIELD : 1)
      : 1.0;

    let territoryMiningBonus = 0;
    if (fleetSystemId && homeStation && hqBonus?.miningYieldInFactionTerritory) {
      if (!systemFactionCache.has(fleetSystemId)) {
        systemFactionCache.set(fleetSystemId, getSystemById(state.galaxy.seed, fleetSystemId).factionId ?? null);
      }
      const systemFactionId = systemFactionCache.get(fleetSystemId);
      if (systemFactionId === hqBonus.miningYieldInFactionTerritory.factionId && homeStation.factionId === systemFactionId) {
        territoryMiningBonus = hqBonus.miningYieldInFactionTerritory.bonus;
      }
    }

    const isDeep     = beltDef.securityTier === 'lowsec' || beltDef.securityTier === 'nullsec';
    const deepFactor = isDeep ? deepOreBonus + getPilotDeepOreBonus(pilot) : 1;

    // Total yield multiplier for this ship this tick
    const yieldMultiplier = (hullMining + moduleMining + pilotMining) * moraleMult * corpSkillMult * classMult * richnessFactor * deepFactor * (1 + territoryMiningBonus) * fleetOreBonus(state, fleetGroupForShip, miningSystemId) * deltaSeconds;

    // Apply commander mining bonus if this ship's fleet has a designated commander
    const commanderMiningBonus = fleetGroupForShip
      ? getCombinedCommanderBonus(newPilots, fleetGroupForShip, shipWing, 'mining-yield')
      : 0;
    const commanderMult = 1 + commanderMiningBonus;

    // Resolve actual ore outputs from belt definition
    let tickTotal = 0;
    const fleetId = ship.fleetId ?? 'standalone';
    if (!oreDeltas[fleetId]) oreDeltas[fleetId] = {};
    for (const output of beltDef.outputs) {
      const amount = output.baseRate * yieldMultiplier * commanderMult;
      if (amount > 0) {
        oreDeltas[fleetId][output.resourceId] = (oreDeltas[fleetId][output.resourceId] ?? 0) + amount;
        tickTotal += amount;
      }
    }

    // Accumulate pool consumption for depletion handling in tickRunner
    if (tickTotal > 0) {
      shipOre[ship.id] = tickTotal;
      const poolKey = beltKey(miningSystemId, ship.assignedBeltId);
      beltPoolDeltas[poolKey] = (beltPoolDeltas[poolKey] ?? 0) + tickTotal;
    }
  }

  // ── Passive idle repair — ships on idle slowly recover hull damage ────────
  const combatActiveShipIds = new Set<string>();
  const securityShipIds = new Set<string>();
  const besiegers = new Set<string>();
  for (const f of Object.values(fleet.fleets)) {
    const hunting = isLeaderId(f.combatOrder?.targetGroupId);
    if (f.awayUntil || (f.combatOrder?.type === 'raid' && !hunting) || (f.combatOrder?.type === 'assault' && !f.combatOrder.resting && !f.fleetOrder)) {
      for (const sid of getOperationalFleetShipIds(f)) combatActiveShipIds.add(sid);
    }
    if (f.combatOrder?.resting) getOperationalFleetShipIds(f).forEach(sid => besiegers.add(sid));
    for (const wing of f.wings ?? []) {
      if (wing.type === 'combat') wing.shipIds.forEach(sid => securityShipIds.add(sid));
    }
  }

  const repairFly = treeValue(state, 'repairFly');
  const healed = treeValue(state, 'scars') > 0 ? SCAR_DAMAGE : 0;
  const repairedShips = { ...fleet.ships };
  for (const [shipId, ship] of Object.entries(repairedShips)) {
    if (ship.hullDamage <= healed) continue;
    const resting = ship.activity === 'idle' || securityShipIds.has(shipId);
    if (!resting && (ship.activity !== 'transport' || repairFly === 0)) continue;
    if (combatActiveShipIds.has(shipId)) continue;
    const repaired = Math.min(ship.hullDamage - healed, idleRepairRate(state) * (resting ? 1 : repairFly) * (besiegers.has(shipId) ? 1 + treeValue(state, 'siegeRepair') : 1) * deltaSeconds);
    repairedShips[shipId] = { ...ship, hullDamage: Math.max(0, ship.hullDamage - repaired) };
  }

  return {
    oreDeltas,
    beltPoolDeltas,
    shipOre,
    newFleetState: {
      ...fleet,
      ships: repairedShips,
      pilots: newPilots,
    },
  };
}
