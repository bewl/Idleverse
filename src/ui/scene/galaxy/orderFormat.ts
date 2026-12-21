import type { LeadPayoffUnit } from '@/game/selectors/leads';
import type { SystemSecurity } from '@/types/galaxy.types';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { formatCountdown } from '@/ui/primitives';

/** <summary>What an order earns or moves, in the unit it is measured in.</summary> */
export type OrderPayoff = { amount: number; unit: LeadPayoffUnit } | null;

/** <summary>The label shown beside each kind of payoff.</summary> */
export const PAYOFF_LABEL: Record<LeadPayoffUnit, string> = {
  'isk-hour': 'Profit',
  'ore-hour': 'Ore',
  cargo: 'Cargo',
};

/**
 * <summary>A short readable payoff, such as "1.2M ISK/h", "20.7K/h" or "340 m³".</summary>
 * <returns>The text, or null when there is no payoff.</returns>
 */
export function payoffText(payoff: OrderPayoff): string | null {
  if (!payoff) return null;
  if (payoff.unit === 'isk-hour') return `${formatCredits(Math.round(payoff.amount))}/h`;
  if (payoff.unit === 'ore-hour') return `${formatResourceAmount(Math.round(payoff.amount), 0)}/h`;
  return `${formatResourceAmount(Math.round(payoff.amount), 0)} m³`;
}

/**
 * <summary>A warning for a route that passes through dangerous space.</summary>
 * <returns>The worst security on the route as text and colour, or null for a high-sec route.</returns>
 */
export function routeRisk(legSecurity: SystemSecurity[]): { text: string; className: string } | null {
  if (legSecurity.includes('nullsec')) return { text: 'Passes through null-sec', className: 'text-rose-300' };
  if (legSecurity.includes('lowsec')) return { text: 'Passes through low-sec', className: 'text-amber-200' };
  return null;
}

/** <summary>A short trip summary, such as "2 jumps · 1m 40s".</summary> */
export function tripText(hops: number, travelSeconds: number): string {
  return `${hops} ${hops === 1 ? 'jump' : 'jumps'} · ${formatCountdown(travelSeconds)}`;
}
