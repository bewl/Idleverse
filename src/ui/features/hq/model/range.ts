import type { GameState } from '@/types/game.types';
import type { TimeWindow } from '@/game/history/window';
import { historyOf } from '@/game/history/ledger';
import { SHORTEST_MS } from '@/ui/features/hq/model/env';

/** <summary>The periods HQ can show.</summary> */
export type HqRange = '1h' | '24h' | '7d' | 'visit' | 'custom';

/** <summary>The periods with a button, in order.</summary> */
export const HQ_RANGES: ReadonlyArray<{ value: Exclude<HqRange, 'custom'>; label: string }> = [
  { value: '1h', label: '1 hour' }, { value: '24h', label: '24 hours' }, { value: '7d', label: '7 days' }, { value: 'visit', label: 'Since last visit' },
];

const HOUR_MS = 3_600_000;
const LENGTH: Record<'1h' | '24h' | '7d', number> = { '1h': HOUR_MS, '24h': 24 * HOUR_MS, '7d': 7 * 24 * HOUR_MS };

/** <summary>The stretch of time a period covers now, never before recording began and never shorter than five minutes.</summary>
 * <param name="picked">The stretch dragged on a chart, for the custom period.</param>
 * <param name="visitFrom">When HQ was last looked at before this visit.</param> */
export function windowOf(state: GameState, range: HqRange, picked: TimeWindow | null, visitFrom: number | null): TimeWindow {
  const now = state.lastUpdatedAt;
  const first = historyOf(state).startedAt;
  if (range === 'custom' && picked) {
    const to = Math.min(now, Math.max(picked.to, first + SHORTEST_MS));
    return { from: Math.min(to - SHORTEST_MS, Math.max(first, picked.from)), to };
  }
  const from = range === 'visit' ? visitFrom ?? now - LENGTH['24h'] : now - LENGTH[range === 'custom' ? '24h' : range];
  return { from: Math.min(now - SHORTEST_MS, Math.max(first, from)), to: now };
}
