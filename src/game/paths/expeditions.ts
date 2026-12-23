import { noteIsk, payIsk } from '@/game/history/ledger';
import type { GameState, PlayerFleet } from '@/types/game.types';
import type { Expedition, PathNews } from '@/types/paths.types';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { getFleetScanStrength } from '@/game/systems/fleet/exploration.logic';
import { previewFleetRoute } from '@/game/systems/fleet/fleet.orders';
import { getOperationalFleetShipIds, hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { randFloat, rngFor } from '@/game/utils/prng';
import { earnInfluence, hasStep } from '@/game/paths/charter.rules';
import { fleetOnContract } from '@/game/paths/contracts';
import { countPath, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { WORMHOLE_XP, earnXp } from '@/game/tree/build';
import { treeValue } from '@/game/tree/effects';
import type { TreeKey } from '@/game/tree/keys';
import { SMALL_FLEET } from '@/game/tree/route';

/** <summary>How far an expedition can go, in wormholes, before skills.</summary> */
export const MAX_DEPTH = 5;

/** <summary>From this many wormholes in, the space is Dark space, which the last Explorer rank asks for.</summary> */
export const NULL_DEPTH = 3;

/** <summary>The most supplies a fleet can take, before skills.</summary> */
export const MAX_SUPPLIES = 2;

/** <summary>What each level of supplies costs for every wormhole of depth.</summary> */
export const SUPPLY_COST = 40_000;

/** <summary>The share of hull damage each level of supplies prevents.</summary> */
export const SUPPLY_DAMAGE_CUT = 0.25;

/** <summary>The share each level of supplies adds to what is found.</summary> */
export const SUPPLY_LOOT = 0.15;

/** <summary>Average hull damage, in percent, at which an expedition turns back by itself, before skills.</summary> */
export const TURN_BACK_AT = 70;

/** <summary>Influence an expedition from Dark space earns in the region it left from.</summary> */
export const EXPEDITION_INFLUENCE = 5;

const HOUR_MS = 3_600_000;
const MAX_THREAT_ROLL = 1.2;
const STAGE_THREAT = [80, 130, 220, 320, 450, 600, 780];
const STAGE_ISK = [900_000, 1_200_000, 2_400_000, 3_600_000, 5_000_000, 6_500_000, 8_200_000];
const STAGE_CORES = [6, 8, 10, 12, 15, 18, 22];
const STAGE_MORPHITE = [0, 0, 8, 12, 18, 25, 33];
const MOST_DAMAGE = 95;
const HURT_AT = 40;

/** <summary>How far an expedition can go, with the corporation's skills.</summary> */
export function maxDepth(state: GameState): number {
  return Math.min(STAGE_THREAT.length, MAX_DEPTH + treeValue(state, 'tripDepth'));
}

/** <summary>The most supplies a fleet can take, with the corporation's skills.</summary> */
export function maxSupplies(state: GameState): number {
  return treeValue(state, 'noCall') > 0 ? 0 : MAX_SUPPLIES + treeValue(state, 'supplyMax');
}

/** <summary>What one level of supplies costs for every wormhole, with the corporation's skills.</summary> */
export function supplyPrice(state: GameState): number {
  return Math.round(SUPPLY_COST * (1 - treeValue(state, 'supplyCost')));
}

/** <summary>Average hull damage at which expeditions turn back by themselves, or null when they never do.</summary> */
export function turnBackAt(state: GameState): number | null {
  return treeValue(state, 'noTurnBack') > 0 ? null : TURN_BACK_AT + treeValue(state, 'turnBack');
}

/** <summary>True when the corporation can call an expedition back.</summary> */
export function canCallBack(state: GameState): boolean {
  return treeValue(state, 'noCall') === 0;
}

/** <summary>Wormholes an expedition passes over at the start, with the corporation's skills.</summary> */
export function skippedWormholes(state: GameState): number {
  return treeValue(state, 'tripSkip');
}

/** <summary>The strength a fleet needs to search every wormhole down to a depth in full, whatever the luck.</summary> */
export function strengthFor(depth: number): number {
  return STAGE_THREAT[depth - 1] * MAX_THREAT_ROLL;
}

/** <summary>Hours an expedition takes out and back, without the flight to its wormhole and before skills.</summary> */
export function expeditionHours(depth: number): number {
  return 12 + 12 * depth;
}

/** <summary>Hours an expedition takes to its last wormhole and back from it, with the corporation's skills.</summary> */
export function expeditionLegs(state: GameState, depth: number): { out: number; back: number } {
  const half = (expeditionHours(depth - skippedWormholes(state)) / 2) * (1 - treeValue(state, 'tripTime'));
  return { out: half, back: half * (1 - treeValue(state, 'tripBack')) };
}

/** <summary>What an expedition is likely to bring and cost.</summary> */
export interface ExpeditionForecast {
  hours: number;
  cost: number;
  isk: number;
  datacores: number;
  morphite: number;
  /** <summary>Average hull damage by the end, in percent.</summary> */
  damage: number;
  /** <summary>How many wormholes in the fleet gets before damage turns it back.</summary> */
  reaches: number;
}

/** <summary>How well a fleet handles unknown space: its combat rating plus its scan strength, and what skills add.</summary> */
export function expeditionStrength(state: GameState, fleet: PlayerFleet): number {
  return (computeFleetCombatRating(state, fleet.id) + getFleetScanStrength(state, fleet)) * (1 + treeValue(state, 'tripStrength'));
}

interface TripPlan {
  depth: number;
  supplies: number;
  skipped: number;
  ships: number;
  strength: number;
}

interface TripStep {
  isk: number;
  datacores: number;
  morphite: number;
  /** <summary>Average hull damage after the wormhole, in percent.</summary> */
  after: number;
}

function planOf(state: GameState, fleet: PlayerFleet, depth: number, supplies: number, skipped: number): TripPlan {
  return { depth, supplies, skipped, ships: getOperationalFleetShipIds(fleet).length, strength: expeditionStrength(state, fleet) };
}

function stepOf(state: GameState, plan: TripPlan, index: number, before: number, roll: number, luck: number): TripStep {
  const value = (key: TreeKey) => treeValue(state, key);
  const threat = STAGE_THREAT[index] * roll;
  const spared = value('tripDamage') + (index === 0 ? value('tripDamageFirst') : 0) + (index >= NULL_DEPTH - 1 ? value('tripDamageDeep') : 0) + (before >= HURT_AT ? value('tripDamageHurt') : 0);
  const supplied = Math.min(0.9, SUPPLY_DAMAGE_CUT * plan.supplies * (1 + value('supplyCut')));
  const damage = Math.min(45, Math.max(3, (20 * threat) / Math.max(1, plan.strength))) * (1 - supplied) * Math.max(0.1, 1 - spared);
  const cap = value('damageCap') > 0 ? Math.max(before, value('damageCap') * 100) : MOST_DAMAGE;
  const more = value('tripLoot') + (index >= NULL_DEPTH - 1 ? value('tripLootDeep') : 0) + (index === plan.depth - 1 ? value('tripLootLast') : 0)
    + (plan.ships <= SMALL_FLEET ? value('tripSmall') : 0) + value('tripStreak') * (index - plan.skipped);
  const searched = plan.strength >= threat ? 1 : Math.min(1, 0.5 * (1 + value('tripSearch')));
  const share = searched * (1 + SUPPLY_LOOT * (1 + value('supplyLoot')) * plan.supplies) * Math.max(0, 1 + more) * luck;
  return {
    isk: Math.round(STAGE_ISK[index] * share * (1 + value('tripIsk'))),
    datacores: Math.round(STAGE_CORES[index] * share * (1 + value('tripCores'))),
    morphite: Math.round(STAGE_MORPHITE[index] * share * (1 + value('tripMorphite'))),
    after: Math.max(0, Math.min(cap, before + damage) - value('tripRepair')),
  };
}

function hullDamageOf(state: GameState, fleet: PlayerFleet): number {
  const ids = getOperationalFleetShipIds(fleet);
  return ids.length === 0 ? 0 : ids.reduce((sum, id) => sum + (state.systems.fleet.ships[id]?.hullDamage ?? 0), 0) / ids.length;
}

/** <summary>What an expedition by a fleet is likely to bring, at average luck.</summary> */
export function forecastExpedition(state: GameState, fleet: PlayerFleet, depth: number, supplies: number): ExpeditionForecast {
  const skipped = skippedWormholes(state);
  const plan = planOf(state, fleet, depth, supplies, skipped);
  const legs = expeditionLegs(state, depth);
  const limit = turnBackAt(state);
  const forecast: ExpeditionForecast = { hours: legs.out + legs.back, cost: supplyPrice(state) * supplies * (depth - skipped), isk: 0, datacores: 0, morphite: 0, damage: hullDamageOf(state, fleet), reaches: skipped };
  for (let index = skipped; index < depth && forecast.damage < (limit ?? MOST_DAMAGE); index++) {
    const step = stepOf(state, plan, index, forecast.damage, 1, 1);
    forecast.reaches++;
    forecast.damage = step.after;
    forecast.isk += step.isk;
    forecast.datacores += step.datacores;
    forecast.morphite += step.morphite;
    if (limit === null && step.after >= MOST_DAMAGE) return { ...forecast, isk: 0, datacores: 0, morphite: 0 };
  }
  return forecast;
}

/** <summary>True when an expedition can leave from a system: it has an open, scanned wormhole, or the region's charter lets one start anywhere.</summary> */
export function hasExpeditionDoor(state: GameState, systemId: string): boolean {
  return hasStep(state, systemId, 'survey', 4)
    || (state.galaxy.anomalies[systemId] ?? []).some(site => site.type === 'wormhole' && site.revealed && !site.depleted && (site.expiresAt === null || site.expiresAt > state.lastUpdatedAt));
}

/** <summary>The systems an expedition can leave from now, with a scanned wormhole.</summary> */
export function expeditionDoors(state: GameState): string[] {
  return Object.keys(state.galaxy.anomalies).filter(systemId => hasExpeditionDoor(state, systemId));
}

/** <summary>The expeditions under way.</summary> */
export function openExpeditions(state: GameState): readonly Expedition[] {
  return pathsOf(state).expeditions ?? [];
}

/** <summary>What keeps a fleet from leaving on an expedition, in plain words, or null when it can.</summary> */
export function expeditionBlocker(state: GameState, fleetId: string): string | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!rankOpens(state, 'expeditions')) return 'Needs Explorer rank 4';
  if (!fleet || getOperationalFleetShipIds(fleet).length === 0) return 'No ships';
  if (fleet.awayUntil) return 'On an expedition';
  if (fleet.fleetOrder) return 'Flying';
  if (fleet.freight) return 'Carrying freight';
  if (hasDispatchedHaulingWing(fleet)) return 'Hauling wing is away';
  if (fleetOnContract(state, fleetId)) return 'On a contract';
  if ((state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId)) return 'Flying a trade route';
  return hullDamageOf(state, fleet) >= (turnBackAt(state) ?? TURN_BACK_AT) ? 'Too damaged' : null;
}

/** <summary>Hours a fleet flies to reach the wormhole of a system, or null when there is no way.</summary> */
export function hoursToDoor(state: GameState, fleetId: string, doorId: string): number | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return null;
  if (fleet.currentSystemId === doorId) return 0;
  const preview = previewFleetRoute(state, fleetId, doorId);
  return preview ? preview.totalSeconds / 3600 : null;
}

/** <summary>Sends a fleet through a wormhole. It is out of reach until it returns, and comes back to where it is now.</summary>
 * <param name="doorId">The system with the wormhole; the fleet flies there first.</param>
 * <param name="depth">How many wormholes deep to go, past any that skills pass over and up to the deepest the corporation can reach.</param>
 * <param name="supplies">Levels of supplies to buy, from 0 to the most the corporation can take.</param>
 * <returns>The new state, or null when the fleet can't leave or the supplies cost too much.</returns>
 */
export function startExpedition(state: GameState, fleetId: string, doorId: string, depth: number, supplies: number): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  const flight = hoursToDoor(state, fleetId, doorId);
  const skipped = skippedWormholes(state);
  const cost = supplyPrice(state) * supplies * (depth - skipped);
  if (depth <= skipped || depth > maxDepth(state) || supplies < 0 || supplies > maxSupplies(state)) return null;
  if (expeditionBlocker(state, fleetId) || flight === null || !hasExpeditionDoor(state, doorId) || (state.resources.credits ?? 0) < cost) return null;
  const nowMs = state.lastUpdatedAt;
  const legs = expeditionLegs(state, depth);
  const expedition: Expedition = {
    id: `trip-${fleetId}-${nowMs}`, fleetId, doorId, startedAt: nowMs, enteredAt: nowMs + flight * HOUR_MS, depth, supplies,
    reached: skipped, haul: {}, returnsAt: nowMs + (2 * flight + legs.out + legs.back) * HOUR_MS,
    outHours: legs.out, backHours: legs.back, skipped,
  };
  const ships = { ...state.systems.fleet.ships };
  for (const id of fleet.shipIds) if (ships[id]) ships[id] = { ...ships[id], activity: 'idle', assignedBeltId: undefined };
  const away: PlayerFleet = { ...fleet, awayUntil: expedition.returnsAt, combatOrder: null, isScanning: false, surveyAnchorId: undefined, chartingKey: undefined, joinFleetId: null };
  const paid = payIsk(state, 'expeditions', -cost, { fleetId });
  const next = { ...paid, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships, fleets: { ...state.systems.fleet.fleets, [fleetId]: away } } } };
  return withPaths(next, { expeditions: [...openExpeditions(state), expedition] });
}

/** <summary>When an expedition goes through its next wormhole, or null once it is on the way back.</summary> */
export function nextLegAt(expedition: Expedition): number | null {
  if (expedition.turnedAt !== undefined || expedition.reached >= expedition.depth) return null;
  const skipped = expedition.skipped ?? 0;
  return expedition.enteredAt + (expedition.outHours ?? expeditionHours(expedition.depth) / 2) * HOUR_MS * ((expedition.reached + 1 - skipped) / (expedition.depth - skipped));
}

/** <summary>Calls an expedition back at the player's order.</summary>
 * <returns>The new state, or null when it is on its way home already or can't be called back.</returns>
 */
export function callBack(state: GameState, expeditionId: string): GameState | null {
  return canCallBack(state) ? turnBack(state, expeditionId) : null;
}

/** <summary>Turns an expedition around with what it has found. The way back takes as long as the way out took, less what skills save on it.</summary> */
export function turnBack(state: GameState, expeditionId: string, nowMs: number = state.lastUpdatedAt): GameState | null {
  const expedition = openExpeditions(state).find(entry => entry.id === expeditionId);
  if (!expedition || nextLegAt(expedition) === null) return null;
  const flown = Math.min(nowMs, expedition.enteredAt) - expedition.startedAt;
  const inside = Math.max(0, nowMs - expedition.enteredAt) * (expedition.outHours ? (expedition.backHours ?? expedition.outHours) / expedition.outHours : 1);
  const turned = { ...expedition, turnedAt: nowMs, returnsAt: Math.min(expedition.returnsAt, nowMs + Math.max(60_000, flown + inside)) };
  return withAway(withPaths(state, { expeditions: openExpeditions(state).map(entry => entry.id === expeditionId ? turned : entry) }), expedition.fleetId, turned.returnsAt);
}

function withAway(state: GameState, fleetId: string, until: number | undefined): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return state;
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: { ...fleet, awayUntil: until } } } } };
}

function goThrough(state: GameState, expedition: Expedition, atMs: number): GameState {
  const fleet = state.systems.fleet.fleets[expedition.fleetId];
  const index = expedition.reached;
  const rng = rngFor(state.galaxy.seed, `${expedition.id}-${index}`);
  const before = hullDamageOf(state, fleet);
  const roll = randFloat(rng, 0.8, MAX_THREAT_ROLL);
  const step = stepOf(state, planOf(state, fleet, expedition.depth, expedition.supplies, expedition.skipped ?? 0), index, before, roll, randFloat(rng, 0.85, 1.15));
  const found: Record<string, number> = {
    credits: step.isk,
    [['datacore-mechanical', 'datacore-electronic', 'datacore-starship'][Math.floor(rng() * 3)]]: step.datacores,
    ...(step.morphite > 0 ? { morphite: step.morphite } : {}),
  };
  const limit = turnBackAt(state);
  const wrecked = limit === null && step.after >= MOST_DAMAGE;
  const haul: Record<string, number> = wrecked ? {} : { ...expedition.haul };
  if (!wrecked) for (const [id, amount] of Object.entries(found)) haul[id] = (haul[id] ?? 0) + amount;
  const ships = { ...state.systems.fleet.ships };
  for (const id of getOperationalFleetShipIds(fleet)) if (ships[id]) ships[id] = { ...ships[id], hullDamage: Math.max(0, Math.min(MOST_DAMAGE, ships[id].hullDamage + step.after - before)) };
  const hurt = earnXp({ ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } }, 'explorer', WORMHOLE_XP * (index + 1));
  const reached = { ...expedition, reached: index + 1, haul };
  const next = withPaths(hurt, { expeditions: openExpeditions(hurt).map(entry => entry.id === expedition.id ? reached : entry) });
  return nextLegAt(reached) !== null && step.after >= (limit ?? MOST_DAMAGE) ? turnBack(next, expedition.id, atMs) ?? next : next;
}

/** <summary>Moves expeditions through their wormholes and brings finished ones home.</summary> */
export function tickExpeditions(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  let s = state;
  const news: PathNews[] = [];
  for (const { id } of openExpeditions(state)) {
    let trip = openExpeditions(s).find(entry => entry.id === id)!;
    const fleet = s.systems.fleet.fleets[trip.fleetId];
    if (!fleet) {
      s = withPaths(s, { expeditions: openExpeditions(s).filter(entry => entry.id !== id) });
      continue;
    }
    for (let at = nextLegAt(trip); at !== null && at <= nowMs; at = nextLegAt(trip)) {
      s = goThrough(s, trip, at);
      trip = openExpeditions(s).find(entry => entry.id === id)!;
    }
    if (nowMs < trip.returnsAt) continue;
    s = noteIsk(s, 'exploration', trip.haul.credits ?? 0, { fleetId: trip.fleetId });
    const resources = { ...s.resources };
    for (const [good, amount] of Object.entries(trip.haul)) resources[good] = (resources[good] ?? 0) + amount;
    s = withAway(withPaths({ ...s, resources }, { expeditions: openExpeditions(s).filter(entry => entry.id !== id) }), trip.fleetId, undefined);
    if (trip.reached >= NULL_DEPTH) s = earnInfluence(countPath(s, 'deepExpeditions'), trip.doorId, EXPEDITION_INFLUENCE);
    const goods = Object.entries(trip.haul).filter(([good]) => good !== 'credits').reduce((sum, [, amount]) => sum + amount, 0);
    const lost = trip.reached > (trip.skipped ?? 0) && Object.keys(trip.haul).length === 0;
    news.push({ title: `${fleet.name} is back from its expedition`, body: lost ? `Its haul was lost at ${MOST_DAMAGE}% hull damage.` : `${trip.reached} of ${trip.depth} wormholes: ${formatCredits(trip.haul.credits ?? 0)} and ${goods} research cores and minerals.`, at: nowMs, tone: lost ? 'bad' : 'good', toast: true, systemId: fleet.currentSystemId });
  }
  return { state: s, news };
}
