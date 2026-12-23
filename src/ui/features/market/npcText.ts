import type { NpcTrend } from '@/game/selectors/npcTrade';
import { formatCountdown } from '@/ui/primitives';

function until(atMs: number | null, nowMs: number): string | null {
  return atMs === null || !Number.isFinite(atMs) ? null : formatCountdown(Math.max(0, (atMs - nowMs) / 1000));
}

/**
 * <summary>What an NPC route is doing, in a few words with the time left.</summary>
 * <param name="untilMs">When it changes: null when nothing is due, Infinity when posts at both ends keep the traders out.</param>
 */
export function npcTrendText(trend: NpcTrend, untilMs: number | null, nowMs: number): string {
  const left = until(untilMs, nowMs);
  switch (trend) {
    case 'growing': return left ? `Growing, full size in ${left}` : 'Growing back';
    case 'closing': return left ? `Closing in ${left}` : 'Closing';
    case 'held': return left ? `Cut back by your trade, grows in ${left}` : 'Cut back by your trade';
    case 'out': return untilMs === Infinity ? 'Pushed out, held by your posts' : left && left !== '0s' ? `Pushed out, back in ${left}` : 'Pushed out';
    default: return 'Full size';
  }
}
