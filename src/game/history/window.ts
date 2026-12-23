import type { GameState } from '@/types/game.types';
import type { HistoryBucket, IskSource, WorthParts } from '@/types/history.types';
import { FINE_MS, historyOf, stretchStart } from '@/game/history/ledger';
import { FINE_KEPT_MS, HOURS_KEPT_MS } from '@/game/history/history.tick';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** <summary>A stretch of time to look at, in milliseconds.</summary> */
export interface TimeWindow {
  from: number;
  to: number;
}

/** <summary>The ways of earning, with trade counted after what routes paid for goods.</summary> */
export const INCOME_SOURCES = ['trade', 'industry', 'mining', 'bounties', 'exploration'] as const;
/** <summary>What marks is spent on.</summary> */
export const COST_SOURCES = ['goods', 'couriers', 'hiring', 'wages', 'posts', 'charters', 'expeditions', 'licences', 'fees'] as const;
/** <summary>A way of earning.</summary> */
export type IncomeSource = (typeof INCOME_SOURCES)[number];
/** <summary>A thing marks is spent on.</summary> */
export type CostSource = (typeof COST_SOURCES)[number];

/** <summary>Total net worth of a reading.</summary> */
export function worthTotal(worth: WorthParts): number {
  return worth.cash + worth.goods + worth.ships + worth.posts - worth.loans;
}

/** <summary>The recorded stretches a window covers, in the finest detail kept for that far back, the one being recorded included.</summary>
 * <param name="detailed">True to use only stretches that keep amounts by fleet, route and the like.</param> */
export function stretchesIn(state: GameState, window: TimeWindow, detailed = false): Array<HistoryBucket & { length: number }> {
  const history = historyOf(state);
  const nowMs = state.lastUpdatedAt;
  const age = nowMs - window.from;
  const [series, length] = detailed
    ? age <= HOUR_MS + FINE_MS ? [history.fine, FINE_MS] as const : [history.hours, HOUR_MS] as const
    : age <= FINE_KEPT_MS + FINE_MS ? [history.fine, FINE_MS] as const
      : age <= HOURS_KEPT_MS + HOUR_MS ? [history.hours, HOUR_MS] as const : [history.days, DAY_MS] as const;
  const from = stretchStart(window.from + length / 2, length);
  const inside = series.filter(bucket => bucket.at >= from && bucket.at < window.to).map(bucket => ({ ...bucket, length }));
  return window.to >= nowMs ? [...inside, { ...history.open, length: FINE_MS }] : inside;
}

/** <summary>Marks in and out by source over a window.</summary> */
export function iskIn(state: GameState, window: TimeWindow): Partial<Record<IskSource, number>> {
  const total: Partial<Record<IskSource, number>> = {};
  for (const bucket of stretchesIn(state, window)) {
    for (const [source, amount] of Object.entries(bucket.io) as Array<[IskSource, number]>) total[source] = (total[source] ?? 0) + amount;
  }
  return total;
}

/** <summary>What one way of earning brought in, trade after what its goods cost.</summary> */
export function earnedFrom(io: Partial<Record<IskSource, number>>, source: IncomeSource): number {
  return (io[source] ?? 0) + (source === 'trade' ? io.cargo ?? 0 : 0);
}

/** <summary>All income of a set of amounts, trade after what its goods cost.</summary> */
export function incomeOf(io: Partial<Record<IskSource, number>>): number {
  return INCOME_SOURCES.reduce((sum, source) => sum + earnedFrom(io, source), 0);
}

/** <summary>All costs of a set of amounts, as a positive number.</summary> */
export function costsOf(io: Partial<Record<IskSource, number>>): number {
  return -COST_SOURCES.reduce((sum, source) => sum + (io[source] ?? 0), 0);
}

/** <summary>Amounts by fleet, route, ship and so on over a window.</summary> */
export function amountsIn(state: GameState, window: TimeWindow): Record<string, number> {
  const total: Record<string, number> = {};
  for (const bucket of stretchesIn(state, window, true)) {
    for (const [key, amount] of Object.entries(bucket.by ?? {})) total[key] = (total[key] ?? 0) + amount;
  }
  return total;
}

/** <summary>Splits a window into even steps and sums each one.</summary>
 * <param name="steps">How many steps to aim for; there are fewer when the record is coarser than that.</param>
 * <param name="valueOf">What to add up for a recorded stretch.</param>
 * <param name="detailed">True when the value needs amounts by fleet, route and the like.</param> */
export function stepsIn(state: GameState, window: TimeWindow, steps: number, valueOf: (bucket: HistoryBucket) => readonly number[], detailed = false): Array<{ from: number; to: number; values: number[] }> {
  const buckets = stretchesIn(state, window, detailed);
  const finest = Math.max(FINE_MS, ...buckets.slice(0, 1).map(bucket => bucket.length));
  const size = Math.max(finest, Math.ceil((window.to - window.from) / steps / finest) * finest);
  const count = Math.max(1, Math.ceil((window.to - window.from) / size));
  const start = window.to - count * size;
  const width = valueOf({ at: 0, io: {} }).length;
  const out = Array.from({ length: count }, (_, index) => ({ from: start + index * size, to: start + (index + 1) * size, values: Array<number>(width).fill(0) }));
  for (const bucket of buckets) {
    const slot = out[Math.max(0, Math.min(count - 1, Math.floor((bucket.at + Math.min(bucket.length, size) / 2 - start) / size)))];
    valueOf(bucket).forEach((value, index) => { slot.values[index] += value; });
  }
  return out;
}

/** <summary>Net worth readings over a window, oldest first, ending with the worth now when the window reaches it.</summary>
 * <param name="current">What the corporation is worth now.</param> */
export function worthIn(state: GameState, window: TimeWindow, current: WorthParts): Array<{ at: number; worth: WorthParts }> {
  const readings = stretchesIn(state, window).flatMap(bucket => bucket.worth ? [{ at: Math.min(bucket.at + bucket.length, state.lastUpdatedAt), worth: bucket.worth }] : []);
  return window.to >= state.lastUpdatedAt ? [...readings.filter(reading => reading.at < state.lastUpdatedAt), { at: state.lastUpdatedAt, worth: current }] : readings;
}

/** <summary>The window of the same length just before this one, or null when it is not all on record.</summary> */
export function windowBefore(state: GameState, window: TimeWindow): TimeWindow | null {
  const length = window.to - window.from;
  const before = { from: window.from - length, to: window.from };
  return before.from >= historyOf(state).startedAt - FINE_MS && state.lastUpdatedAt - before.from <= HOURS_KEPT_MS + HOUR_MS ? before : null;
}
