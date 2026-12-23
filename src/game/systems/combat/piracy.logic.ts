import type { GameState, PlayerFleet, RouteAmbush, ShipInstance } from '@/types/game.types';
import { MINING_RAID_INTERVAL_SECONDS } from '@/game/systems/combat/combat.config';
import {
  ambushCargoLoss,
  cargoUnits,
  fleetCombatBonuses,
  getAliveNpcGroupsInSystem,
  logPirateStrike,
  pirateStrike,
  resolveHoldAmbushes,
  securityWingShips,
  strHash,
  systemAmbushChance,
  takeCargoShare,
} from '@/game/systems/combat/combat.logic';
import { computeRoleAdjustedCombatStats } from '@/game/systems/fleet/fleet.logic';
import { getEscortWing, getHaulingWings, getOperationalFleetShipIds, getWingDispatchShipIds } from '@/game/systems/fleet/wings.logic';
import { getEffectiveSellPriceAtSystem } from '@/game/systems/market/market.logic';
import { childSeed, mulberry32 } from '@/game/utils/prng';
import { treeValue } from '@/game/tree/effects';
import { engageRatio } from '@/game/tree/mercenaryRules';

const GUARD_DAMAGE_LIMIT = 80;

/** <summary>The ships of a fleet that are mining in the system the fleet is in right now.</summary> */
export function miningShipsAtWork(state: GameState, fleet: PlayerFleet): ShipInstance[] {
  return getOperationalFleetShipIds(fleet)
    .map(shipId => state.systems.fleet.ships[shipId])
    .filter((ship): ship is ShipInstance => !!ship && ship.activity === 'mining' && ship.systemId === fleet.currentSystemId && !ship.fleetOrder);
}

/** <summary>The security wing ships standing guard at the fleet's belt: in its system, not flying, and not badly damaged.</summary> */
export function beltGuardShips(state: GameState, fleet: PlayerFleet): ShipInstance[] {
  return securityWingShips(state, fleet).filter(ship => ship.systemId === fleet.currentSystemId && !ship.fleetOrder);
}

/** <summary>The rating of the guards standing at a fleet's belt, or 0 when there are none.</summary> */
export function beltGuardRating(state: GameState, fleet: PlayerFleet): number {
  const guards = beltGuardShips(state, fleet);
  return guards.length > 0 ? computeRoleAdjustedCombatStats(fleet, guards, fleetCombatBonuses(state, fleet)).effectiveDPS : 0;
}

function escortGuardsFor(wingId: string): (state: GameState, fleet: PlayerFleet) => ShipInstance[] {
  return (state, fleet) => {
    const wing = fleet.wings.find(candidate => candidate.id === wingId);
    const escort = wing ? getEscortWing(fleet, wing) : null;
    if (!escort) return [];
    return escort.shipIds
      .map(shipId => state.systems.fleet.ships[shipId])
      .filter((ship): ship is ShipInstance => !!ship && ship.hullDamage < GUARD_DAMAGE_LIMIT);
  };
}

/**
 * <summary>What a set of goods would sell for at HQ, or where the corporation is when it has no HQ.</summary>
 * <param name="state">The game state.</param>
 * <param name="cargo">The goods and their amounts.</param>
 */
export function cargoValue(state: GameState, cargo: Record<string, number>): number {
  const systemId = state.systems.factions.homeStationSystemId ?? state.galaxy.currentSystemId;
  return Object.entries(cargo).reduce((sum, [resourceId, amount]) => sum + Math.max(0, amount) * getEffectiveSellPriceAtSystem(state, resourceId, systemId), 0);
}

function withFleet(state: GameState, fleetId: string, change: (fleet: PlayerFleet) => PlayerFleet): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return state;
  return {
    ...state,
    systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: change(fleet) } } },
  };
}

/** <summary>Notes a fleet's latest pirate encounter and adds the value of the goods it lost to its running total.</summary> */
export function recordRaid(state: GameState, fleetId: string, reports: RouteAmbush[], lost: Record<string, number>): GameState {
  if (reports.length === 0) return state;
  const value = cargoValue(state, lost);
  const units = cargoUnits(lost);
  const last = reports[reports.length - 1];
  const lastValue = units > 0 ? value * last.unitsLost / units : 0;
  return withFleet(state, fleetId, fleet => ({
    ...fleet,
    lastRaid: { ...last, valueLost: lastValue },
    pirateLossValue: (fleet.pirateLossValue ?? 0) + value,
  }));
}

/**
 * <summary>Rolls pirate raids on fleets mining outside Lit space, once per raid interval of game time. The fleet's security wing ships at the belt fight a group they beat by the patrol margin; otherwise pirates take a quarter of the ore held at the belt, and nobody takes damage. A fleet's first interval at work is never raided.</summary>
 * <param name="state">The game state.</param>
 * <param name="nowMs">The game time of this tick.</param>
 */
export function tickMiningRaids(state: GameState, nowMs: number): GameState {
  let s = state;
  const bucket = Math.floor(nowMs / (MINING_RAID_INTERVAL_SECONDS * 1000));
  for (const fleetId of Object.keys(s.systems.fleet.fleets)) {
    const fleet = s.systems.fleet.fleets[fleetId];
    if (!fleet || fleet.fleetOrder || fleet.lastRaidBucket === bucket) continue;
    if (miningShipsAtWork(s, fleet).length === 0) continue;
    const previous = fleet.lastRaidBucket;
    s = withFleet(s, fleetId, current => ({ ...current, lastRaidBucket: bucket }));
    if (previous === undefined) continue;

    const systemId = fleet.currentSystemId;
    const chance = systemAmbushChance(s, systemId, nowMs);
    if (chance <= 0) continue;
    const rng = mulberry32(childSeed(strHash(`${fleetId}|${systemId}|raid`), bucket));
    if (rng() >= chance) continue;
    const alive = getAliveNpcGroupsInSystem(s, systemId, nowMs);
    const group = alive[Math.floor(rng() * alive.length)];
    const current = s.systems.fleet.fleets[fleetId];
    if (!group || !current) continue;

    const strike = pirateStrike(s, current, group, beltGuardShips(s, current), nowMs, `${systemId}|raid`, 'Raid', { bounty: 1 + treeValue(s, 'bountyAmbush') });
    const lost: Record<string, number> = {};
    let cargoHold = current.cargoHold;
    let wings = current.wings;
    if (!strike.victory) {
      const fromFleet = takeCargoShare(current.cargoHold ?? {}, ambushCargoLoss(s), rng);
      cargoHold = fromFleet.hold;
      for (const [resourceId, amount] of Object.entries(fromFleet.lost)) lost[resourceId] = (lost[resourceId] ?? 0) + amount;
      wings = current.wings.map(wing => {
        if (wing.isDispatched || cargoUnits(wing.cargoHold ?? {}) <= 0) return wing;
        const fromWing = takeCargoShare(wing.cargoHold, ambushCargoLoss(s), rng);
        for (const [resourceId, amount] of Object.entries(fromWing.lost)) lost[resourceId] = (lost[resourceId] ?? 0) + amount;
        return { ...wing, cargoHold: fromWing.hold };
      });
    }
    const unitsLost = cargoUnits(lost);
    if (!strike.fought && unitsLost === 0) continue;

    s = withFleet(strike.state, fleetId, latest => ({ ...latest, cargoHold, wings }));
    s = logPirateStrike(s, current, systemId, group, strike, lost, 'Raid', nowMs);
    s = recordRaid(s, fleetId, [{ systemId, groupName: group.name, victory: strike.victory, unitsLost, valueLost: 0, bountyEarned: strike.bountyEarned, at: nowMs }], lost);
  }
  return s;
}

/**
 * <summary>Settles pirate ambushes on ore hauled home once it reaches HQ: hauling wings with their escort wing as guards, and fleets that haul their own ore with their security wing as guards.</summary>
 * <param name="state">The game state.</param>
 * <param name="nowMs">The game time of this tick.</param>
 */
export function settleHaulAmbushes(state: GameState, nowMs: number): GameState {
  const homeSystemId = state.systems.factions.homeStationSystemId;
  if (!homeSystemId) return state;
  let s = state;
  const seedMinute = Math.floor(nowMs / 60_000);
  for (const fleetId of Object.keys(s.systems.fleet.fleets)) {
    const fleet = s.systems.fleet.fleets[fleetId];
    if (!fleet) continue;
    for (const wing of getHaulingWings(fleet)) {
      if (!wing.isDispatched || !wing.ladenPath?.length) continue;
      const ships = s.systems.fleet.ships;
      const shipIds = getWingDispatchShipIds(fleet, wing);
      if (shipIds.length === 0 || !shipIds.every(shipId => ships[shipId] && !ships[shipId].fleetOrder && ships[shipId].systemId === homeSystemId)) continue;
      const result = resolveHoldAmbushes(s, fleetId, wing.ladenPath, wing.cargoHold ?? {}, escortGuardsFor(wing.id), `${wing.id}|${seedMinute}`, nowMs);
      s = withFleet(result.state, fleetId, latest => ({
        ...latest,
        wings: latest.wings.map(candidate => candidate.id === wing.id ? { ...candidate, cargoHold: result.hold, ladenPath: null } : candidate),
      }));
      s = recordRaid(s, fleetId, result.reports, result.lost);
    }

    const latest = s.systems.fleet.fleets[fleetId];
    if (!latest || getHaulingWings(latest).length > 0 || !latest.ladenPath?.length) continue;
    if (latest.fleetOrder || latest.currentSystemId !== homeSystemId) continue;
    const result = resolveHoldAmbushes(s, fleetId, latest.ladenPath, latest.cargoHold ?? {}, securityWingShips, `${fleetId}|${seedMinute}`, nowMs);
    s = withFleet(result.state, fleetId, current => ({ ...current, cargoHold: result.hold, ladenPath: null }));
    s = recordRaid(s, fleetId, result.reports, result.lost);
  }
  return s;
}

/** <summary>The pirate risk to a fleet's ore while it mines where it is.</summary> */
export interface MiningPirateRisk {
  systemId: string;
  /** <summary>The chance of a raid in each raid interval.</summary> */
  chance: number;
  /** <summary>The live groups there.</summary> */
  groups: number;
  /** <summary>The groups the guards could not drive off.</summary> */
  losingGroups: number;
  /** <summary>The share of the ore held at the belt expected to be lost in each raid interval.</summary> */
  lossShare: number;
  /** <summary>The bounty the guards are expected to earn from raiders they drive off in each raid interval.</summary> */
  bountyPerInterval: number;
}

/**
 * <summary>Estimates the pirate risk to a mining fleet's ore at its belt. A group the guards beat by the patrol margin is counted as driven off.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The mining fleet.</param>
 * <param name="extraRating">Combat rating added to the guards already there, to price an escort that would join.</param>
 * <param name="nowMs">The game time; defaults to the wall clock.</param>
 * <returns>The risk, or null when the fleet is not mining.</returns>
 */
export function miningPirateRisk(state: GameState, fleetId: string, extraRating = 0, nowMs: number = Date.now()): MiningPirateRisk | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.fleetOrder || miningShipsAtWork(state, fleet).length === 0) return null;
  const systemId = fleet.currentSystemId;
  const chance = systemAmbushChance(state, systemId, nowMs);
  const alive = getAliveNpcGroupsInSystem(state, systemId, nowMs);
  const rating = beltGuardRating(state, fleet) + extraRating;
  const losingGroups = alive.filter(group => group.strength * engageRatio(state) > rating).length;
  const lossShare = chance <= 0 || alive.length === 0 ? 0 : chance * (losingGroups / alive.length) * ambushCargoLoss(state);
  const beaten = alive.filter(group => group.strength * engageRatio(state) <= rating);
  const bountyPerInterval = chance <= 0 || alive.length === 0 ? 0 : chance * (1 + treeValue(state, 'bountyAmbush')) * beaten.reduce((sum, group) => sum + group.bounty, 0) / alive.length;
  return { systemId, chance, groups: alive.length, losingGroups, lossShare, bountyPerInterval };
}
