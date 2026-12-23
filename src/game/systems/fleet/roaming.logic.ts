import type { GameState, PlayerFleet } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import type { NpcGroupDef } from '@/types/combat.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { jumpCounts, jumpGraph, systemById } from '@/game/galaxy/jumpGraph';
import { isCharted } from '@/game/galaxy/charted';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { choosePatrolTarget, computeFleetCombatRating, fleetReadyToFightAt, getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { computeFleetJumpRange } from '@/game/systems/fleet/fleet.logic';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { nextChartStop } from '@/game/paths/charts';
import { huntStop, isLeaderId } from '@/game/paths/leaders';
import { canWorkSite, forecastSites, isSiteWaiting, rolledThisCycle, systemWorkedOut } from '@/game/systems/fleet/sites.logic';
import { treeValue } from '@/game/tree/effects';
import { engageRatio } from '@/game/tree/mercenaryRules';

/** <summary>How many jumps from the system it was sent to a patrol looks for its next fight, before skills.</summary> */
export const PATROL_ROAM_JUMPS = 5;

/** <summary>How many jumps from the system it was sent to a surveying fleet looks for fresh signals, before skills.</summary> */
export const SURVEY_ROAM_JUMPS = 3;

/** <summary>How often fleets on patrol or survey decide where to go next, in milliseconds of game time.</summary> */
export const ROAM_INTERVAL_MS = 30_000;

const SECURITY_ORDER: Record<StarSystem['security'], number> = { highsec: 0, lowsec: 1, nullsec: 2 };

function withFleet(state: GameState, fleet: PlayerFleet): GameState {
  return {
    ...state,
    systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleet.id]: fleet } } },
  };
}

function hopsWithin(state: GameState, systems: StarSystem[], fleet: PlayerFleet, originId: string): ReadonlyMap<string, number> {
  const range = Math.max(fleet.maxJumpRangeLY, computeFleetJumpRange(state, fleet.shipIds));
  return jumpCounts(jumpGraph(systems, lyToUnits(range)), originId);
}

function headingOf(fleet: PlayerFleet): string {
  return fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId;
}

/** <summary>A system worth patrolling for one fleet: the group it would fight there and how far it is.</summary> */
export interface PatrolStop {
  system: StarSystem;
  hops: number;
  target: NpcGroupDef;
}

/**
 * <summary>The charted low or null security system that pays a fleet the most bounty for the jumps it takes to get there, among those holding a group the fleet can beat.</summary>
 * <param name="state">The game state.</param>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="fleet">The fleet.</param>
 * <param name="anchorId">The system the search is centred on.</param>
 * <param name="maxJumps">How many jumps from the anchor to look.</param>
 * <param name="nowMs">The game time.</param>
 * <param name="avoid">Systems other fleets are already patrolling.</param>
 * <returns>The best stop, or null when there is none.</returns>
 */
export function bestPatrolStop(state: GameState, systems: StarSystem[], fleet: PlayerFleet, anchorId: string, maxJumps: number, nowMs: number, avoid: ReadonlySet<string> = new Set()): PatrolStop | null {
  const rating = computeFleetCombatRating(state, fleet.id);
  if (rating <= 0) return null;
  const fromFleet = hopsWithin(state, systems, fleet, fleet.currentSystemId);
  const fromAnchor = anchorId === fleet.currentSystemId ? fromFleet : hopsWithin(state, systems, fleet, anchorId);
  let best: PatrolStop | null = null;
  let bestValue = 0;
  for (const [systemId, anchorHops] of fromAnchor) {
    if (anchorHops > maxJumps) break;
    const hops = fromFleet.get(systemId);
    if (hops === undefined || avoid.has(systemId) || !isCharted(state.galaxy, systemId)) continue;
    const system = systemById(systems, systemId);
    if (!system || system.security === 'highsec') continue;
    const target = choosePatrolTarget(rating, getAliveNpcGroupsInSystem(state, systemId, nowMs), engageRatio(state));
    if (!target) continue;
    const value = target.bounty / (1 + hops);
    if (value <= bestValue) continue;
    best = { system, hops, target };
    bestValue = value;
  }
  return best;
}

/** <summary>How many jumps from the system it was sent to a patrol looks for its next fight, with the corporation's skills.</summary> */
export function patrolReach(state: GameState): number {
  return PATROL_ROAM_JUMPS + treeValue(state, 'patrolReach');
}

function movePatrol(state: GameState, systems: StarSystem[], fleet: PlayerFleet, nowMs: number): GameState {
  const order = fleet.combatOrder;
  if (!order?.anchorSystemId || order.type !== 'patrol') return state;
  const fleets = Object.values(state.systems.fleet.fleets);
  if (nowMs < fleetReadyToFightAt(fleet, state) || fleets.some(other => other.joinFleetId === fleet.id)) return state;
  const rating = computeFleetCombatRating(state, fleet.id);
  if (rating <= 0 || choosePatrolTarget(rating, getAliveNpcGroupsInSystem(state, fleet.currentSystemId, nowMs), engageRatio(state))) return state;
  const avoid = new Set(fleets.filter(other => other.id !== fleet.id && other.combatOrder?.type === 'patrol').map(headingOf));
  const stop = bestPatrolStop(state, systems, fleet, order.anchorSystemId, patrolReach(state), nowMs, avoid);
  if (!stop || stop.hops === 0) return state;
  return issueFleetGroupOrder(state, fleet.id, stop.system.id, 'shortest', false, nowMs) ?? state;
}

/**
 * <summary>The system a surveying fleet scans next: the one with fresh signals, or a hideout that woke, that pays most for the jumps it takes, near where the fleet was sent and in space no riskier than that.</summary>
 * <param name="state">The game state.</param>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="fleet">The fleet.</param>
 * <param name="nowMs">The game time.</param>
 * <returns>The system id, or null when the fleet stays where it is.</returns>
 */
export function nextSurveyStop(state: GameState, systems: StarSystem[], fleet: PlayerFleet, nowMs: number): string | null {
  const anchor = systemById(systems, fleet.surveyAnchorId);
  if (!anchor) return null;
  const taken = new Set(Object.values(state.systems.fleet.fleets).filter(other => other.id !== fleet.id && other.isScanning).map(headingOf));
  const fromFleet = hopsWithin(state, systems, fleet, fleet.currentSystemId);
  const reach = SURVEY_ROAM_JUMPS + treeValue(state, 'surveyReach');
  let bestId: string | null = null;
  let bestValue = 0;
  for (const [systemId, anchorHops] of hopsWithin(state, systems, fleet, anchor.id)) {
    if (anchorHops > reach) break;
    const hops = fromFleet.get(systemId);
    const system = systemById(systems, systemId);
    if (!hops || !system || taken.has(systemId) || SECURITY_ORDER[system.security] > SECURITY_ORDER[anchor.security]) continue;
    if (rolledThisCycle(state, systemId, nowMs)) {
      const woken = (state.galaxy.anomalies[systemId] ?? []).some(site => site.woken && !site.depleted && !isSiteWaiting(state, site, nowMs) && canWorkSite(state, fleet, site));
      if (!woken || 2 / (1 + hops) <= bestValue) continue;
      bestId = systemId;
      bestValue = 2 / (1 + hops);
      continue;
    }
    const forecast = forecastSites(state, fleet, system.security, system.id);
    if (forecast.workable <= 0) continue;
    const value = (forecast.datacores + forecast.workable * 0.5) / (1 + hops);
    if (value <= bestValue) continue;
    bestId = systemId;
    bestValue = value;
  }
  return bestId;
}

function moveSurvey(state: GameState, systems: StarSystem[], fleet: PlayerFleet, nowMs: number): GameState {
  if (!fleet.surveyAnchorId || !systemWorkedOut(state, fleet, nowMs) || Object.values(state.systems.fleet.fleets).some(other => other.joinFleetId === fleet.id)) return state;
  const nextId = nextSurveyStop(state, systems, fleet, nowMs);
  if (!nextId) return state;
  return issueFleetGroupOrder(state, fleet.id, nextId, 'shortest', false, nowMs) ?? state;
}

function moveCharting(state: GameState, systems: StarSystem[], fleet: PlayerFleet, nowMs: number): GameState {
  const stop = nextChartStop(state, fleet, hopsWithin(state, systems, fleet, fleet.currentSystemId));
  if (stop) return issueFleetGroupOrder(state, fleet.id, stop, 'shortest', false, nowMs) ?? state;
  return withFleet(state, { ...fleet, chartingKey: undefined });
}

function moveHunt(state: GameState, fleet: PlayerFleet, nowMs: number): GameState {
  const stop = huntStop(state, fleet, nowMs);
  if (stop === 'over') return withFleet(state, { ...fleet, combatOrder: { type: 'patrol', lastCombatAt: fleet.combatOrder?.lastCombatAt ?? 0, anchorSystemId: fleet.currentSystemId } });
  return stop ? issueFleetGroupOrder(state, fleet.id, stop, 'shortest', false, nowMs) ?? state : state;
}

function followFleet(state: GameState, fleet: PlayerFleet, nowMs: number): GameState {
  const target = fleet.joinFleetId ? state.systems.fleet.fleets[fleet.joinFleetId] : undefined;
  if (!target || target.fleetOrder || target.awayUntil || target.freight || target.currentSystemId === fleet.currentSystemId) return state;
  if ((target.combatOrder && target.combatOrder.type !== 'patrol') || (state.systems.fleet.tradeRoutes ?? []).some(route => route.enabled && route.fleetId === target.id)) return state;
  return issueFleetGroupOrder(state, fleet.id, target.currentSystemId, 'shortest', false, nowMs) ?? withFleet(state, { ...fleet, joinFleetId: null });
}

/**
 * <summary>Keeps patrols and surveys going on their own. Every half minute, a patrol that has regrouped and whose system holds nothing it can beat flies to the next charted system that does, within a few jumps of where it was sent, and waits while reinforcements are on their way to it; a survey fleet that has worked out its system flies to the next one with fresh signals, never into riskier space than it was sent to, and waits for reinforcements too; a fleet on its way to reinforce another follows it, and stops waiting to join when it cannot reach it; a fleet hunting a named leader follows the leader and goes back to patrolling once the leader is beaten or gone; and a fleet charting a constellation flies to its nearest uncharted system. Fleets without an anchor system stay put.</summary>
 * <param name="state">The game state.</param>
 * <param name="previousMs">The game time before this tick.</param>
 * <param name="nowMs">The game time of this tick.</param>
 * <returns>The state with any new travel orders given.</returns>
 */
export function tickRoaming(state: GameState, previousMs: number, nowMs: number): GameState {
  if (Math.floor(previousMs / ROAM_INTERVAL_MS) === Math.floor(nowMs / ROAM_INTERVAL_MS)) return state;
  const systems = generateGalaxy(state.galaxy.seed);
  let next = state;
  for (const fleetId of Object.keys(state.systems.fleet.fleets)) {
    const fleet = next.systems.fleet.fleets[fleetId];
    if (!fleet || fleet.fleetOrder || fleet.freight) continue;
    if (fleet.awayUntil) continue;
    if (fleet.chartingKey) next = moveCharting(next, systems, fleet, nowMs);
    else if (isLeaderId(fleet.combatOrder?.targetGroupId)) next = moveHunt(next, fleet, nowMs);
    else if (fleet.joinFleetId) next = followFleet(next, fleet, nowMs);
    else if (fleet.combatOrder) next = movePatrol(next, systems, fleet, nowMs);
    else if (fleet.isScanning) next = moveSurvey(next, systems, fleet, nowMs);
  }
  return next;
}

/**
 * <summary>Moves the area a patrol or survey keeps to, when the player sends the fleet somewhere else.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet.</param>
 * <param name="systemId">The system it was sent to.</param>
 * <returns>The state with the fleet's anchor moved; unchanged for a fleet that is neither patrolling nor surveying.</returns>
 */
export function withRoamAnchor(state: GameState, fleetId: string, systemId: string): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return state;
  if (fleet.combatOrder?.type === 'patrol') return withFleet(state, { ...fleet, combatOrder: { ...fleet.combatOrder, anchorSystemId: systemId } });
  return fleet.isScanning ? withFleet(state, { ...fleet, surveyAnchorId: systemId }) : state;
}
