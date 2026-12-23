import { holds } from '@/game/licences/licences.logic';
import { noteIsk } from '@/game/history/ledger';
import type { GameState, PlayerFleet, RouteAmbush, ShipInstance } from '@/types/game.types';
import type { NpcGroupDef, CombatLogEntry } from '@/types/combat.types';
import {
  NPC_FACTION_CONFIGS_BY_SECURITY,
  NPC_GROUP_COUNT_BY_SECURITY,
  COMBAT_TICK_INTERVAL_SECONDS,
  COMBAT_LOG_MAX_ENTRIES,
  NPC_RESPAWN_HOURS,
  NPC_STRENGTH_SKEW,
  WAR_STRENGTH_SCALE,
  PATROL_ENGAGE_RATIO,
  PATROL_REGROUP_SECONDS,
  AMBUSH_CARGO_LOSS,
  AMBUSH_CHANCE_CAP,
  AMBUSH_CHANCE_PER_GROUP,
} from './combat.config';
import { mulberry32, childSeed, randInt, randFloat, randPick, strHash } from '@/game/utils/prng';
import { HULL_DEFINITIONS, MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { CLASS_COMBAT_MODIFIER, GENERAL_COMBAT_MODIFIERS, getPilotCombatBonus } from '@/game/systems/fleet/pilot.logic';
import { getCombinedCommanderBonus } from '@/game/systems/fleet/commander.logic';
import type { CombatBonusOptions } from '@/game/systems/fleet/fleet.logic';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { getCorpHqBonusFromState } from '@/game/systems/factions/faction.logic';
import { computeRoleAdjustedCombatStats } from '@/game/systems/fleet/fleet.logic';
import { moduleEffectScale } from '@/game/systems/fleet/shipSkills';
import { getOperationalFleetShipIds } from '@/game/systems/fleet/wings.logic';
import { recordResolvedRewards, resolveRewards } from '@/game/systems/rewards/rewardEngine';
import { buildCombatRewardSourceId } from '@/game/systems/rewards/rewardRegistry';
import { systemById } from '@/game/galaxy/jumpGraph';
import { treeValue } from '@/game/tree/effects';
import { STREAK_CAP, crewStrength, engageRatio, fightDamageRate, patrolBounty, regroupSeconds, scaleGoods, spoilsRates, withSkilledBounties } from '@/game/tree/mercenaryRules';
import { hasStep, isQuiet } from '@/game/paths/charter.rules';
import { LEADER_STAY_HOURS, isLeaderId, leaderById, leadersInSystem } from '@/game/paths/leaders';

export { strHash };

// ─── NPC group generation ──────────────────────────────────────────────────

/**
 * <summary>The pirate groups that live in a system, always the same for a galaxy seed. High security has none.</summary>
 * <param name="galaxySeed">The galaxy seed.</param>
 * <param name="systemId">The system.</param>
 * <param name="state">The game state, when a region charter and skills should count: Pirate war steps and a skill add groups, and a step makes groups stronger.</param>
 */
export function generateNpcGroupsForSystem(
  galaxySeed: number,
  systemId: string,
  state?: GameState,
): NpcGroupDef[] {
  const galaxy = generateGalaxy(galaxySeed);
  const system = systemById(galaxy, systemId);
  if (!system || system.security === 'highsec') return [];

  const secKey = system.security as 'lowsec' | 'nullsec';
  const configs = NPC_FACTION_CONFIGS_BY_SECURITY[secKey];
  const [minGroups, maxGroups] = NPC_GROUP_COUNT_BY_SECURITY[secKey];

  const systemSeed = childSeed(galaxySeed, strHash(systemId));
  const rng = mulberry32(systemSeed);

  const count = randInt(rng, minGroups, maxGroups) + (state && hasStep(state, system, 'war', 1) ? 1 : 0) + (state ? treeValue(state, 'moreGroups') : 0);
  const strengthScale = state && hasStep(state, system, 'war', 3) ? WAR_STRENGTH_SCALE : 1;
  const groups: NpcGroupDef[] = [];

  for (let i = 0; i < count; i++) {
    const cfg = randPick(rng, configs);
    const [minStrength, maxStrength] = cfg.strengthRange;
    const strength = Math.round((minStrength + (maxStrength - minStrength) * Math.pow(rng(), NPC_STRENGTH_SKEW)) * strengthScale);
    const name = randPick(rng, cfg.groupNames);
    const group: NpcGroupDef = {
      id: `npc-${systemId}-${i}`,
      systemId,
      name,
      factionId: cfg.factionId,
      rewardSourceId: buildCombatRewardSourceId(secKey, cfg.factionId),
      strength,
      bounty: Math.round(strength * cfg.bountyMultiplier),
      lootTable: cfg.lootTable,
    };
    groups.push(group);
  }

  return groups;
}

/**
 * <summary>Returns the hostile groups in a system that are alive, not waiting to respawn, at the bounty the corporation's skills give, with any named leader who is there now.</summary>
 * <param name="state">The game state holding respawn timers.</param>
 * <param name="systemId">The system to look in.</param>
 * <param name="nowMs">The game time to check respawns against; defaults to the wall clock.</param>
 */
export function getAliveNpcGroupsInSystem(state: GameState, systemId: string, nowMs: number = Date.now()): NpcGroupDef[] {
  const allGroups = generateNpcGroupsForSystem(state.galaxy.seed, systemId, state);
  const living = allGroups.filter(g => {
    const dead = state.galaxy.npcGroupStates[g.id];
    return !dead || dead.respawnAt <= nowMs;
  });
  const system = living.length > 0 ? systemById(generateGalaxy(state.galaxy.seed), systemId) : null;
  const alive = system ? withSkilledBounties(state, system, living, nowMs) : living;
  const leaders = leadersInSystem(state, systemId, nowMs);
  return leaders.length > 0 ? [...alive, ...leaders] : alive;
}

// ─── Fleet combat rating ───────────────────────────────────────────────────

function moduleCombatBonus(ship: ShipInstance): number {
  let total = 0;
  for (const slot of ['high', 'mid', 'low'] as const) {
    for (const moduleId of ship.fittedModules?.[slot] ?? []) {
      total += MODULE_DEFINITIONS[moduleId]?.effects['combat-rating'] ?? 0;
    }
  }
  return total;
}

/**
 * <summary>The bonuses that raise a fleet's combat stats: the corporation's own, each ship's pilot skills and fitted modules, the fleet commander's Combat Command, and tree skills about the size and damage of the fleet.</summary>
 * <param name="state">The game state holding skills, pilots and modifiers.</param>
 * <param name="fleet">The fleet to compute bonuses for.</param>
 * <returns>Options for computeRoleAdjustedCombatStats.</returns>
 */
export function fleetCombatBonuses(state: GameState, fleet: PlayerFleet): CombatBonusOptions {
  const modifiers = state.modifiers ?? {};
  const pilots = state.systems.fleet.pilots;
  const corpGeneral = GENERAL_COMBAT_MODIFIERS.reduce((sum, key) => sum + (modifiers[key] ?? 0), 0);
  return {
    shipBonus: ship => {
      const shipClass = HULL_DEFINITIONS[ship.shipDefinitionId]?.shipClass;
      const classModifier = shipClass ? CLASS_COMBAT_MODIFIER[shipClass] : undefined;
      const corp = corpGeneral + (classModifier ? modifiers[classModifier] ?? 0 : 0);
      const pilot = ship.assignedPilotId ? pilots[ship.assignedPilotId] : undefined;
      return corp + (pilot ? getPilotCombatBonus(pilot, shipClass) : 0) + moduleCombatBonus(ship) * moduleEffectScale(modifiers, pilot);
    },
    dpsBonus: getCombinedCommanderBonus(pilots, fleet, null, 'fleet-dps') + crewStrength(state, fleet),
    wear: 1 - treeValue(state, 'ratingDamaged'),
    tankBonus: getCombinedCommanderBonus(pilots, fleet, null, 'fleet-tank'),
  };
}

/**
 * Sum total effective combat power of a fleet, accounting for roles, doctrine,
 * hull condition, and pilot bonuses.
 * Ships with hull damage >= 80% are offline and excluded.
 */
export function computeFleetCombatRating(state: GameState, fleetId: string): number {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return 0;

  const operationalShipIds = getOperationalFleetShipIds(fleet);
  const fleetShips = operationalShipIds
    .map(id => state.systems.fleet.ships[id])
    .filter(Boolean)
    .filter(s => s.hullDamage < 80);

  if (fleetShips.length === 0) return 0;

  const { effectiveDPS } = computeRoleAdjustedCombatStats(fleet, fleetShips, fleetCombatBonuses(state, fleet));
  return effectiveDPS;
}

/**
 * <summary>The hostile group a patrol would engage: the strongest one the fleet's rating beats by the patrol margin, or null when every group is too strong.</summary>
 * <param name="rating">The fleet's current combat rating.</param>
 * <param name="groups">The alive hostile groups in the system.</param>
 * <param name="margin">How many times a group's strength the rating has to be; the usual margin when left out.</param>
 */
export function choosePatrolTarget(rating: number, groups: NpcGroupDef[], margin = PATROL_ENGAGE_RATIO): NpcGroupDef | null {
  let best: NpcGroupDef | null = null;
  for (const group of groups) {
    if (group.strength * margin > rating) continue;
    if (!best || group.strength > best.strength) best = group;
  }
  return best;
}

/**
 * <summary>The hostile group a fleet would engage if it patrolled a system now.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet that would patrol.</param>
 * <param name="systemId">The system to patrol.</param>
 * <param name="nowMs">The game time; defaults to the wall clock.</param>
 * <returns>The target group, or null when the system has none the fleet can take on.</returns>
 */
export function patrolTargetFor(state: GameState, fleetId: string, systemId: string, nowMs: number = Date.now()): NpcGroupDef | null {
  const rating = computeFleetCombatRating(state, fleetId);
  if (rating <= 0) return null;
  return choosePatrolTarget(rating, getAliveNpcGroupsInSystem(state, systemId, nowMs), engageRatio(state));
}

/**
 * <summary>When a fleet under a combat order may next fight: a patrol regroups after each fight, a raid only pauses for a moment.</summary>
 * <param name="fleet">The fleet.</param>
 * <param name="state">The game state, for what skills change; left out, nothing does.</param>
 * <returns>The game time in milliseconds; 0 when it has not fought yet.</returns>
 */
export function fleetReadyToFightAt(fleet: PlayerFleet, state?: GameState): number {
  const last = Math.max(fleet.combatOrder?.lastCombatAt ?? 0, fleet.lastFightAt ?? 0);
  if (last === 0) return 0;
  if (fleet.combatOrder?.type !== 'patrol') return last + COMBAT_TICK_INTERVAL_SECONDS * 1000;
  return last + (state ? regroupSeconds(state, fleet) : PATROL_REGROUP_SECONDS) * 1000;
}

// ─── Combat resolution ─────────────────────────────────────────────────────

interface CombatResult {
  victory: boolean;
  /** Average hull damage % dealt to fleet ships this engagement. */
  avgHullDamage: number;
  bountyEarned: number;
  lootGained: Record<string, number>;
  itemDrops: GameState['systems']['rewards']['inventory'];
}

/**
 * Resolve a single combat engagement between a fleet and an NPC group.
 * Uses deterministic PRNG seeded from fleet ID + current time bucket.
 */
export function resolveCombat(
  state: GameState,
  fleetId: string,
  npcGroup: NpcGroupDef,
  nowMs: number,
): CombatResult {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return { victory: false, avgHullDamage: 30, bountyEarned: 0, lootGained: {}, itemDrops: [] };

  const fleetShips = getOperationalFleetShipIds(fleet)
    .map(id => state.systems.fleet.ships[id])
    .filter(Boolean)
    .filter(s => s.hullDamage < 80);

  const fight = resolveCombatForShips(state, fleet, fleetShips, npcGroup, nowMs);
  const bountyEarned = fight.victory ? patrolBounty(state, fleet, npcGroup, computeFleetCombatRating(state, fleetId)) : 0;
  return { ...fight, bountyEarned, avgHullDamage: fight.avgHullDamage * fightDamageRate(state) };
}

function resolveCombatForShips(
  state: GameState,
  fleet: GameState['systems']['fleet']['fleets'][string],
  fleetShips: GameState['systems']['fleet']['ships'][string][],
  npcGroup: NpcGroupDef,
  nowMs: number,
  seedSalt = '',
): CombatResult {
  if (fleetShips.length === 0) return { victory: false, avgHullDamage: 30, bountyEarned: 0, lootGained: {}, itemDrops: [] };

  const combatStats = computeRoleAdjustedCombatStats(fleet, fleetShips, fleetCombatBonuses(state, fleet));
  const fleetRating = combatStats.effectiveDPS;
  const hqLootMultiplier = getCorpHqBonusFromState(state)?.combatLootQualityMultiplier ?? 1;

  // Seeded variance: different each engagement but deterministic for replay
  const seed = childSeed(strHash(fleet.id + seedSalt), Math.floor(nowMs / (COMBAT_TICK_INTERVAL_SECONDS * 1000)));
  const rng = mulberry32(seed);

  const varianceRange = combatStats.varianceMultiplier;
  const variance = randFloat(rng, -varianceRange, varianceRange);

  const powerRatio = npcGroup.strength > 0 ? fleetRating / npcGroup.strength : 10;
  const adjustedRatio = powerRatio * (1 + variance);

  const victory = adjustedRatio >= 1.0;

  // Hull damage — less on victory, more on defeat. Tank role mitigates damage.
  const tankMult  = (combatStats.tankRating > 0 ? Math.max(0.3, 1 - combatStats.tankRating * 0.005) : 1) * (1 - combatStats.supportRepairRate);
  let avgHullDamage: number;
  if (victory) {
    avgHullDamage = Math.max(1, (5 + 15 * (1 - Math.min(adjustedRatio, 2))) * tankMult);
  } else {
    avgHullDamage = Math.min(40, (20 + 30 * (1 - Math.min(adjustedRatio, 1))) * tankMult);
  }

  if (!victory) {
    return { victory, avgHullDamage, bountyEarned: 0, lootGained: {}, itemDrops: [] };
  }

  const spoils = spoilsRates(state, npcGroup);
  const resourceChanceMultiplier = combatStats.lootQualityMult * hqLootMultiplier * spoils.chance;
  const itemChanceMultiplier = 1 + Math.max(0, combatStats.lootQualityMult * hqLootMultiplier - 1) * 0.35;
  const resolvedRewards = resolveRewards({
    sourceType: 'combat',
    sourceId: npcGroup.rewardSourceId ?? buildCombatRewardSourceId('lowsec', npcGroup.factionId),
    sourceName: npcGroup.name,
    nowMs,
    resourceEntries: spoils.size > 0 ? npcGroup.lootTable : [],
    resourceChanceMultiplier,
    resourceQuantityMultiplier: 1,
    itemChanceMultiplier,
    nextRandom: rng,
  });
  const lootGained = scaleGoods(resolvedRewards.resources, spoils.size, rng);
  if (spoils.morphite > 0 && rng() < spoils.morphite) lootGained.morphite = (lootGained.morphite ?? 0) + 1;
  if (spoils.prize > 0 && rng() < spoils.prize) lootGained['ship-frigate'] = (lootGained['ship-frigate'] ?? 0) + 1;

  return {
    victory,
    avgHullDamage,
    bountyEarned: npcGroup.bounty,
    lootGained,
    itemDrops: resolvedRewards.items,
  };
}

function respawnTime(state: GameState, groupId: string, nowMs: number): number {
  const hours = isLeaderId(groupId) ? LEADER_STAY_HOURS * 2 : randFloat(mulberry32(strHash(groupId + nowMs)), NPC_RESPAWN_HOURS[0], NPC_RESPAWN_HOURS[1]) * (1 - treeValue(state, 'respawn'));
  return nowMs + hours * 3600 * 1000;
}

interface CombatTickResult {
  newState: GameState;
}

/**
 * <summary>Resolves fights for fleets with combat orders. A fleet in transit holds fire. A patrolling fleet engages only a group it is strong enough to beat by the patrol margin; a raid fights its target whatever the odds.</summary>
 * <param name="state">The game state.</param>
 * <param name="deltaSeconds">Seconds since the last tick.</param>
 * <param name="nowMs">The game time of this tick, so offline catch-up fights on game time; defaults to the wall clock.</param>
 */
export function tickCombat(state: GameState, deltaSeconds: number, nowMs: number = Date.now()): CombatTickResult {
  let s = state;

  const galaxy = generateGalaxy(s.galaxy.seed);

  for (const fleet of Object.values(s.systems.fleet.fleets)) {
    const combatOrder = fleet.combatOrder;
    if (!combatOrder) continue;
    if (fleet.fleetOrder || fleet.awayUntil || combatOrder.type === 'assault') continue;

    if (nowMs < fleetReadyToFightAt(fleet, s)) continue;

    const system = systemById(galaxy, fleet.currentSystemId);
    if (!system || system.security === 'highsec') continue;

    const aliveGroups = getAliveNpcGroupsInSystem(s, fleet.currentSystemId, nowMs);
    if (aliveGroups.length === 0) continue;

    let target: NpcGroupDef | undefined;
    if (isLeaderId(combatOrder.targetGroupId)) {
      target = aliveGroups.find(group => group.id === combatOrder.targetGroupId);
      if (target && target.strength * engageRatio(s) > computeFleetCombatRating(s, fleet.id)) continue;
    } else if (combatOrder.type === 'raid') {
      target = (combatOrder.targetGroupId ? aliveGroups.find(g => g.id === combatOrder.targetGroupId) : undefined)
        ?? aliveGroups.reduce((weakest, g) => g.strength < weakest.strength ? g : weakest, aliveGroups[0]);
    } else {
      target = choosePatrolTarget(computeFleetCombatRating(s, fleet.id), aliveGroups, engageRatio(s)) ?? undefined;
    }
    if (!target) continue;

    const result = resolveCombat(s, fleet.id, target, nowMs);

    // Apply hull damage per ship (role-specific multipliers)
    const updatedShips = { ...s.systems.fleet.ships };
    const fleetShipIds = getOperationalFleetShipIds(fleet).filter(id => updatedShips[id] && updatedShips[id].hullDamage < 80);
    for (const shipId of fleetShipIds) {
      const ship = updatedShips[shipId];
      let roleDamageMult = 1.0;
      switch (ship.role) {
        case 'tank':    roleDamageMult = 1.3 / 1.5; break; // tanks intentionally absorb more but have tankMult
        case 'dps':     roleDamageMult = 0.8; break;
        case 'scout':   roleDamageMult = 0.6; break;
        case 'support': roleDamageMult = 0.7; break;
        default:        roleDamageMult = 1.0;
      }
      const shipDamage = result.avgHullDamage * roleDamageMult;
      updatedShips[shipId] = {
        ...ship,
        hullDamage: Math.min(100, ship.hullDamage + shipDamage),
      };
    }

    // Apply loot to cargo resources
    let resources = { ...s.resources };
    let rewardsState = s.systems.rewards;
    if (result.victory) {
      for (const [resourceId, qty] of Object.entries(result.lootGained)) {
        resources = {
          ...resources,
          [resourceId]: (resources[resourceId] ?? 0) + qty,
        };
      }
      // Credit bounty as credits (use 'credits' resource)
      if (result.bountyEarned > 0) {
        resources = {
          ...resources,
          credits: (resources.credits ?? 0) + result.bountyEarned,
        };
        s = noteIsk(s, 'bounties', result.bountyEarned, { fleetId: fleet.id, systemId: fleet.currentSystemId });
      }
      rewardsState = recordResolvedRewards(
        rewardsState,
        {
          sourceType: 'combat',
          sourceId: target.rewardSourceId ?? `combat-${target.factionId}`,
          sourceName: target.name,
          nowMs,
        },
        {
          resources: result.lootGained,
          items: result.itemDrops,
        },
        result.bountyEarned,
      );
    }

    // Mark NPC group dead with respawn timer
    let newNpcGroupStates = { ...s.galaxy.npcGroupStates };
    if (result.victory) {
      newNpcGroupStates = {
        ...newNpcGroupStates,
        [target.id]: { respawnAt: respawnTime(s, target.id, nowMs) },
      };
    }

    // Build combat log entry
    const logEntry: CombatLogEntry = {
      id: `combat-${fleet.id}-${nowMs}`,
      timestamp: nowMs,
      fleetId: fleet.id,
      fleetName: fleet.name,
      systemId: fleet.currentSystemId,
      systemName: system.name,
      npcName: target.name,
      victory: result.victory,
      bountyEarned: result.bountyEarned,
      lootGained: result.lootGained,
      avgHullDamage: result.avgHullDamage,
      strength: target.strength,
    };

    const existingLog = s.systems.fleet.combatLog ?? [];
    const newLog = [logEntry, ...existingLog].slice(0, COMBAT_LOG_MAX_ENTRIES);

    // Update combat order timing; clear raid order if the target was destroyed on victory
    const chase = result.victory && combatOrder.type === 'patrol' ? treeValue(s, 'chase') : 0;
    const chased = chase > 0 && mulberry32(strHash(`${fleet.id}|${nowMs}|chase`))() < chase;
    const foughtAt = chased ? nowMs - (regroupSeconds(s, fleet) - COMBAT_TICK_INTERVAL_SECONDS) * 1000 : nowMs;
    let newCombatOrder = { ...combatOrder, lastCombatAt: foughtAt };
    if (result.victory && combatOrder.type === 'raid' && combatOrder.targetGroupId === target.id) {
      newCombatOrder = (isLeaderId(target.id) ? { type: 'patrol', lastCombatAt: nowMs, anchorSystemId: fleet.currentSystemId } : null) as typeof newCombatOrder;
    }

    // Collapse updated fleet
    const updatedFleet = {
      ...fleet,
      combatOrder: newCombatOrder,
      lastFightAt: foughtAt,
      ...(treeValue(s, 'bountyStreak') > 0 ? { winStreak: result.victory ? Math.min(STREAK_CAP, (fleet.winStreak ?? 0) + 1) : 0 } : {}),
    };

    s = {
      ...s,
      resources,
      galaxy: {
        ...s.galaxy,
        npcGroupStates: newNpcGroupStates,
      },
      systems: {
        ...s.systems,
        rewards: rewardsState,
        fleet: {
          ...s.systems.fleet,
          ships: updatedShips,
          fleets: {
            ...s.systems.fleet.fleets,
            [fleet.id]: updatedFleet,
          },
          combatLog: newLog,
        },
      },
    };
  }

  return { newState: s };
}


/**
 * <summary>The chance that pirates ambush a loaded trade fleet passing through a system: none in high security, otherwise a share for each live hostile group, up to a cap. Patrols lower it by killing groups.</summary>
 * <param name="state">The game state.</param>
 * <param name="systemId">The system crossed.</param>
 * <param name="nowMs">The game time; defaults to the wall clock.</param>
 */
export function systemAmbushChance(state: GameState, systemId: string, nowMs: number = Date.now()): number {
  const system = systemById(generateGalaxy(state.galaxy.seed), systemId);
  if (!system || system.security === 'highsec' || isQuiet(state, system, 'ambushes')) return 0;
  if (treeValue(state, 'ghost') > 0) return 0;
  return Math.min(AMBUSH_CHANCE_CAP, AMBUSH_CHANCE_PER_GROUP * getAliveNpcGroupsInSystem(state, systemId, nowMs).length) * (1 - treeValue(state, 'ambush'));
}

/** <summary>The share of its cargo a fleet loses when pirates get through, with the corporation's skills.</summary> */
export function ambushCargoLoss(state: GameState): number {
  return AMBUSH_CARGO_LOSS * (1 - treeValue(state, 'cargoLoss'));
}

/**
 * <summary>The ships in a fleet's combat wings that are fit to fight: the security wing that guards the rest of the fleet.</summary>
 */
export function securityWingShips(state: GameState, fleet: PlayerFleet): ShipInstance[] {
  const ids = new Set((fleet.wings ?? []).filter(wing => wing.type === 'combat').flatMap(wing => wing.shipIds));
  return [...ids]
    .map(id => state.systems.fleet.ships[id])
    .filter((ship): ship is ShipInstance => !!ship && ship.hullDamage < 80);
}

/**
 * <summary>The combat rating of a fleet's security wing with all its bonuses, or 0 when the fleet has none.</summary>
 */
export function fleetSecurityRating(state: GameState, fleetId: string): number {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return 0;
  const ships = securityWingShips(state, fleet);
  if (ships.length === 0) return 0;
  return computeRoleAdjustedCombatStats(fleet, ships, fleetCombatBonuses(state, fleet)).effectiveDPS;
}

/** <summary>The pirate risk along a trade path: the systems where an ambush can happen and the share of a load expected to be lost.</summary> */
export interface PathPirateRisk {
  systems: Array<{ systemId: string; chance: number }>;
  lossShare: number;
}

/**
 * <summary>Estimates the pirate risk to a loaded fleet flying a path. A group the security wing beats by the patrol margin is counted as driven off; any other ambush is counted as a loss.</summary>
 * <param name="state">The game state.</param>
 * <param name="path">The systems flown through, ends included.</param>
 * <param name="securityRating">The rating of the fleet's security wing, or 0 when unguarded.</param>
 * <param name="nowMs">The game time; defaults to the wall clock.</param>
 */
export function pathPirateRisk(state: GameState, path: string[], securityRating: number, nowMs: number = Date.now()): PathPirateRisk {
  const systems: PathPirateRisk['systems'] = [];
  let kept = 1;
  for (const systemId of new Set(path)) {
    const chance = systemAmbushChance(state, systemId, nowMs);
    if (chance <= 0) continue;
    systems.push({ systemId, chance });
    const groups = getAliveNpcGroupsInSystem(state, systemId, nowMs);
    const losing = groups.filter(group => group.strength * engageRatio(state) > securityRating).length;
    kept *= 1 - chance * (losing / Math.max(1, groups.length)) * ambushCargoLoss(state);
  }
  return { systems, lossShare: 1 - kept };
}

/** <summary>What a fight goes by instead of the usual rules.</summary> */
export interface StrikeTerms {
  /** <summary>How many times the group's strength the guards need before they fight.</summary> */
  margin?: number;
  /** <summary>What the hull damage of the fight is multiplied by.</summary> */
  damage?: number;
  /** <summary>What the bounty is multiplied by.</summary> */
  bounty?: number;
}

/** <summary>The outcome of one pirate strike on a fleet: whether its guards fought, whether they won, and the bounty and damage.</summary> */
export interface PirateStrike {
  state: GameState;
  fought: boolean;
  victory: boolean;
  bountyEarned: number;
  lootGained: Record<string, number>;
  avgHullDamage: number;
}

/**
 * <summary>The guards' answer to a pirate group: they fight only a group they beat by the patrol margin. A win pays the bounty and loot and drives the group off until it respawns; a fight costs hull damage. Guards that are outmatched hold back and take no damage.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The fleet struck.</param>
 * <param name="group">The pirate group.</param>
 * <param name="guards">The ships able to defend at that moment.</param>
 * <param name="nowMs">The game time.</param>
 * <param name="salt">Extra seed text, so strikes in different places roll differently.</param>
 * <param name="label">The words added to the group's name in the rewards record.</param>
 */
export function pirateStrike(state: GameState, fleet: PlayerFleet, group: NpcGroupDef, guards: ShipInstance[], nowMs: number, salt: string, label: string, terms: StrikeTerms = {}): PirateStrike {
  const rating = guards.length > 0 ? computeRoleAdjustedCombatStats(fleet, guards, fleetCombatBonuses(state, fleet)).effectiveDPS : 0;
  if (guards.length === 0 || group.strength * (terms.margin ?? engageRatio(state)) > rating) {
    return { state, fought: false, victory: false, bountyEarned: 0, lootGained: {}, avgHullDamage: 0 };
  }
  const fight = resolveCombatForShips(state, fleet, guards, group, nowMs, salt);
  const result = { ...fight, bountyEarned: Math.round(fight.bountyEarned * (terms.bounty ?? 1)), avgHullDamage: fight.avgHullDamage * (terms.damage ?? fightDamageRate(state)) };
  const ships = { ...state.systems.fleet.ships };
  for (const ship of guards) {
    ships[ship.id] = { ...ships[ship.id], hullDamage: Math.min(100, (ships[ship.id]?.hullDamage ?? 0) + result.avgHullDamage) };
  }
  let resources = state.resources;
  let rewardsState = state.systems.rewards;
  let npcGroupStates = state.galaxy.npcGroupStates;
  if (result.victory) {
    resources = { ...resources, credits: (resources.credits ?? 0) + result.bountyEarned };
    for (const [resourceId, qty] of Object.entries(result.lootGained)) resources[resourceId] = (resources[resourceId] ?? 0) + qty;
    rewardsState = recordResolvedRewards(
      rewardsState,
      { sourceType: 'combat', sourceId: group.rewardSourceId ?? `combat-${group.factionId}`, sourceName: `${group.name} (${label})`, nowMs },
      { resources: result.lootGained, items: result.itemDrops },
      result.bountyEarned,
    );
    npcGroupStates = { ...npcGroupStates, [group.id]: { respawnAt: respawnTime(state, group.id, nowMs) } };
  }
  return {
    state: {
      ...noteIsk(state, 'bounties', result.victory ? result.bountyEarned : 0, { fleetId: fleet.id, systemId: fleet.currentSystemId }),
      resources,
      galaxy: { ...state.galaxy, npcGroupStates },
      systems: { ...state.systems, rewards: rewardsState, fleet: { ...state.systems.fleet, ships } },
    },
    fought: true,
    victory: result.victory,
    bountyEarned: result.victory ? result.bountyEarned : 0,
    lootGained: result.victory ? result.lootGained : {},
    avgHullDamage: result.avgHullDamage,
  };
}

/**
 * <summary>Takes a share of every good in a hold, rounding each at random so small amounts lose the same share on average.</summary>
 * <returns>The hold left and what was taken.</returns>
 */
export function takeCargoShare(hold: Record<string, number>, share: number, rng: () => number): { hold: Record<string, number>; lost: Record<string, number> } {
  const next = { ...hold };
  const lost: Record<string, number> = {};
  for (const [resourceId, amount] of Object.entries(hold)) {
    if (amount <= 0) continue;
    const taken = Math.min(amount, Math.floor(amount * share + rng()));
    if (taken <= 0) continue;
    lost[resourceId] = taken;
    next[resourceId] = amount - taken;
    if (next[resourceId] <= 0) delete next[resourceId];
  }
  return { hold: next, lost };
}

/** <summary>The total units in a set of goods.</summary> */
export function cargoUnits(cargo: Record<string, number>): number {
  return Object.values(cargo).reduce((sum, amount) => sum + Math.max(0, amount), 0);
}

/**
 * <summary>Adds a pirate strike to the combat log.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The fleet struck.</param>
 * <param name="systemId">Where it happened.</param>
 * <param name="group">The pirate group.</param>
 * <param name="strike">What the guards did.</param>
 * <param name="lost">The cargo taken, if any.</param>
 * <param name="kind">"Ambush" for a fleet in flight, "Raid" for miners at a belt, "Site" for a fleet clearing a hideout.</param>
 * <param name="nowMs">The game time.</param>
 */
export function logPirateStrike(state: GameState, fleet: PlayerFleet, systemId: string, group: NpcGroupDef, strike: PirateStrike, lost: Record<string, number>, kind: 'Ambush' | 'Raid' | 'Site', nowMs: number): GameState {
  const entry: CombatLogEntry = {
    id: `${kind.toLowerCase()}-${fleet.id}-${systemId}-${nowMs}`,
    timestamp: nowMs,
    fleetId: fleet.id,
    fleetName: fleet.name,
    systemId,
    systemName: getSystemById(state.galaxy.seed, systemId)?.name ?? systemId,
    npcName: `${group.name} (${kind === 'Site' ? 'Hideout' : kind})`,
    victory: strike.victory,
    bountyEarned: strike.bountyEarned,
    lootGained: strike.lootGained,
    avgHullDamage: strike.avgHullDamage,
    ...(cargoUnits(lost) > 0 ? { cargoLost: lost } : {}),
  };
  return {
    ...state,
    systems: {
      ...state.systems,
      fleet: { ...state.systems.fleet, combatLog: [entry, ...(state.systems.fleet.combatLog ?? [])].slice(0, COMBAT_LOG_MAX_ENTRIES) },
    },
  };
}

/** <summary>What pirates did to a loaded fleet over one leg.</summary> */
export interface HoldAmbushResult {
  state: GameState;
  hold: Record<string, number>;
  lost: Record<string, number>;
  reports: RouteAmbush[];
}

/**
 * <summary>Settles pirate ambushes on a loaded leg, system by system. Where pirates strike, the guards fight if they beat the group by the patrol margin. Unguarded or outmatched, the fleet gives up a share of every good it still carries. Haulers never fight and never lose ships.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The loaded fleet.</param>
 * <param name="path">The systems flown through.</param>
 * <param name="hold">The goods carried.</param>
 * <param name="guardsOf">The ships that travelled with the load and can defend it.</param>
 * <param name="seedKey">A key unique to this trip, so each trip rolls its own ambushes.</param>
 * <param name="nowMs">The game time of arrival.</param>
 * <returns>The state after fights and bounties, the hold left, what was taken, and a report per ambush with no value set.</returns>
 */
export function resolveHoldAmbushes(
  state: GameState,
  fleetId: string,
  path: string[],
  hold: Record<string, number>,
  guardsOf: (state: GameState, fleet: PlayerFleet) => ShipInstance[],
  seedKey: string,
  nowMs: number,
): HoldAmbushResult {
  let s = state;
  let remaining = { ...hold };
  const lostTotal: Record<string, number> = {};
  const reports: RouteAmbush[] = [];
  for (const systemId of new Set(path)) {
    if (cargoUnits(remaining) <= 0) break;
    const chance = systemAmbushChance(s, systemId, nowMs);
    if (chance <= 0) continue;
    const rng = mulberry32(childSeed(strHash(seedKey), strHash(systemId)));
    if (rng() >= chance) continue;
    const alive = getAliveNpcGroupsInSystem(s, systemId, nowMs);
    const group = alive[Math.floor(rng() * alive.length)];
    const fleet = s.systems.fleet.fleets[fleetId];
    if (!group || !fleet) continue;

    const strike = pirateStrike(s, fleet, group, guardsOf(s, fleet), nowMs, systemId, 'Ambush', { bounty: 1 + treeValue(s, 'bountyAmbush') });
    const taken = strike.victory ? { hold: remaining, lost: {} } : takeCargoShare(remaining, ambushCargoLoss(s), rng);
    const unitsLost = cargoUnits(taken.lost);
    if (!strike.fought && unitsLost === 0) continue;
    remaining = taken.hold;
    for (const [resourceId, amount] of Object.entries(taken.lost)) lostTotal[resourceId] = (lostTotal[resourceId] ?? 0) + amount;
    s = logPirateStrike(strike.state, fleet, systemId, group, strike, taken.lost, 'Ambush', nowMs);
    reports.push({ systemId, groupName: group.name, victory: strike.victory, unitsLost, valueLost: 0, bountyEarned: strike.bountyEarned, at: nowMs });
  }
  return { state: s, hold: remaining, lost: lostTotal, reports };
}

/** <summary>What pirates did to a loaded trade fleet over one leg.</summary> */
export interface LadenAmbushResult {
  state: GameState;
  unitsLost: number;
  reports: RouteAmbush[];
}

/**
 * <summary>Settles pirate ambushes on a loaded trade leg, with the fleet's security wing as its guards. See resolveHoldAmbushes.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The loaded fleet.</param>
 * <param name="path">The systems flown through.</param>
 * <param name="cargo">The good carried, how many units, and what each cost.</param>
 * <param name="seedKey">A key unique to this run, so each run rolls its own ambushes.</param>
 * <param name="nowMs">The game time of arrival.</param>
 * <returns>The state after fights and bounties, the units lost (which the caller removes from cargo), and a report per ambush.</returns>
 */
export function resolveLadenAmbushes(
  state: GameState,
  fleetId: string,
  path: string[],
  cargo: { resourceId: string; units: number; unitCost: number },
  seedKey: string,
  nowMs: number,
): LadenAmbushResult {
  const result = resolveHoldAmbushes(state, fleetId, path, { [cargo.resourceId]: cargo.units }, securityWingShips, seedKey, nowMs);
  return {
    state: result.state,
    unitsLost: result.lost[cargo.resourceId] ?? 0,
    reports: result.reports.map(report => ({ ...report, valueLost: report.unitsLost * cargo.unitCost })),
  };
}

// ─── Order management ──────────────────────────────────────────────────────

/**
 * <summary>Orders a fleet to patrol a low or null security system, where it engages hostile groups it can beat, and then to move on to the next charted system nearby that holds one. Needs the Patrols licence.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet to order.</param>
 * <param name="systemId">The system to patrol; defaults to where the fleet is. A fleet flying there holds fire until it arrives.</param>
 * <returns>The new state, or null when the fleet or the licence is missing, or the system is high security.</returns>
 */
export function issuePatrolOrderInState(state: GameState, fleetId: string, systemId?: string): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.awayUntil) return null;
  if (!holds(state, 'patrol')) return null;

  const system = systemById(generateGalaxy(state.galaxy.seed), systemId ?? fleet.currentSystemId);
  if (!system || system.security === 'highsec') return null;

  return {
    ...state,
    systems: {
      ...state.systems,
      fleet: {
        ...state.systems.fleet,
        fleets: {
          ...state.systems.fleet.fleets,
          [fleetId]: {
            ...fleet,
            combatOrder: { type: 'patrol', lastCombatAt: 0, anchorSystemId: system.id },
          },
        },
      },
    },
  };
}

/**
 * <summary>Orders a fleet to fight one hostile group whatever the odds. Needs the Raids licence.</summary>
 * <returns>The new state, or null when the fleet or the licence is missing, or the group is waiting to respawn.</returns>
 */
export function issueCombatRaidOrderInState(
  state: GameState,
  fleetId: string,
  npcGroupId: string,
): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.awayUntil) return null;

  if (!holds(state, 'raid')) return null;

  // Verify target group exists and is alive
  const nowMs = Date.now();
  const dead = state.galaxy.npcGroupStates[npcGroupId];
  if (dead && dead.respawnAt > nowMs) return null; // group is dead

  return {
    ...state,
    systems: {
      ...state.systems,
      fleet: {
        ...state.systems.fleet,
        fleets: {
          ...state.systems.fleet.fleets,
          [fleetId]: {
            ...fleet,
            combatOrder: { type: 'raid', targetGroupId: npcGroupId, lastCombatAt: 0 },
          },
        },
      },
    },
  };
}

/** <summary>Sends a fleet after a named leader: it follows the leader from system to system, fights when it beats the leader by the patrol margin, and patrols from there afterwards.</summary>
 * <returns>The new state, or null when the leader is gone or the Patrols licence is missing.</returns>
 */
export function huntLeaderInState(state: GameState, fleetId: string, leaderId: string): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.awayUntil || !leaderById(state, leaderId) || !holds(state, 'patrol')) return null;
  const hunting: PlayerFleet = { ...fleet, combatOrder: { type: 'raid', targetGroupId: leaderId, lastCombatAt: 0 }, isScanning: false, surveyAnchorId: undefined, chartingKey: undefined };
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: hunting } } } };
}

/**
 * Cancels the active combat order on a fleet.
 */
export function cancelCombatOrderInState(state: GameState, fleetId: string): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return null;

  return {
    ...state,
    systems: {
      ...state.systems,
      fleet: {
        ...state.systems.fleet,
        fleets: {
          ...state.systems.fleet.fleets,
          [fleetId]: { ...fleet, combatOrder: null },
        },
      },
    },
  };
}
