import { SPACE_NAME } from '@/game/words';
import { formatCountdown } from '@/ui/primitives/format';

/** <summary>How a compared value is shown.</summary> */
export type CompareValueFormat = 'text' | 'isk-hour' | 'ore-hour' | 'isk' | 'seconds' | 'multiplier' | 'count' | 'percent' | 'm3' | 'security';

/** <summary>One row of a baseline comparison: a property, its value now and its value for the option, and which way is good for the player.</summary> */
export interface CompareValueRow {
  label: string;
  format: CompareValueFormat;
  now: number | string | null;
  next: number | string | null;
  better: 'higher' | 'lower' | null;
}

/** <summary>Whether a change is good, bad or neither for the player.</summary> */
export type CompareTone = 'good' | 'bad' | 'neutral';

/** <summary>The change between the baseline and the option, as text and a tone.</summary> */
export interface CompareDelta {
  text: string;
  tone: CompareTone;
}

const SECURITY_LABEL: Record<string, string> = SPACE_NAME;
const SECURITY_RANK: Record<string, number> = { highsec: 0, lowsec: 1, nullsec: 2 };

/**
 * <summary>A number in short form: 950, 12.4K, 3.21M, 1.05B.</summary>
 * <param name="value">The number; negative values keep their sign.</param>
 */
export function compactNumber(value: number): string {
  const magnitude = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  if (magnitude >= 1_000_000_000) return `${sign}${(magnitude / 1_000_000_000).toFixed(2)}B`;
  if (magnitude >= 1_000_000) return `${sign}${(magnitude / 1_000_000).toFixed(2)}M`;
  if (magnitude >= 1_000) return `${sign}${(magnitude / 1_000).toFixed(1)}K`;
  if (magnitude > 0 && magnitude < 10 && !Number.isInteger(magnitude)) return `${sign}${magnitude.toFixed(1)}`;
  return `${sign}${Math.round(magnitude)}`;
}

function formatSeconds(seconds: number): string {
  return seconds <= 0 ? '0s' : formatCountdown(seconds);
}

/**
 * <summary>A compared value as display text, in the row's format.</summary>
 * <returns>The text, or "—" when the value does not apply.</returns>
 */
export function formatCompareValue(format: CompareValueFormat, value: number | string | null): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return format === 'security' ? SECURITY_LABEL[value] ?? value : value;
  switch (format) {
    case 'isk-hour': return `${compactNumber(value)}/h`;
    case 'ore-hour': return `${compactNumber(value)}/h`;
    case 'isk': return compactNumber(value);
    case 'seconds': return formatSeconds(value);
    case 'multiplier': return `×${value.toFixed(2)}`;
    case 'm3': return `${compactNumber(value)} m³`;
    case 'percent': return `${Math.round(value)}%`;
    default: return compactNumber(value);
  }
}

function toneOf(better: CompareValueRow['better'], change: number): CompareTone {
  if (!better || change === 0) return 'neutral';
  return (better === 'higher') === (change > 0) ? 'good' : 'bad';
}

/**
 * <summary>The change from the baseline to the option: the absolute and percentage difference for numbers, a step for security levels, and whether that change is good for the player.</summary>
 * <returns>The change, or null when there is nothing to compare, such as text rows or a missing side.</returns>
 */
export function compareDelta(row: CompareValueRow): CompareDelta | null {
  const { now, next, format, better } = row;
  if (format === 'security') {
    if (typeof now !== 'string' || typeof next !== 'string' || now === next) return null;
    const change = (SECURITY_RANK[next] ?? 0) - (SECURITY_RANK[now] ?? 0);
    return { text: `${change > 0 ? '▼ riskier' : '▲ safer'}`, tone: toneOf(better, change) };
  }
  if (typeof now !== 'number' || typeof next !== 'number' || format === 'text') return null;
  const change = next - now;
  if (Math.abs(change) < 1e-9) return { text: 'same', tone: 'neutral' };
  const tone = toneOf(better, change);
  const arrow = tone === 'good' ? '▲' : tone === 'bad' ? '▼' : '';
  const sign = change > 0 ? '+' : '−';
  if (format === 'percent') {
    const relative = now !== 0 ? `${sign}${Math.round(Math.abs(change / now) * 100)}%` : 'from 0%';
    return { text: `${arrow ? `${arrow} ` : ''}${relative}`, tone };
  }
  const amount = format === 'seconds'
    ? formatSeconds(Math.abs(change))
    : format === 'multiplier'
      ? Math.abs(change).toFixed(2)
      : compactNumber(Math.abs(change));
  const percent = now !== 0 && format !== 'seconds' ? ` (${sign}${Math.round(Math.abs(change / now) * 100)}%)` : '';
  return { text: `${arrow ? `${arrow} ` : ''}${sign}${amount}${percent}`, tone };
}
