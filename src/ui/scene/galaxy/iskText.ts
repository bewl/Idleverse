import { compactNumber } from '@/ui/primitives/compare';

/** <summary>An marks amount kept short: two decimals below 10, whole numbers below 1,000, then K and M.</summary> */
export function isk(value: number): string {
  if (Math.abs(value) < 10) return Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (Math.abs(value) < 1000) return value.toFixed(0);
  return compactNumber(value);
}

/** <summary>An marks amount with a plus or minus sign.</summary> */
export function signedIsk(value: number): string {
  return `${value >= 0 ? '+' : '−'}${isk(Math.abs(value))}`;
}

/** <summary>A share as a signed whole percentage; "0%" when it rounds to nothing.</summary> */
export function percent(share: number): string {
  const rounded = Math.round(Math.abs(share) * 100);
  if (rounded === 0) return '0%';
  return `${share >= 0 ? '+' : '−'}${rounded}%`;
}
