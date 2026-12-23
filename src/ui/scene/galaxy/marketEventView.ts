import type { MarketEventKind } from '@/game/systems/market/marketEvents';
import { marketEventTimeline, type MarketEventLink, type MarketEventMark } from '@/game/selectors/marketEvents';
import { formatCountdown } from '@/ui/primitives/format';

/** <summary>The colour of each kind of event, matching its area on the map.</summary> */
export const MARKET_EVENT_HEX: Record<MarketEventKind, string> = { shortage: '#fb923c', glut: '#2dd4bf', boom: '#a78bfa' };

function untilText(ms: number, nowMs: number): string {
  return formatCountdown((ms - nowMs) / 1000);
}

/** <summary>An event's life in a few words, such as "At peak · eases in 6h 10m".</summary> */
export function marketEventPhaseText(mark: MarketEventMark, nowMs: number): string {
  const timeline = marketEventTimeline(mark, nowMs);
  if (timeline.phase === 'building') return `Building · peaks in ${untilText(timeline.peakStartMs, nowMs)}`;
  if (timeline.phase === 'peak') return `At peak · eases in ${untilText(timeline.peakEndMs, nowMs)}`;
  return `Easing · ends in ${untilText(timeline.endMs, nowMs)}`;
}

/** <summary>What a link to an event offers, such as "Nearest supplier: Vale · 3 jumps · 96% of base".</summary> */
export function marketEventLinkText(link: MarketEventLink | null, linkName: string | null, kind: MarketEventKind): string {
  const role = kind === 'glut' ? 'buyer' : 'supplier';
  if (!link || !linkName) return `No known ${role} yet. Chart more markets nearby.`;
  const jumps = link.jumps === 1 ? '1 jump' : `${link.jumps} jumps`;
  return `Nearest ${role}: ${linkName} · ${jumps} · ${Math.round(link.priceRatio * 100)}% of base`;
}

/** <summary>A short note on the player's part in an event for lists, such as "Relief 40%" or "Ended by you", or null before they have traded towards it.</summary> */
export function marketEventReliefText(mark: MarketEventMark): string | null {
  if (!mark.relief) return null;
  if (mark.relief.relievedAt !== null) return 'Ended by you · fading';
  return `Relief ${Math.min(99, Math.floor((mark.relief.units / Math.max(1, mark.relief.needed)) * 100))}%`;
}
