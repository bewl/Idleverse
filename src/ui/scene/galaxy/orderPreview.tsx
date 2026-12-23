import type { ReactNode } from 'react';
import type { LeadFact } from '@/game/selectors/leads';
import type { SystemSecurity } from '@/types/galaxy.types';
import { cx, formatCountdown } from '@/ui/primitives';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { PAYOFF_LABEL, payoffFact, routeRisk, type OrderPayoff } from '@/ui/scene/galaxy/orderFormat';

/** <summary>A fact's label. One with an explanation is underlined and shows it when pointed at, focused or tapped.</summary> */
export function FactLabel({ label, about }: { label: string; about?: string }) {
  if (!about) return <>{label}</>;
  return (
    <span className="group relative inline-block">
      <button type="button" className="cursor-help text-left underline decoration-dotted underline-offset-4 hover:text-ink focus-visible:text-ink">{label}</button>
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 hidden w-60 rounded-lg border border-surface-500/70 bg-surface-900 px-3 py-2 text-left font-ui text-ui-xs leading-relaxed text-ink shadow-xl group-focus-within:block group-hover:block">{about}</span>
    </span>
  );
}

/** <summary>One labelled line in an order preview.</summary> */
export function Fact({ label, about, children }: { label: string; about?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="font-ui text-ui-xs text-ink-subtle"><FactLabel label={label} about={about} /></span>
      <span className="text-right font-ui text-ui-sm text-ink">{children}</span>
    </div>
  );
}

/**
 * <summary>The facts box shared by every order preview: the fleet, the trip or "Right here", a warning for dangerous space, what each run spends up front, and the payoff.</summary>
 * <param name="hops">Jumps on the trip; zero means the work happens where the fleet is.</param>
 * <param name="more">More facts, listed after the trip.</param>
 * <param name="upfront">marks each run spends on cargo before it sells; left out or 0 when the order spends nothing up front.</param>
 */
export function OrderFacts({ fleetName, hops, travelSeconds, legSecurity, payoff, upfront, more = [], className }: {
  fleetName: string | null;
  upfront?: number;
  more?: readonly LeadFact[];
  hops: number;
  travelSeconds: number;
  legSecurity: SystemSecurity[];
  payoff: OrderPayoff;
  className?: string;
}) {
  const risk = routeRisk(legSecurity);
  const pay = payoffFact(payoff);
  return (
    <div className={cx('flex flex-col gap-1.5 rounded-xl border border-surface-600/60 bg-surface-950/40 px-3 py-2.5', className)}>
      {fleetName && <Fact label="Fleet">{fleetName}</Fact>}
      {hops > 0 ? (
        <Fact label="Route">
          <span className="font-num">{hops}</span> {hops === 1 ? 'jump' : 'jumps'} · <span className="font-num">{formatCountdown(travelSeconds)}</span>
        </Fact>
      ) : (
        <Fact label="Route">Right here</Fact>
      )}
      {risk && <p className={cx('text-right font-ui text-ui-xs', risk.className)}>{risk.text}</p>}
      {more.map(fact => <Fact key={fact.label} label={fact.label} about={fact.about}><span className="font-num">{fact.value}</span></Fact>)}
      {upfront != null && upfront > 0 && (
        <Fact label="Each run buys"><span className="font-num">{formatCredits(Math.round(upfront))}</span> of cargo</Fact>
      )}
      {pay && payoff && (
        <Fact label={PAYOFF_LABEL[payoff.unit]}><span className="font-num text-emerald-300">{pay}</span></Fact>
      )}
    </div>
  );
}
