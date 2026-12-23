import type { GameState, PlayerFleet } from '@/types/game.types';
import type { FightRecord, HistoryBucket, HistoryEvent, WorthParts } from '@/types/history.types';
import type { TickResult } from '@/game/core/tickRunner';
import { FINE_MS, historyOf, noteAmounts, noteEvents, noteFights, noteRecord, payIsk, stretchStart, withHistory } from '@/game/history/ledger';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { fleetState } from '@/game/systems/fleet/fleetState';
import { factoryLines } from '@/game/systems/manufacturing/manufacturing.logic';
import { getTotalFleetPayroll } from '@/game/systems/fleet/fleet.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { netWorthParts } from '@/game/selectors/hq';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** <summary>How long five-minute stretches are kept.</summary> */
export const FINE_KEPT_MS = DAY_MS;
/** <summary>How long hours are kept: a week, and the week before it for comparing.</summary> */
export const HOURS_KEPT_MS = 14 * DAY_MS;
const BY_KEPT_MS = 7 * DAY_MS + HOUR_MS;
const FINE_BY_KEPT_MS = 2 * HOUR_MS;
const DAYS_KEPT = 365;

/** <summary>Takes pilots' wages for the time that passed. Wages stop when the marks runs out and never become a debt.</summary> */
export function payWages(state: GameState, deltaSeconds: number): GameState {
  const owed = getTotalFleetPayroll(state) * deltaSeconds / 86_400;
  const paid = Math.min(owed, Math.max(0, state.resources.credits ?? 0));
  return paid > 0 ? payIsk(state, 'wages', -paid) : state;
}

const ISK_PRECISION = 10_000;
const AMOUNT_PRECISION = 10;

function sumOf<T extends Partial<Record<string, number>>>(a: T | undefined, b: T | undefined, precision: number): T {
  const sum: Partial<Record<string, number>> = { ...a };
  for (const [key, value] of Object.entries(b ?? {}) as Array<[string, number]>) sum[key] = Math.round(((sum[key] ?? 0) + value) * precision) / precision;
  return sum as T;
}

function rollUp(series: readonly HistoryBucket[], bucket: HistoryBucket, lengthMs: number, keep: number, withBy: boolean): HistoryBucket[] {
  const at = stretchStart(bucket.at, lengthMs);
  const last = series[series.length - 1];
  const base = last?.at === at ? last : undefined;
  const merged: HistoryBucket = { at, worth: bucket.worth, io: sumOf(base?.io, bucket.io, ISK_PRECISION), ...(withBy && (base?.by || bucket.by) ? { by: sumOf(base?.by, bucket.by, AMOUNT_PRECISION) } : {}) };
  return [...(base ? series.slice(0, -1) : series), merged].slice(-keep);
}

function roundWorth(worth: WorthParts): WorthParts {
  return { cash: Math.round(worth.cash), goods: Math.round(worth.goods), ships: Math.round(worth.ships), posts: Math.round(worth.posts), loans: Math.round(worth.loans) };
}

const withoutBy = (bucket: HistoryBucket): HistoryBucket => bucket.by ? { at: bucket.at, worth: bucket.worth, io: bucket.io } : bucket;

/** <summary>Closes the stretch being recorded once its time is over: reads net worth, finds marks that moved without a source, and rolls it into its hour and day.</summary> */
export function closeStretch(state: GameState): GameState {
  const history = historyOf(state);
  const nowMs = state.lastUpdatedAt;
  const next = stretchStart(nowMs, FINE_MS);
  if (next <= history.open.at) return state.history ? state : withHistory(state, {});
  const cash = state.resources.credits ?? 0;
  const recorded = Object.values(history.open.io).reduce((sum, amount) => sum + amount, 0);
  const rest = cash - history.openCash - recorded;
  const worth = roundWorth(netWorthParts(state));
  const closed: HistoryBucket = {
    at: history.open.at,
    worth,
    io: sumOf(Math.abs(rest) >= 1 ? { ...history.open.io, other: (history.open.io.other ?? 0) + rest } : history.open.io, {}, ISK_PRECISION),
    ...(history.open.by ? { by: sumOf(history.open.by, {}, AMOUNT_PRECISION) } : {}),
  };
  const fine = [...history.fine, closed]
    .filter(bucket => bucket.at >= nowMs - FINE_KEPT_MS - FINE_MS)
    .map(bucket => bucket.at < nowMs - FINE_BY_KEPT_MS ? withoutBy(bucket) : bucket);
  const hours = rollUp(history.hours, closed, HOUR_MS, HOURS_KEPT_MS / HOUR_MS + 1, true)
    .map(bucket => bucket.at < nowMs - BY_KEPT_MS ? withoutBy(bucket) : bucket);
  const days = rollUp(history.days, closed, DAY_MS, DAYS_KEPT, false);
  let s = withHistory(state, { fine, hours, days, open: { at: next, io: {} }, openCash: cash });
  const total = worth.cash + worth.goods + worth.ships + worth.posts - worth.loans;
  s = noteRecord(s, 'topWorth', { value: total, at: nowMs });
  const dayAgo = fine[0];
  if (dayAgo?.worth && nowMs - dayAgo.at >= DAY_MS - FINE_MS) {
    s = noteRecord(s, 'bestDay', { value: total - (dayAgo.worth.cash + dayAgo.worth.goods + dayAgo.worth.ships + dayAgo.worth.posts - dayAgo.worth.loans), at: nowMs });
  }
  return s;
}

/** <summary>True when a fleet, one of its wings or a run it flies has cargo aboard.</summary> */
export function carriesCargo(state: GameState, fleet: PlayerFleet): boolean {
  const filled = (hold: Record<string, number> | undefined) => Object.values(hold ?? {}).some(units => units > 0);
  return filled(fleet.cargoHold) || (fleet.wings ?? []).some(wing => filled(wing.cargoHold)) || Object.values(fleet.freight?.cargo ?? {}).some(lot => lot.units > 0)
    || (state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleet.id && route.inTransit > 0);
}

/** <summary>Records how the time that passed was used: each fleet's seconds at work, which carrying cargo is, and flying empty, each factory line's seconds with a job, and the refinery's.</summary> */
export function noteTime(state: GameState, deltaSeconds: number): GameState {
  const { fleets, ships } = state.systems.fleet;
  const spent: Record<string, number> = {};
  for (const fleet of Object.values(fleets)) {
    const own = fleet.shipIds.flatMap(id => ships[id] ?? []);
    const doing = own.length > 0 ? fleetState(fleet, own) : 'idle';
    const flying = doing === 'transit' || doing === 'hauling' || !!fleet.fleetOrder;
    if (doing !== 'idle') spent[`${flying && !carriesCargo(state, fleet) ? 't' : 'w'}:${fleet.id}`] = deltaSeconds;
  }
  const { queue } = state.systems.manufacturing;
  if (queue.length > 0) factoryLines(state).slice(0, queue.length).forEach((_, index) => { spent[`l:${index}`] = deltaSeconds; });
  if (state.systems.reprocessing.queue.length > 0) spent['l:refinery'] = deltaSeconds;
  const timed = historyOf(state).timedAt === undefined ? withHistory(state, { timedAt: state.lastUpdatedAt - deltaSeconds * 1000 }) : state;
  return noteAmounts(timed, spent);
}

function added<T>(before: readonly T[] | undefined, after: readonly T[] | undefined): T[] {
  const list = after ?? [];
  const known = before?.[0];
  const index = known === undefined ? list.length : list.indexOf(known);
  return list.slice(0, index < 0 ? list.length : index).reverse();
}

/** <summary>Records what a tick did: fights, finds, finished research, raids and news from the four paths. Then closes the stretch when its time is over.</summary>
 * <param name="before">The state before the tick.</param>
 * <param name="result">What the tick did, with the state after it.</param>
 * <param name="deltaSeconds">How much time passed.</param>
 */
export function recordTick(before: GameState, result: TickResult, deltaSeconds: number): GameState {
  let s = noteTime(result.newState, deltaSeconds);
  const at = s.lastUpdatedAt;
  const events: Array<Omit<HistoryEvent, 'id'>> = [];

  const fights: FightRecord[] = added(before.systems.fleet.combatLog, s.systems.fleet.combatLog).map(entry => ({
    id: entry.id, at: entry.timestamp, fleetId: entry.fleetId, fleet: entry.fleetName, systemId: entry.systemId, enemy: entry.npcName,
    won: entry.victory, bounty: Math.round(entry.victory ? entry.bountyEarned : 0), damage: Math.round(entry.avgHullDamage * 10) / 10,
    unitsLost: Math.round(Object.values(entry.cargoLost ?? {}).reduce((sum, units) => sum + units, 0)),
  }));
  s = noteFights(s, fights);
  for (const fight of fights) {
    if (!fight.won) events.push({ at: fight.at, kind: 'fight', tone: 'bad', title: `${fight.fleet} lost to ${fight.enemy}`, body: fight.unitsLost > 0 ? `${fight.unitsLost.toLocaleString()} units of cargo taken` : `${fight.damage}% damage`, systemId: fight.systemId, fleetId: fight.fleetId });
  }

  for (const find of added(before.systems.fleet.discoveries, s.systems.fleet.discoveries)) {
    if (find.fleetId === undefined) continue;
    events.push({ at: find.timestamp, kind: 'discovery', tone: 'good', title: `Worked: ${find.anomalyName}`, body: find.credits ? formatCredits(find.credits) : undefined, systemId: find.systemId, fleetId: find.fleetId });
    if (find.credits) s = noteRecord(s, 'bestFind', { value: find.credits, at: find.timestamp, label: find.anomalyName, fleetId: find.fleetId });
  }

  const recipeName = (blueprintId: string): string => {
    const itemId = s.systems.manufacturing.blueprints.find(blueprint => blueprint.id === blueprintId)?.itemId;
    return itemId ? MANUFACTURING_RECIPES[itemId]?.name ?? itemId : 'Blueprint';
  };
  for (const job of result.completedResearch) events.push({ at, kind: 'research', tone: 'good', title: `Research finished: ${recipeName(job.blueprintId)}`, body: `Level ${job.targetLevel}` });
  for (const job of result.completedCopies) events.push({ at, kind: 'research', tone: 'good', title: `Copy finished: ${recipeName(job.blueprintId)}`, body: `${job.runs} runs` });
  for (const post of result.raidedPosts ?? []) events.push({ at, kind: 'raid', tone: 'bad', title: `Raiders damaged ${post.name}`, systemId: post.systemId });
  for (const relief of result.relievedEvents) events.push({ at, kind: 'market', tone: 'good', title: 'Market event ended by your deliveries', body: formatCredits(relief.isk), systemId: relief.centerSystemId });
  for (const news of result.pathNews ?? []) events.push({ at: news.at, kind: /rank/i.test(news.title) ? 'rank' : 'contract', tone: news.tone, title: news.title, body: news.body, systemId: news.systemId });

  return closeStretch(noteEvents(s, events));
}
