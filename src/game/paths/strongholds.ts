import { holds } from '@/game/licences/licences.logic';
import { payIsk } from '@/game/history/ledger';
import type { GameState, PlayerFleet } from '@/types/game.types';
import type { PathNews, StrongholdProgress } from '@/types/paths.types';
import { WAR_STRENGTH_SCALE } from '@/game/systems/combat/combat.config';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { getOperationalFleetShipIds } from '@/game/systems/fleet/wings.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { randFloat, randPick, rngFor } from '@/game/utils/prng';
import { earnInfluence, regionHasStep } from '@/game/paths/charter.rules';
import { pirateGround } from '@/game/paths/leaders';
import { baseSystemId, systemOf } from '@/game/paths/places';
import { countPath, pathRank, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { signalRules } from '@/game/paths/signal.rules';
import { treeValue } from '@/game/tree/effects';
import { SCAR_DAMAGE } from '@/game/tree/mercenaryRules';
import { idleRepairRate } from '@/game/tree/siteRules';

/** <summary>Days a stronghold stands before the region gets another one.</summary> */
export const STRONGHOLD_DAYS = 7;

/** <summary>Days a stronghold stands where the fourth Pirate war step is taken.</summary> */
export const STRONGHOLD_DAYS_WAR = 3;

/** <summary>Minutes between two rounds of an assault.</summary> */
export const ASSAULT_ROUND_MINUTES = 10;

/** <summary>Health of a stage for each point of its strength. A fleet takes off its combat rating each round.</summary> */
export const STAGE_HEALTH = 10;

/** <summary>Hours before a taken stronghold is rebuilt, for a corporation with the skill that lets it come back.</summary> */
export const REBUILD_HOURS = 48;

/** <summary>Average hull damage, in percent, at which an assaulting fleet pulls back to repair, before skills.</summary> */
export const ASSAULT_REST_AT = 50;

/** <summary>Average hull damage, in percent, at which a resting fleet goes back in.</summary> */
export const ASSAULT_RESUME_AT = 5;

/** <summary>Marks for clearing one stage, for each point of its strength.</summary> */
export const STAGE_PAY = 2_000;

/** <summary>Marks for taking the stronghold, for each point of its strength.</summary> */
export const STRONGHOLD_PAY = 6_000;

/** <summary>Influence a taken stronghold earns in its region.</summary> */
export const STRONGHOLD_INFLUENCE = 10;

const DAY_MS = 86_400_000;
const STAGES: ReadonlyArray<readonly [string, number]> = [['Outer pickets', 0.6], ['Dock ring', 0.8], ['Command keep', 1]];
const STRENGTH = { lowsec: [200, 350], nullsec: [300, 500] } as const;
const NAMES = ['Gravemark', 'Redoubt Nine', 'The Anvil', 'Blackwater Hold', 'Saint Cinder', 'Hangman’s Rest', 'Iron Lantern', 'The Long Table'];

/** <summary>One part of a stronghold: how strong it is and how much damage clears it.</summary> */
export interface StrongholdStage {
  name: string;
  strength: number;
  health: number;
}

/** <summary>A pirate base in a region, how far it has been fought down, and what is left.</summary> */
export interface Stronghold {
  id: string;
  name: string;
  regionIndex: number;
  systemId: string;
  strength: number;
  stages: readonly StrongholdStage[];
  /** <summary>The stage being fought, counted from 0; the number of stages once taken.</summary> */
  stage: number;
  /** <summary>Damage done to the stage being fought.</summary> */
  damage: number;
  taken: boolean;
  /** <summary>True when a scan found a hidden way in, which skips the first stage.</summary> */
  hiddenWay: boolean;
  leavesAt: number;
}

function slotOf(state: GameState, regionIndex: number, nowMs: number): { slot: string; startsAt: number; endsAt: number } {
  const days = regionHasStep(state, regionIndex, 'war', 4) ? STRONGHOLD_DAYS_WAR : STRONGHOLD_DAYS;
  const number = Math.floor(nowMs / (days * DAY_MS));
  return { slot: `${days}x${number}`, startsAt: number * days * DAY_MS, endsAt: (number + 1) * days * DAY_MS };
}

/** <summary>The stronghold standing in a region now, taken or not, or null before the rank that opens them or where no space is lawless.</summary> */
export function strongholdIn(state: GameState, regionIndex: number, nowMs: number = state.lastUpdatedAt): Stronghold | null {
  if (!rankOpens(state, 'strongholds')) return null;
  const { seed } = state.galaxy;
  const { slot, startsAt, endsAt } = slotOf(state, regionIndex, nowMs);
  const id = `hold-${regionIndex}-${slot}`;
  const rng = rngFor(seed, id);
  const kept = pathsOf(state).strongholds?.[id];
  const rebuilt = kept?.takenAt !== undefined && treeValue(state, 'holdAgain') > 0 && nowMs - kept.takenAt >= REBUILD_HOURS * 3_600_000;
  const saved = kept && rebuilt ? { ...kept, stage: 0, damage: 0 } : kept;
  const place = saved ? systemOf(seed, saved.systemId) : randPickOrNull(rng, pirateGround(seed, regionIndex, baseSystemId(state)));
  if (!place) return null;
  const roll = rngFor(seed, `${id}-size`);
  const scale = regionHasStep(state, regionIndex, 'war', 3) ? WAR_STRENGTH_SCALE : 1;
  const [low, high] = STRENGTH[place.security === 'nullsec' ? 'nullsec' : 'lowsec'];
  const strength = saved?.strength ?? Math.round(randFloat(roll, low, high) * scale);
  const scannedAt = (state.galaxy.signalCycles?.[place.id] ?? -1) * signalRules(state, place.id).hours * 3_600_000;
  const hiddenWay = pathRank(state, 'mercenary') >= 3 && pathRank(state, 'explorer') >= 3 && scannedAt >= startsAt;
  const stages = STAGES.map(([name, share]) => ({ name, strength: Math.round(strength * share), health: Math.round(strength * share) * STAGE_HEALTH }));
  const stage = Math.max(saved?.stage ?? 0, hiddenWay ? 1 : 0);
  return {
    id, name: randPick(roll, NAMES), regionIndex, systemId: place.id, strength, stages, stage,
    damage: stage === (saved?.stage ?? 0) ? saved?.damage ?? 0 : 0,
    taken: stage >= stages.length, hiddenWay, leavesAt: endsAt,
  };
}

function randPickOrNull<T>(rng: () => number, list: readonly T[]): T | null {
  return list.length > 0 ? randPick(rng, list) : null;
}

/** <summary>A stronghold by id while it stands, or null.</summary> */
export function strongholdById(state: GameState, id: string | undefined, nowMs: number = state.lastUpdatedAt): Stronghold | null {
  if (!id?.startsWith('hold-')) return null;
  const hold = strongholdIn(state, Number(id.split('-')[1]), nowMs);
  return hold?.id === id ? hold : null;
}

/** <summary>What one round of an assault does: damage to the stage, and hull damage in percent to each ship.</summary>
 * <param name="state">The game state, for what skills change; left out, nothing does.</param>
 */
export function assaultRound(rating: number, stage: StrongholdStage, state?: GameState): { damage: number; hullDamage: number } {
  const [siege, spared] = state ? [treeValue(state, 'siege'), treeValue(state, 'siegeHull')] : [0, 0];
  return { damage: Math.max(0, rating * (1 + siege)), hullDamage: rating > 0 ? Math.min(40, Math.max(1, ((8 * stage.strength) / rating) * (1 - spared))) : 40 };
}

function clearPay(state: GameState | undefined, strength: number): number {
  return Math.round(strength * STAGE_PAY * (1 + (state ? treeValue(state, 'holdPay') : 0)));
}

function takePay(state: GameState | undefined, strength: number): number {
  return Math.round(strength * STRONGHOLD_PAY * (1 + (state ? treeValue(state, 'holdPay') : 0)));
}

/** <summary>Everything a stronghold still pays: its uncleared stages, the damage left to do where a skill pays for it, and the reward for taking it.</summary>
 * <param name="state">The game state, for what skills change; left out, nothing does.</param>
 */
export function strongholdWorth(hold: Stronghold, state?: GameState): number {
  const spoils = state ? treeValue(state, 'siegeSpoils') : 0;
  return hold.stages.slice(hold.stage).reduce((sum, stage, index) => sum + clearPay(state, stage.strength) + Math.round(spoils * (stage.health - (index === 0 ? hold.damage : 0))), 0) + (hold.taken ? 0 : takePay(state, hold.strength));
}

/** <summary>Hours a fleet of a combat rating needs to take what is left of a stronghold, time to repair included.</summary>
 * <param name="state">The game state, for what skills change; left out, nothing does.</param>
 */
export function assaultHours(hold: Stronghold, rating: number, state?: GameState): number {
  if (rating <= 0) return Infinity;
  const repairPerMinute = state ? idleRepairRate(state) * 60 * (1 + treeValue(state, 'siegeRepair')) : 1.5;
  let minutes = 0;
  hold.stages.slice(hold.stage).forEach((stage, index) => {
    const round = assaultRound(rating, stage, state);
    const rounds = Math.ceil((stage.health - (index === 0 ? hold.damage : 0)) / round.damage);
    minutes += rounds * ASSAULT_ROUND_MINUTES + (rounds * round.hullDamage) / repairPerMinute;
  });
  return minutes / 60;
}

/** <summary>Sends a fleet to assault a stronghold. It fights a round every ten minutes, pulls back to repair when badly hurt, and goes back in until the base is taken.</summary>
 * <returns>The new state, or null when the base is gone or taken, or the fleet can't go.</returns>
 */
export function assaultStronghold(state: GameState, fleetId: string, holdId: string): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  const hold = strongholdById(state, holdId);
  if (!fleet || !hold || hold.taken || fleet.awayUntil || fleet.freight || fleet.shipIds.length === 0 || !holds(state, 'patrol')) return null;
  if ((state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId)) return null;
  const moved = fleet.currentSystemId === hold.systemId && !fleet.fleetOrder ? state : issueFleetGroupOrder(state, fleetId, hold.systemId);
  if (!moved) return null;
  return withFleet(moved, { ...moved.systems.fleet.fleets[fleetId], combatOrder: { type: 'assault', targetGroupId: holdId, lastCombatAt: 0 }, isScanning: false, surveyAnchorId: undefined, chartingKey: undefined, joinFleetId: null });
}

function withFleet(state: GameState, fleet: PlayerFleet): GameState {
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleet.id]: fleet } } } };
}

function averageDamage(state: GameState, fleet: PlayerFleet): number {
  const ids = getOperationalFleetShipIds(fleet);
  return ids.length === 0 ? 100 : ids.reduce((sum, id) => sum + (state.systems.fleet.ships[id]?.hullDamage ?? 0), 0) / ids.length;
}

function pay(state: GameState, goods: Readonly<Record<string, number>>): GameState {
  const resources = { ...state.resources };
  for (const [id, amount] of Object.entries(goods)) resources[id] = (resources[id] ?? 0) + amount;
  return { ...state, resources };
}

function saveProgress(state: GameState, id: string, progress: StrongholdProgress): GameState {
  const kept = Object.entries(pathsOf(state).strongholds ?? {}).filter(([key]) => key === id || strongholdById(state, key));
  return withPaths(state, { strongholds: { ...Object.fromEntries(kept), [id]: progress } });
}

/** <summary>Fights the rounds of every assault under way.</summary> */
export function tickStrongholds(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  let s = state;
  const news: PathNews[] = [];
  for (const { id } of Object.values(state.systems.fleet.fleets)) {
    const fleet = s.systems.fleet.fleets[id];
    const order = fleet?.combatOrder;
    if (!order || order.type !== 'assault' || fleet.fleetOrder) continue;
    const hold = strongholdById(s, order.targetGroupId, nowMs);
    if (!hold || hold.taken || hold.systemId !== fleet.currentSystemId) {
      s = withFleet(s, { ...fleet, combatOrder: { type: 'patrol', lastCombatAt: order.lastCombatAt, anchorSystemId: fleet.currentSystemId } });
      continue;
    }
    const damaged = averageDamage(s, fleet);
    if (order.resting) {
      if (damaged <= Math.max(ASSAULT_RESUME_AT, treeValue(s, 'scars') > 0 ? SCAR_DAMAGE : 0)) s = withFleet(s, { ...fleet, combatOrder: { ...order, resting: false } });
      continue;
    }
    if (nowMs - order.lastCombatAt < ASSAULT_ROUND_MINUTES * 60_000) continue;
    const rating = computeFleetCombatRating(s, id);
    if (damaged >= ASSAULT_REST_AT + treeValue(s, 'siegeRest') || rating <= 0) {
      s = withFleet(s, { ...fleet, combatOrder: { ...order, resting: true } });
      continue;
    }
    const stage = hold.stages[hold.stage];
    const round = assaultRound(rating, stage, s);
    const ships = { ...s.systems.fleet.ships };
    for (const shipId of getOperationalFleetShipIds(fleet)) {
      if (ships[shipId]) ships[shipId] = { ...ships[shipId], hullDamage: Math.min(95, ships[shipId].hullDamage + round.hullDamage) };
    }
    s = { ...s, systems: { ...s.systems, fleet: { ...s.systems.fleet, ships } } };
    s = withFleet(s, { ...s.systems.fleet.fleets[id], combatOrder: { ...order, lastCombatAt: nowMs }, lastFightAt: nowMs });
    const damage = hold.damage + round.damage;
    const cleared = damage >= stage.health;
    s = saveProgress(s, hold.id, { systemId: hold.systemId, strength: hold.strength, stage: hold.stage + (cleared ? 1 : 0), damage: cleared ? 0 : damage, ...(cleared && hold.stage + 1 >= hold.stages.length && treeValue(s, 'holdAgain') > 0 ? { takenAt: nowMs } : {}) });
    s = payIsk(s, 'bounties', Math.round(treeValue(s, 'siegeSpoils') * Math.min(round.damage, stage.health - hold.damage)), { fleetId: id, systemId: hold.systemId });
    if (!cleared) continue;
    const stagePay = clearPay(s, stage.strength);
    s = payIsk(s, 'bounties', stagePay, { fleetId: id, systemId: hold.systemId });
    if (hold.stage + 1 < hold.stages.length) {
      news.push({ title: `${hold.name}: ${stage.name} cleared`, body: `${fleet.name} earned ${formatCredits(stagePay)}. Next: ${hold.stages[hold.stage + 1].name}.`, at: nowMs, tone: 'good', systemId: hold.systemId });
      continue;
    }
    const bounty = takePay(s, hold.strength);
    const units = Math.round((hold.strength / 25) * (1 + treeValue(s, 'holdLoot')));
    s = pay(payIsk(s, 'bounties', bounty, { fleetId: id, systemId: hold.systemId }), { 'datacore-starship': units, morphite: units });
    s = earnInfluence(countPath(s, 'strongholdsTaken'), hold.systemId, STRONGHOLD_INFLUENCE);
    news.push({ title: `Stronghold taken: ${hold.name}`, body: `${formatCredits(bounty)}, ${units} Shiftglass and as many Hull Cores.`, at: nowMs, tone: 'good', toast: true, systemId: hold.systemId });
  }
  return { state: s, news };
}
