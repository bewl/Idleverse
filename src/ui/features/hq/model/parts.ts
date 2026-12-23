import type { HistoryBucket } from '@/types/history.types';
import { stepsIn, type TimeWindow } from '@/game/history/window';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, full, percent, plain, signed, signedPercent, span } from '@/ui/features/hq/model/format';
import { GO } from '@/ui/features/hq/model/paths';
import { HQ_COLOR, type HqCell, type HqColumn, type HqColumnChart, type HqPath, type HqTable, type HqTile } from '@/ui/features/hq/model/types';

/** <summary>The sum of a number taken from each entry.</summary> */
export function sum<T>(list: readonly T[], of: (entry: T) => number): number {
  return list.reduce((total, entry) => total + of(entry), 0);
}

/** <summary>The entries sorted by a number, largest first.</summary> */
export function largest<T>(list: readonly T[], of: (entry: T) => number): T[] {
  return [...list].sort((a, b) => of(b) - of(a));
}

/** <summary>True when a column is set from the left, as names and words are.</summary> */
export const isLeft = (cell: HqCell | undefined, index: number): boolean => index === 0 || !!cell?.words || !!cell?.left;
/** <summary>Words in a table.</summary> */
export const word = (text: string, color?: string): HqCell => ({ text, sort: text.toLowerCase(), words: true, color });
/** <summary>A number in a table, shown in full unless other text is given.</summary> */
export const num = (value: number, text = full(value), color?: string): HqCell => ({ text, sort: value, color });
/** <summary>An amount of marks in a table.</summary>
 * <param name="change">True to show its sign and colour losses.</param> */
export const isk = (value: number, change = false): HqCell => ({ text: change ? signed(value) : plain(value), sort: value, color: change && value < 0 ? HQ_COLOR.badText : undefined });
/** <summary>A name that opens its page.</summary> */
export const link = (text: string, go: HqPath): HqCell => ({ text, sort: text.toLowerCase(), words: true, go });
/** <summary>A length of time in a table, or a dash when there is none.</summary> */
export const time = (ms: number | null): HqCell => (ms === null ? { text: '–', sort: Number.MAX_SAFE_INTEGER, color: HQ_COLOR.soft } : { text: span(ms), sort: ms });
/** <summary>A moment in a table.</summary> */
export const when = (env: HqEnv, at: number): HqCell => ({ text: clock(at, env.now), sort: at, left: true });
/** <summary>A share drawn as a small bar beside its number.</summary>
 * <param name="fraction">0 to 1; null for things with no progress.</param> */
export const gauge = (fraction: number | null, color: string = HQ_COLOR.active, text?: string): HqCell => (fraction === null || !Number.isFinite(fraction)
  ? { text: '–', sort: -1, color: HQ_COLOR.soft }
  : { text: text ?? percent(fraction), sort: fraction, gauge: { percent: Math.max(0, Math.min(100, fraction * 100)), color } });
/** <summary>A dash where nothing applies.</summary> */
export const none = (text = '–'): HqCell => ({ text, sort: '', words: true, color: HQ_COLOR.soft });

/** <summary>A system in a table: its page when charted, a placeholder otherwise.</summary> */
export function systemCell(env: HqEnv, systemId: string | null | undefined): HqCell {
  if (!systemId) return none();
  return env.charted(systemId) ? link(env.place(systemId), GO.system(env, systemId)) : word(env.place(systemId), HQ_COLOR.soft);
}

/** <summary>A fleet in a table, or its old name when it is gone.</summary> */
export function fleetCell(env: HqEnv, fleetId: string | null | undefined, name?: string): HqCell {
  const fleet = fleetId ? env.fleet(fleetId) : undefined;
  return fleet ? link(fleet.name, GO.fleet(fleet.id)) : none(name ?? '–');
}

/** <summary>A ship's condition as a bar: green when sound, amber when worn, red when it can no longer fight.</summary> */
export function conditionCell(condition: number): HqCell {
  return gauge(condition / 100, conditionColor(condition));
}

/** <summary>The colour for a ship's condition.</summary> */
export function conditionColor(condition: number): string {
  return condition >= 75 ? HQ_COLOR.good : condition > 20 ? HQ_COLOR.warn : HQ_COLOR.bad;
}

/** <summary>A headline figure.</summary> */
export const tile = (label: string, value: string, note?: string, noteColor?: string, go?: HqPath): HqTile => ({ label, value, note, noteColor, go });

/** <summary>How a figure compares with the period before it, in words and colour; empty when that period is not on record.</summary>
 * <param name="better">Whether more or less of it is good news.</param> */
export function change(now: number, before: number | null | undefined, better: 'more' | 'less' | 'neither' = 'more'): [string | undefined, string | undefined] {
  if (before === null || before === undefined) return [undefined, undefined];
  const gap = now - before;
  if (Math.abs(gap) < 0.5) return ['same as the period before', undefined];
  const text = Math.abs(before) >= 1 && Math.abs(gap / before) < 10 && Math.sign(before) === Math.sign(now || before) ? signedPercent(gap / Math.abs(before)) : signed(gap);
  const good = better === 'neither' ? undefined : (gap > 0) === (better === 'more') ? HQ_COLOR.goodText : HQ_COLOR.warnText;
  return [`${text} on the period before`, good];
}

/** <summary>A headline figure with its change from the period before.</summary> */
export function changeTile(label: string, value: string, now: number, before: number | null | undefined, better: 'more' | 'less' | 'neither' = 'more', go?: HqPath): HqTile {
  const [note, color] = change(now, before, better);
  return tile(label, value, note, color, go);
}

/** <summary>A table.</summary> */
export function table(id: string, title: string, columns: readonly string[], rows: readonly (readonly HqCell[])[], empty: string, more: Partial<Pick<HqTable, 'limit' | 'value' | 'go'>> = {}): HqTable {
  return { id, title, columns, rows, empty, ...more };
}

/** <summary>Splits a period into columns, each stacked from the given parts.</summary>
 * <param name="detailed">True when the parts need amounts by fleet, route and the like.</param> */
export function overTime(
  env: HqEnv, parts: ReadonlyArray<{ label: string; color: string; of: (bucket: HistoryBucket) => number }>, detailed = false,
  window: TimeWindow = env.window, steps = 24,
): HqColumn[] {
  return stepsIn(env.state, window, steps, bucket => parts.map(part => part.of(bucket)), detailed).map(step => ({
    label: clock(step.from, env.now),
    head: `${clock(step.from, env.now)} to ${clock(Math.min(step.to, env.now), env.now)}`,
    segments: parts.map((part, index) => ({ value: step.values[index], color: part.color, label: part.label })),
  }));
}

/** <summary>A column chart.</summary> */
export function columnChart(id: string, title: string, columns: readonly HqColumn[], empty: string, more: Partial<Pick<HqColumnChart, 'legend' | 'everyLabel' | 'format'>> = {}): HqColumnChart {
  return { type: 'columns', id, title, columns, format: plain, empty, ...more };
}

/** <summary>One column per entry, for comparing things side by side.</summary> */
export function sideBySide(id: string, title: string, entries: ReadonlyArray<{ label: string; value: number; color: string; go?: HqPath; note?: string }>, empty: string, format: (value: number) => string = plain): HqColumnChart {
  return columnChart(id, title, entries.map(entry => ({ label: entry.label, go: entry.go, segments: [{ value: entry.value, color: entry.color, label: entry.note ?? '' }] })), empty, { everyLabel: true, format });
}

/** <summary>Counts moments into columns over the period.</summary> */
export function overTimeOf(env: HqEnv, moments: readonly number[], label: string, color: string, window: TimeWindow = env.window, steps = 24): HqColumn[] {
  const size = Math.max(1, (window.to - window.from) / steps);
  const counts = Array<number>(steps).fill(0);
  for (const at of moments) if (at >= window.from && at <= window.to) counts[Math.min(steps - 1, Math.floor((at - window.from) / size))] += 1;
  return counts.map((value, index) => ({ label: clock(window.from + index * size, env.now), head: `${clock(window.from + index * size, env.now)} to ${clock(window.from + (index + 1) * size, env.now)}`, segments: [{ value, color, label }] }));
}
