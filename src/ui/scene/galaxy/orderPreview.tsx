import type { ReactNode } from 'react';
import type { SystemSecurity } from '@/types/galaxy.types';
import { cx, formatCountdown } from '@/ui/primitives';
import { PAYOFF_LABEL, payoffText, routeRisk, type OrderPayoff } from '@/ui/scene/galaxy/orderFormat';

/** <summary>One labelled line in an order preview.</summary> */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="font-ui text-ui-xs text-ink-subtle">{label}</span>
      <span className="text-right font-ui text-ui-sm text-ink">{children}</span>
    </div>
  );
}

/**
 * <summary>The facts box shared by every order preview: the fleet, the trip or "Right here", a warning for dangerous space, and the payoff.</summary>
 * <param name="hops">Jumps on the trip; zero means the work happens where the fleet is.</param>
 */
export function OrderFacts({ fleetName, hops, travelSeconds, legSecurity, payoff, className }: {
  fleetName: string | null;
  hops: number;
  travelSeconds: number;
  legSecurity: SystemSecurity[];
  payoff: OrderPayoff;
  className?: string;
}) {
  const risk = routeRisk(legSecurity);
  const pay = payoffText(payoff);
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
      {pay && payoff && (
        <Fact label={PAYOFF_LABEL[payoff.unit]}><span className="font-num text-emerald-300">{payoff.unit === 'isk-hour' ? `about ${pay}` : pay}</span></Fact>
      )}
    </div>
  );
}
