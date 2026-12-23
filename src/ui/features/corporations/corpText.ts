import type { CorpFactId, CorpReading } from '@/game/selectors/npcCorps';
import { compactNumber } from '@/ui/primitives/compare';

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const hours = (value: number) => (value >= 10 ? value.toFixed(0) : value.toFixed(1));

/** <summary>How each fact is named and written.</summary> */
export const CORP_FACT_TEXT: Record<Exclude<CorpFactId, 'convoys' | 'isk' | 'home' | 'hiddenRoutes' | 'next'>, { label: string; unit: string; format: (value: number) => string }> = {
  reach: { label: 'Longest route', unit: ' LY', format: value => value.toFixed(0) },
  opens: { label: 'Opens a route from a gap of', unit: '', format: percent },
  exit: { label: 'Leaves below a gap of', unit: '', format: percent },
  leave: { label: 'Takes this long to leave', unit: 'h', format: hours },
  back: { label: 'Comes back after', unit: 'h', format: hours },
  taken: { label: 'Closes this much of a gap', unit: '', format: value => `${(value * 100).toFixed(0)}%` },
  trip: { label: 'Trip time, average is 1', unit: '×', format: value => value.toFixed(2) },
  nullsec: { label: 'Extra gap wanted in Dark space', unit: '', format: percent },
};

function rounded(value: number): number {
  return value === 0 ? 0 : Number(value.toPrecision(2));
}

function plainCompact(value: number): string {
  return compactNumber(value).replace(/\.0+(?=[KMB]?$)|(\.\d*?)0+(?=[KMB]?$)/, '$1');
}

/** <summary>Writes a reading as one number when exact, or as a range rounded to two digits, so an estimate does not look exact.</summary> */
export function readingText(reading: CorpReading, format: (value: number) => string = compactNumber, unit = ''): string {
  if (reading.low === reading.high) return `${format(reading.low)}${unit}`;
  const write = format === compactNumber ? plainCompact : format;
  const low = write(rounded(reading.low));
  const high = write(rounded(reading.high));
  return low === high ? `${low}${unit}` : `${low}–${high}${unit}`;
}

/** <summary>Contact as the player reads it, to a quarter point.</summary> */
export function contactText(contact: number): string {
  return String(Math.floor(contact * 4) / 4);
}
