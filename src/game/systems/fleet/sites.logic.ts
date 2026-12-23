import { noteIsk } from '@/game/history/ledger';
import type { Anomaly, AnomalyType, DiscoveryEntry, GameState, PlayerFleet } from '@/types/game.types';
import type { NpcGroupDef } from '@/types/combat.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { mulberry32 } from '@/game/utils/prng';
import { logPirateStrike, pirateStrike, strHash, computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { getOperationalFleetShipIds } from './wings.logic';
import { COUNT_RANGES, generateAnomalies, signalPool } from '@/game/galaxy/anomaly.gen';
import { signalRules, type SignalRules } from '@/game/paths/signal.rules';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { addFreeClaim } from '@/game/paths/pairs';
import { hasSkillsTaken, treeValue } from '@/game/tree/effects';
import { avoidsGuards, isGuarded, siteLootRate, siteMargin } from '@/game/tree/siteRules';

/** <summary>How often a system's signals are rolled afresh, in hours.</summary> */
export const SIGNAL_CYCLE_HOURS = 6;

/** <summary>How practised every crew is at archives and ruins: more finds more research cores and more marks.</summary> */
const SITE_CREW = 3;

/** <summary>How long a fleet waits before trying a hideout again after a fight it did not win, in ms, before skills.</summary> */
export const SITE_RETRY_MS = 3_600_000;

/** <summary>True while a guarded site can't be tried yet: a fight there was lost, or its guardians have yet to wake.</summary> */
export function isSiteWaiting(state: GameState, anomaly: Anomaly, nowMs: number): boolean {
  if (!anomaly.attemptedAt) return false;
  return nowMs - anomaly.attemptedAt < SITE_RETRY_MS * (anomaly.woken ? 1 : 1 - treeValue(state, 'retry'));
}

/** <summary>The most entries kept in the discoveries log.</summary> */
export const DISCOVERY_LOG_MAX = 50;

/** <summary>Mass a wormhole loses for each ship that jumps through it.</summary> */
export const WORMHOLE_MASS_PER_SHIP = 300;

const SECURITY_RANK: Record<SystemSecurity, number> = { highsec: 1, lowsec: 2, nullsec: 3 };

const GUARDIAN_STRENGTH: Record<SystemSecurity, [number, number]> = {
  highsec: [20, 40],
  lowsec: [40, 110],
  nullsec: [110, 240],
};

const GUARDIAN_NAMES = ['Site Sentinels', 'Wreck Scavengers', 'Rogue Drone Swarm', 'Smuggler Rearguard'];

/**
 * <summary>The signal cycle a moment falls in. Each cycle rolls new signals in every system.</summary>
 * <param name="nowMs">The game time.</param>
 * <param name="hours">How long a cycle lasts there, in hours.</param>
 */
export function signalCycle(nowMs: number, hours: number = SIGNAL_CYCLE_HOURS): number {
  return Math.floor(nowMs / (hours * 3_600_000));
}

/** <summary>Whether a system's signals were already rolled in the cycle it is in now.</summary> */
export function rolledThisCycle(state: GameState, systemId: string, nowMs: number): boolean {
  const rolled = state.galaxy.signalCycles?.[systemId];
  return rolled !== undefined && rolled === signalCycle(nowMs, signalRules(state, systemId).hours);
}

/**
 * <summary>A system's signals for the current cycle. When the system was last rolled in an older cycle, its sites are rolled afresh, keeping revealed sites still waiting to be worked and open wormholes.</summary>
 * <param name="current">The system's sites so far, if any.</param>
 * <param name="rolledCycle">The cycle the system was last rolled in, if known.</param>
 * <param name="systemId">The system.</param>
 * <param name="security">The system's security.</param>
 * <param name="allSystemIds">Every system, for wormhole destinations.</param>
 * <param name="nowMs">The game time.</param>
 * <param name="rules">How a charter or kept star chart changes the roll; left out, nothing does.</param>
 * <returns>The sites, the cycle they belong to, and whether anything changed.</returns>
 */
export function refreshSignals(current: Anomaly[] | undefined, rolledCycle: number | undefined, systemId: string, security: SystemSecurity, allSystemIds: string[], nowMs: number, rules?: SignalRules): { anomalies: Anomaly[]; cycle: number; changed: boolean } {
  const cycle = signalCycle(nowMs, rules?.hours);
  if (current && rolledCycle === cycle) return { anomalies: current, cycle, changed: false };
  const kept = (current ?? []).filter(anomaly => isKeptAcrossCycles(anomaly, nowMs));
  const keptIds = new Set(kept.map(anomaly => anomaly.id));
  const fresh = generateAnomalies(systemId, security, cycle, allSystemIds, nowMs, rules).filter(anomaly => !keptIds.has(anomaly.id));
  return { anomalies: [...kept, ...fresh], cycle, changed: true };
}

function isKeptAcrossCycles(anomaly: Anomaly, nowMs: number): boolean {
  if (anomaly.depleted) return false;
  if (anomaly.type === 'wormhole') return anomaly.revealed && (anomaly.expiresAt === null || anomaly.expiresAt > nowMs) && (anomaly.massRemaining ?? 0) > 0;
  return anomaly.revealed;
}

/**
 * <summary>Whether a system's signals have all been found and worked this cycle, so a scanning fleet has nothing left to do there.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The scanning fleet.</param>
 * <param name="nowMs">The game time.</param>
 */
export function systemWorkedOut(state: GameState, fleet: PlayerFleet, nowMs: number): boolean {
  const anomalies = state.galaxy.anomalies?.[fleet.currentSystemId];
  if (!anomalies || !rolledThisCycle(state, fleet.currentSystemId, nowMs)) return false;
  return anomalies.every(anomaly => anomaly.depleted || (anomaly.revealed && (!canWorkSite(state, fleet, anomaly) || (!!anomaly.woken && isSiteWaiting(state, anomaly, nowMs)))));
}

/**
 * <summary>Whether a fleet could work a revealed site on its own: archives and ruins need their licences, hideouts, and ruins that skills put under guard, need a fleet that beats the guardians by the margin, and ore pockets need nothing. Wormholes are never worked; they are jumped by order.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The fleet.</param>
 * <param name="anomaly">The site.</param>
 */
export function canWorkSite(state: GameState, fleet: PlayerFleet, anomaly: Anomaly): boolean {
  if (anomaly.depleted || !anomaly.revealed) return false;
  if (anomaly.type === 'ore-pocket') return true;
  if (anomaly.type === 'data-site') return !!state.unlocks['loot-data-sites'];
  if (anomaly.type === 'relic-site' && !state.unlocks['loot-relic-sites']) return false;
  if (anomaly.type === 'wormhole') return false;
  if (!isGuarded(state, anomaly.type)) return true;
  if (avoidsGuards(state)) return false;
  const security = getSystemById(state.galaxy.seed, anomaly.systemId)?.security ?? 'lowsec';
  return siteGuardian(anomaly, security, state).strength * siteMargin(state) <= computeFleetCombatRating(state, fleet.id);
}

/**
 * <summary>The guardians holding a guarded site. Stronger in more dangerous space; their loot is mostly research cores.</summary>
 * <param name="anomaly">The guarded site.</param>
 * <param name="security">The site's system security.</param>
 * <param name="state">The game state, for what skills change; left out, nothing does.</param>
 */
export function siteGuardian(anomaly: Anomaly, security: SystemSecurity, state?: GameState): NpcGroupDef {
  const rng = mulberry32(strHash(`${anomaly.id}:guardian`));
  const [min, max] = GUARDIAN_STRENGTH[security];
  const scale = anomaly.guardScale ?? 1;
  const strength = Math.round((min + rng() * (max - min)) * scale);
  const rank = SECURITY_RANK[security];
  const richer = 1 + (state ? treeValue(state, 'lootCombat') : 0);
  return {
    id: `site-${anomaly.id}`,
    systemId: anomaly.systemId,
    name: GUARDIAN_NAMES[Math.floor(rng() * GUARDIAN_NAMES.length)],
    factionId: 'syndicate',
    rewardSourceId: 'exploration-combat-site',
    strength: Math.max(1, Math.round(strength * (1 - (state ? treeValue(state, 'guard') : 0)))),
    bounty: Math.round(strength * 180 * richer * (anomaly.woken ? 2 : 1)),
    lootTable: [
      { resourceId: 'datacore-starship', chance: 0.6, minQty: 1, maxQty: rank },
      { resourceId: 'datacore-electronic', chance: 0.5, minQty: 1, maxQty: rank },
      { resourceId: 'datacore-mechanical', chance: 0.5, minQty: 1, maxQty: rank },
    ].map(entry => ({ ...entry, minQty: anomaly.woken ? 2 : 1, chance: Math.min(1, entry.chance * richer), maxQty: Math.max(1, Math.round(entry.maxQty * scale * (anomaly.lootScale ?? 1))) })),
  };
}

/**
 * <summary>What a data, relic or ore site gives up when worked. More in riskier space. The same site always gives the same loot.</summary>
 * <param name="state">The game state, for skills.</param>
 * <param name="fleet">The fleet working it.</param>
 * <param name="anomaly">The site.</param>
 * <param name="security">The site's system security.</param>
 * <returns>Goods by resource id, plus any marks.</returns>
 */
export function siteLoot(state: GameState, fleet: PlayerFleet, anomaly: Anomaly, security: SystemSecurity): { goods: Record<string, number>; credits: number } {
  const loot = ordinaryLoot(state, fleet, anomaly, security);
  const scale = anomaly.lootScale ?? 1;
  const plain = scale === 1 ? loot.goods : Object.fromEntries(Object.entries(loot.goods).map(([id, amount]) => [id, Math.round(amount * scale)]));
  const { goods, credits } = skilledLoot(state, fleet, anomaly, security, { goods: plain, credits: loot.credits * scale });
  return { goods: anomaly.uniqueModule ? { ...goods, [anomaly.uniqueModule]: 1 } : goods, credits: Math.round(credits) };
}

const NEWS_SCALE: Record<SystemSecurity, number> = { highsec: 1, lowsec: 3, nullsec: 8 };

function skilledLoot(state: GameState, fleet: PlayerFleet, anomaly: Anomaly, security: SystemSecurity, loot: { goods: Record<string, number>; credits: number }): { goods: Record<string, number>; credits: number } {
  if (!hasSkillsTaken(state) || anomaly.type === 'combat-site' || anomaly.type === 'wormhole') return loot;
  const rate = siteLootRate(state, fleet, anomaly, security);
  const rng = mulberry32(strHash(`${anomaly.id}:skills`));
  let goods: Record<string, number> = {};
  let extraCore = rate > 0 && rng() < treeValue(state, 'core') ? 1 : 0;
  for (const [id, amount] of Object.entries(loot.goods)) {
    const units = amount * rate;
    goods[id] = Math.floor(units) + (rng() < units - Math.floor(units) ? 1 : 0);
    if (extraCore && id.startsWith('datacore-')) {
      goods[id] += extraCore;
      extraCore = 0;
    }
  }
  if (anomaly.type === 'ore-pocket' && treeValue(state, 'motherlode') > 0) goods = {};
  let credits = loot.credits * rate * (anomaly.type === 'relic-site' ? 1 + treeValue(state, 'relicIsk') : 1) + treeValue(state, 'news') * NEWS_SCALE[security];
  const sold = treeValue(state, 'openBook');
  if (sold > 0) {
    credits += sold * Object.entries(goods).reduce((sum, [id, units]) => sum + units * (state.systems.market.prices[id] ?? 0), 0);
    goods = {};
  }
  return { goods, credits };
}

function ordinaryLoot(state: GameState, fleet: PlayerFleet, anomaly: Anomaly, security: SystemSecurity): { goods: Record<string, number>; credits: number } {
  const rng = mulberry32(strHash(`${anomaly.id}:loot`));
  const rank = SECURITY_RANK[security];
  if (anomaly.type === 'data-site') {
    return {
      goods: {
        'datacore-electronic': rank + Math.floor(SITE_CREW / 2) + Math.floor(rng() * 2),
        'datacore-mechanical': 1 + Math.floor((rank - 1 + SITE_CREW / 2) * rng()),
      },
      credits: 0,
    };
  }
  if (anomaly.type === 'relic-site') {
    return {
      goods: {
        'datacore-starship': rank + Math.floor(SITE_CREW / 2) + Math.floor(rng() * 2),
        'datacore-mechanical': 1 + Math.floor((rank - 1 + SITE_CREW / 2) * rng()),
      },
      credits: Math.round([0, 5_000, 15_000, 40_000][rank] * (1 + SITE_CREW * 0.1)),
    };
  }
  if (anomaly.type === 'ore-pocket') {
    const belts = Object.values(ORE_BELTS).filter(belt => belt.securityTier === security);
    const belt = belts[Math.floor(rng() * belts.length)];
    const ships = getOperationalFleetShipIds(fleet).length;
    const goods: Record<string, number> = {};
    for (const output of belt?.outputs ?? []) goods[output.resourceId] = Math.round(output.baseRate * 900 * (1 + 0.1 * ships));
    return { goods, credits: 0 };
  }
  return { goods: {}, credits: 0 };
}

/**
 * <summary>Whether a fleet beats the guardians of an average hideout by the patrol margin.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The fleet.</param>
 * <param name="security">The security of the space the site is in.</param>
 * <param name="guardScale">What guardian strength is multiplied by there.</param>
 */
export function beatsTypicalGuardians(state: GameState, fleet: PlayerFleet, security: SystemSecurity, guardScale = 1): boolean {
  const [minStrength, maxStrength] = GUARDIAN_STRENGTH[security];
  if (avoidsGuards(state)) return false;
  return ((minStrength + maxStrength) / 2) * guardScale * (1 - treeValue(state, 'guard')) * siteMargin(state) <= computeFleetCombatRating(state, fleet.id);
}

/** <summary>What a fleet can expect from scanning one system for a cycle.</summary> */
export interface SiteForecast {
  /** <summary>The average number of signals.</summary> */
  sites: number;
  /** <summary>The average number of those the fleet could work.</summary> */
  workable: number;
  /** <summary>The average research cores recovered.</summary> */
  datacores: number;
}

/**
 * <summary>The average haul from scanning a system of the given security for a cycle, counting only sites this fleet could work with its current skills and combat rating.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The fleet that would scan.</param>
 * <param name="security">The system's security.</param>
 * <param name="systemId">The system, when what a charter or kept star chart changes there should count.</param>
 */
export function forecastSites(state: GameState, fleet: PlayerFleet, security: SystemSecurity, systemId?: string): SiteForecast {
  const [minCount, maxCount] = COUNT_RANGES[security];
  const rules = systemId ? signalRules(state, systemId) : undefined;
  const sites = (minCount + maxCount) / 2 + (rules?.extra ?? 0);
  const pool = signalPool(security, rules);
  const rank = SECURITY_RANK[security];
  const beatsGuardians = beatsTypicalGuardians(state, fleet, security, rules?.guardScale);
  let workable = 0;
  let datacores = 0;
  const soldOff = treeValue(state, 'openBook') > 0;
  const kept = (type: AnomalyType) => soldOff ? 0 : siteLootRate(state, fleet, { type, systemId: systemId ?? '' }, security);
  const luck = soldOff ? 0 : treeValue(state, 'core');
  for (const { type, odds } of pool) {
    const share = sites * odds;
    if (type === 'ore-pocket') workable += share;
    if (type === 'data-site' && state.unlocks['loot-data-sites']) {
      workable += share;
      datacores += share * ((rank + Math.floor(SITE_CREW / 2) + 0.5 + 1 + (rank - 1 + SITE_CREW / 2) / 2) * kept(type) + luck);
    }
    if (type === 'relic-site' && state.unlocks['loot-relic-sites'] && (!isGuarded(state, type) || beatsGuardians)) {
      workable += share;
      datacores += share * ((rank + Math.floor(SITE_CREW / 2) + 0.5 + 1 + (rank - 1 + SITE_CREW / 2) / 2) * kept(type) + luck);
    }
    if (type === 'combat-site' && beatsGuardians) {
      workable += share;
      datacores += share * ((0.6 + 0.5 + 0.5) * (1 + treeValue(state, 'lootCombat')) * (1 + rank)) / 2;
    }
  }
  return { sites, workable, datacores };
}

function addGoods(resources: Record<string, number>, goods: Record<string, number>, credits: number): Record<string, number> {
  const next = { ...resources };
  for (const [resourceId, amount] of Object.entries(goods)) {
    if (amount > 0) next[resourceId] = (next[resourceId] ?? 0) + amount;
  }
  if (credits > 0) next.credits = (next.credits ?? 0) + credits;
  return next;
}

function withSite(state: GameState, systemId: string, anomalyId: string, patch: Partial<Anomaly>): GameState {
  const list = state.galaxy.anomalies[systemId] ?? [];
  return {
    ...state,
    galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [systemId]: list.map(anomaly => anomaly.id === anomalyId ? { ...anomaly, ...patch } : anomaly) } },
  };
}

function logWork(state: GameState, entry: DiscoveryEntry): GameState {
  const discoveries = [entry, ...(state.systems.fleet.discoveries ?? [])].slice(0, DISCOVERY_LOG_MAX);
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, discoveries } } };
}

/**
 * <summary>Works one revealed site with a fleet in its system: loots an archive or ruin, mines out an ore pocket, or fights a hideout's guardians. Loot goes to the corp. A hideout is fought only when the fleet beats the guardians by the patrol margin; a fight that is not won costs hull damage and leaves the site for later.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet.</param>
 * <param name="anomalyId">The site, in the fleet's current system.</param>
 * <param name="nowMs">The game time.</param>
 * <returns>The new state, or null when the site cannot be worked now.</returns>
 */
export function workSite(state: GameState, fleetId: string, anomalyId: string, nowMs: number): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.fleetOrder) return null;
  const systemId = fleet.currentSystemId;
  const anomaly = (state.galaxy.anomalies[systemId] ?? []).find(candidate => candidate.id === anomalyId);
  if (!anomaly || !canWorkSite(state, fleet, anomaly)) return null;
  if (isSiteWaiting(state, anomaly, nowMs)) return null;
  const system = getSystemById(state.galaxy.seed, systemId);
  const security = system?.security ?? 'highsec';
  const entryBase = {
    id: `work-${anomaly.id}${anomaly.woken ? '-woken' : ''}`,
    timestamp: nowMs,
    anomalyType: anomaly.type,
    anomalyName: anomaly.name,
    systemId,
    systemName: system?.name ?? systemId,
    fleetId: fleet.id,
    fleetName: fleet.name,
  };

  if (isGuarded(state, anomaly.type)) {
    const guardian = siteGuardian(anomaly, security, state);
    const guards = getOperationalFleetShipIds(fleet).map(id => state.systems.fleet.ships[id]).filter(Boolean);
    const strike = pirateStrike(state, fleet, guardian, guards, nowMs, `site:${anomaly.id}`, 'Hideout', { margin: siteMargin(state), damage: 1 - treeValue(state, 'siteDamage') });
    if (!strike.fought) return null;
    let next: GameState = { ...strike.state, galaxy: { ...strike.state.galaxy, npcGroupStates: state.galaxy.npcGroupStates } };
    next = logPirateStrike(next, fleet, systemId, guardian, strike, {}, 'Site', nowMs);
    if (!strike.victory) return withSite(next, systemId, anomaly.id, { attemptedAt: nowMs });
    next = repairShips(next, guards.map(ship => ship.id), treeValue(state, 'combatRepair'));
    if (anomaly.type === 'combat-site') {
      const wakes = treeValue(state, 'wake') > 0 && !anomaly.woken && !anomaly.id.startsWith('chain-');
      next = withSite(next, systemId, anomaly.id, wakes ? { woken: true, attemptedAt: nowMs, lootScale: (anomaly.lootScale ?? 1) * 2 } : { depleted: true });
      return logWork(next, { ...entryBase, loot: strike.lootGained, credits: strike.bountyEarned });
    }
    return lootSite(next, fleet, anomaly, security, entryBase, strike.bountyEarned, strike.lootGained);
  }
  return lootSite(state, fleet, anomaly, security, entryBase, 0, {});
}

function repairShips(state: GameState, shipIds: readonly string[], points: number): GameState {
  if (points <= 0) return state;
  const ships = { ...state.systems.fleet.ships };
  for (const id of shipIds) if (ships[id]) ships[id] = { ...ships[id], hullDamage: Math.max(0, ships[id].hullDamage - points) };
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } };
}

function lootSite(state: GameState, fleet: PlayerFleet, anomaly: Anomaly, security: SystemSecurity, entryBase: DiscoveryEntry, bounty: number, taken: Record<string, number>): GameState {
  const { systemId } = anomaly;
  const fleetId = fleet.id;

  const loot = siteLoot(state, fleet, anomaly, security);
  let next: GameState = { ...noteIsk(state, 'exploration', loot.credits, { fleetId, systemId }), resources: addGoods(state.resources, loot.goods, loot.credits) };
  next = withSite(next, systemId, anomaly.id, { depleted: true, bonusExpiresAt: null });
  if (anomaly.type === 'ore-pocket' && treeValue(state, 'motherlode') > 0) next = addFreeClaim(next, systemId);
  const all = { ...loot.goods };
  for (const [id, units] of Object.entries(taken)) all[id] = (all[id] ?? 0) + units;
  return logWork(next, { ...entryBase, loot: all, credits: loot.credits + bounty });
}

/**
 * <summary>Has every scanning fleet work the revealed sites it can in its system. Runs once per tick after scanning.</summary>
 * <param name="state">The game state.</param>
 * <param name="nowMs">The game time.</param>
 */
export function tickSiteWork(state: GameState, nowMs: number): GameState {
  let s = state;
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    if (!fleet.isScanning || fleet.fleetOrder || fleet.combatOrder) continue;
    for (const anomaly of s.galaxy.anomalies?.[fleet.currentSystemId] ?? []) {
      if (!anomaly.revealed || anomaly.depleted || anomaly.type === 'wormhole') continue;
      const worked = workSite(s, fleet.id, anomaly.id, nowMs);
      if (worked) s = worked;
    }
  }
  return s;
}

/**
 * <summary>Takes a fleet through a revealed wormhole in its system to the system on the far side, charting it. The fleet must be free: no travel or combat order, no ship at work, not on its way to join another fleet. Each ship uses up wormhole mass.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet.</param>
 * <param name="anomalyId">The wormhole.</param>
 * <param name="nowMs">The game time.</param>
 * <returns>The new state, or null when the jump is not possible.</returns>
 */
export function jumpWormhole(state: GameState, fleetId: string, anomalyId: string, nowMs: number): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.fleetOrder || fleet.combatOrder || fleet.joinFleetId || fleet.awayUntil) return null;
  const ships = fleet.shipIds.map(id => state.systems.fleet.ships[id]).filter(Boolean);
  if (ships.length === 0 || ships.some(ship => ship.activity === 'mining')) return null;
  const fromId = fleet.currentSystemId;
  const anomaly = (state.galaxy.anomalies[fromId] ?? []).find(candidate => candidate.id === anomalyId);
  if (!anomaly || anomaly.type !== 'wormhole' || !anomaly.revealed || anomaly.depleted || !anomaly.linkedSystemId) return null;
  if (anomaly.expiresAt !== null && anomaly.expiresAt <= nowMs) return null;
  const massLeft = (anomaly.massRemaining ?? 0) - ships.length * WORMHOLE_MASS_PER_SHIP;
  if (massLeft < 0) return null;
  const toId = anomaly.linkedSystemId;
  const shipMap = { ...state.systems.fleet.ships };
  for (const ship of ships) shipMap[ship.id] = { ...ship, systemId: toId, activity: 'idle' };
  const moved: GameState = {
    ...state,
    galaxy: { ...state.galaxy, visitedSystems: { ...state.galaxy.visitedSystems, [toId]: true } },
    systems: {
      ...state.systems,
      fleet: {
        ...state.systems.fleet,
        ships: shipMap,
        fleets: {
          ...state.systems.fleet.fleets,
          [fleetId]: { ...fleet, currentSystemId: toId, recentTransitArrival: { fromSystemId: fromId, toSystemId: toId, arrivedAt: nowMs } },
        },
      },
    },
  };
  return withSite(moved, fromId, anomaly.id, { massRemaining: massLeft, depleted: massLeft < WORMHOLE_MASS_PER_SHIP });
}
