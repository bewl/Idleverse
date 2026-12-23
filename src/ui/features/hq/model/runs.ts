import type { RunRecord } from '@/types/history.types';
import { RUNS_KEPT } from '@/game/history/ledger';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { full, plain, price } from '@/ui/features/hq/model/format';
import { GO } from '@/ui/features/hq/model/paths';
import { fleetCell, isk, link, none, num, sum, systemCell, table, time, when } from '@/ui/features/hq/model/parts';
import type { HqTable } from '@/ui/features/hq/model/types';

/** <summary>What a run made, or null when its goods were stored and not sold.</summary> */
export const profitOf = (run: RunRecord): number | null => (run.income === null ? null : run.income - run.cost);

/** <summary>Runs finished in the period, newest first.</summary> */
export function runsIn(env: HqEnv, routeId?: string): RunRecord[] {
  return env.history.runs.filter(run => run.endedAt >= env.window.from && run.endedAt <= env.window.to && (!routeId || run.routeId === routeId)).reverse();
}

/** <summary>How many runs finished in the period, also when the oldest of them are no longer listed.</summary> */
export function runCount(env: HqEnv, routeId?: string): number {
  const counted = routeId ? env.by[`n:${routeId}`] ?? 0 : sum(Object.entries(env.by).filter(([key]) => key.startsWith('n:')), ([, runs]) => runs);
  return Math.max(counted, runsIn(env, routeId).length);
}

/** <summary>True when the period ends before the oldest run still listed.</summary> */
export function runsUnlisted(env: HqEnv): boolean {
  const oldest = env.history.runs[0];
  return env.history.runs.length >= RUNS_KEPT && env.window.to < oldest.endedAt;
}

/** <summary>The profit of a set of runs, leaving out goods that were stored.</summary> */
export function runProfit(runs: readonly RunRecord[]): number {
  return sum(runs, run => profitOf(run) ?? 0);
}

/** <summary>A table of trade runs.</summary> */
export function runsTable(env: HqEnv, runs: readonly RunRecord[], title = 'Every run', limit = 12): HqTable {
  return table('runs', title, ['Run', 'Finished', 'Fleet', 'From', 'Units', 'Bought at', 'Sold at', 'Profit', 'Flight'], runs.map(run => {
    const profit = profitOf(run);
    const units = Math.max(1, run.units);
    return [
      link(run.route, GO.run(run.routeId, run.id)), when(env, run.endedAt), fleetCell(env, run.fleetId, run.fleet),
      systemCell(env, run.fromSystemId), num(run.units, run.unitsLost > 0 ? `${full(run.units)} (${plain(run.unitsLost)} taken)` : undefined),
      num(run.cost / units, price(run.cost / units)), run.income === null ? none('Stored') : num(run.income / units, price(run.income / units)), profit === null ? none('Stored') : isk(profit, true), time(run.endedAt - run.startedAt),
    ];
  }), runsUnlisted(env) ? `The runs of this period are too old to be listed. The last ${RUNS_KEPT} are kept.` : 'No runs finished in this period. Each run a trade route completes is listed here.', { limit, value: runs.length ? full(runs.length) : undefined });
}
