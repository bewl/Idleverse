import { SPACE_NAME } from '@/game/words';
import type { ReactNode } from 'react';
import type { FleetHaulChoice, HaulChoices } from '@/game/selectors/freight';
import { worstSecurity } from '@/game/selectors/fleetJobs';
import type { SystemSecurity } from '@/types/galaxy.types';
import { cx, formatCountdown } from '@/ui/primitives';
import { isk, percent, signedIsk } from '@/ui/scene/galaxy/iskText';

const SECURITY_NAME: Record<string, string> = SPACE_NAME;

/** <summary>A label with its value on the right, for a stack of figures.</summary> */
export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-surface-700/60 py-1">
      <span className="font-ui text-ui-xs text-ink-muted">{label}</span>
      <span className="flex items-baseline gap-1.5 text-right">
        {sub && <span className="font-num text-ui-2xs text-ink-subtle">{sub}</span>}
        <span className={cx('font-num text-ui-xs', toneClass(tone))}>{value}</span>
      </span>
    </div>
  );
}

function toneClass(tone?: 'good' | 'bad'): string {
  return tone === 'good' ? 'text-emerald-300' : tone === 'bad' ? 'text-rose-300' : 'text-ink-strong';
}

function worstName(legs: SystemSecurity[]): string {
  const worst = worstSecurity(legs);
  return worst ? SECURITY_NAME[worst] : '—';
}

function profitCell(profit: number, cost: number): ReactNode {
  return (
    <span className={toneClass(profit >= 0 ? 'good' : 'bad')}>
      {profit >= 0 ? '▲' : '▼'} {signedIsk(profit)}{cost > 0 ? ` (${percent(profit / cost)})` : ''}
    </span>
  );
}

/**
 * <summary>A side-by-side table of the two ways to move goods: one of the corporation's fleets, or a paid courier.</summary>
 * <param name="fleet">The fleet compared; null when there is none.</param>
 * <param name="goodsCost">What the goods cost so far.</param>
 * <param name="saleValue">What they would sell for at the destination now.</param>
 */
export function HaulCompare({ choices, fleet, goodsCost, saleValue }: { choices: HaulChoices; fleet: FleetHaulChoice | null; goodsCost: number; saleValue: number }) {
  const plan = fleet?.plan ?? null;
  const { courier } = choices;
  const rows: Array<[string, ReactNode, ReactNode]> = [
    ['Freight', plan ? '0' : '—', courier ? `${isk(courier.fee)} (${Math.round(courier.rate * 100)}%)` : '—'],
    ['Time', plan ? formatCountdown(plan.seconds) : '—', courier ? formatCountdown(courier.seconds) : '—'],
    ['Trips', plan ? String(plan.trips) : '—', courier ? '1' : '—'],
    ['Jumps with cargo', plan ? `${plan.route.hops} · ${worstName(plan.route.legSecurity)}` : '—', courier ? `${courier.route.hops} · ${worstName(courier.route.legSecurity)}` : '—'],
    ['Pirates can take', plan ? (worstSecurity(plan.route.legSecurity) === 'highsec' ? 'None' : 'Part of it') : '—', courier ? 'None' : '—'],
    ['Profit if sold there', plan ? profitCell(saleValue - goodsCost, goodsCost) : '—', courier ? profitCell(saleValue - goodsCost - courier.fee, goodsCost + courier.fee) : '—'],
  ];
  return (
    <table className="w-full table-fixed border-collapse font-ui text-ui-xs">
      <thead>
        <tr className="text-ui-xs text-ink-subtle">
          <th scope="col" className="w-[32%] pb-1 text-left font-semibold"><span className="sr-only">Property</span></th>
          <th scope="col" className="break-words pb-1 pr-2 text-right align-bottom font-semibold">{fleet?.name ?? 'Your fleet'}</th>
          <th scope="col" className="pb-1 text-right align-bottom font-semibold">Courier</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, own, paid]) => (
          <tr key={label} className="border-t border-surface-700/60">
            <th scope="row" className="py-1 pr-2 text-left font-normal text-ink-muted">{label}</th>
            <td className="py-1 pr-2 text-right font-num text-ink-strong">{own}</td>
            <td className="py-1 text-right font-num text-ink-strong">{paid}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
