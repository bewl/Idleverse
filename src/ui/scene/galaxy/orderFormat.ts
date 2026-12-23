import { SPACE_NAME } from '@/game/words';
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
  isk: 'Earns',
  'isk-run-saved': 'Saves',
  find: 'Worth on average',
};

/**
 * <summary>A short readable payoff, such as "1.2M mk/h", "20.7K/h", "340 m³", "+4.1K mk" or "10.7K mk a run".</summary>
 * <returns>The text, or null when there is no payoff.</returns>
 */
export function payoffText(payoff: OrderPayoff): string | null {
  if (!payoff) return null;
  if (payoff.unit === 'isk-hour') return `${formatCredits(Math.round(payoff.amount))}/h`;
  if (payoff.unit === 'isk') return `+${formatCredits(Math.round(payoff.amount))}`;
  if (payoff.unit === 'isk-run-saved') return `${formatCredits(Math.round(payoff.amount))} a run`;
  if (payoff.unit === 'find') return `avg ${formatCredits(Math.round(payoff.amount))}`;
  if (payoff.unit === 'ore-hour') return `${formatResourceAmount(Math.round(payoff.amount), 0)}/h`;
  return `${formatResourceAmount(Math.round(payoff.amount), 0)} m³`;
}

/** <summary>A payoff beside its own label, where "Worth on average" already says it is an average.</summary> */
export function payoffFact(payoff: OrderPayoff): string | null {
  if (payoff?.unit === 'find') return formatCredits(Math.round(payoff.amount));
  const text = payoffText(payoff);
  return payoff?.unit === 'isk-hour' ? `about ${text}` : text;
}

/**
 * <summary>A warning for a route that passes through dangerous space.</summary>
 * <returns>The worst security on the route as text and colour, or null for a Lit route.</returns>
 */
export function routeRisk(legSecurity: SystemSecurity[]): { text: string; className: string } | null {
  if (legSecurity.includes('nullsec')) return { text: `Passes through ${SPACE_NAME.nullsec}`, className: 'text-rose-300' };
  if (legSecurity.includes('lowsec')) return { text: `Passes through ${SPACE_NAME.lowsec}`, className: 'text-amber-200' };
  return null;
}

/** <summary>A short trip summary, such as "2 jumps · 1m 40s".</summary> */
export function tripText(hops: number, travelSeconds: number): string {
  return `${hops} ${hops === 1 ? 'jump' : 'jumps'} · ${formatCountdown(travelSeconds)}`;
}

/** <summary>The shortest payoff text, for map labels and buttons: "8.6 ore/s", "570/h", "+12K", "avg 1.2K mk" or "340 m³".</summary> */
export function shortPayoffText(payoff: OrderPayoff): string | null {
  if (!payoff) return null;
  if (payoff.unit === 'ore-hour') return `${(payoff.amount / 3600).toFixed(1)} ore/s`;
  return payoffText(payoff);
}
