import { useResourceRates } from '@/game/hooks/useResourceRates';
import { useGameStore } from '@/stores/gameStore';
import { computeNetWorth, netWorthPerSecond } from '@/game/selectors/hq';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { cx, formatRate } from '@/ui/primitives';

/** <summary>The headline number: net worth, how fast it is growing, and the ISK in the bank on hover.</summary> */
export function NetWorthReadout({ compact }: { compact: boolean }) {
  const netWorth = useGameStore(s => computeNetWorth(s.state));
  const credits = useGameStore(s => s.state.resources.credits ?? 0);
  const rates = useResourceRates();
  const rate = useGameStore(s => netWorthPerSecond(s.state, rates));
  const showRate = Math.abs(rate) >= 0.005;
  return (
    <div
      className="flex min-w-0 items-baseline gap-2"
      title={`${formatCredits(credits)} in the bank`}
      aria-label={`Net worth ${formatCredits(netWorth)}${showRate ? `, ${formatRate(rate)}` : ''}, ${formatCredits(credits)} in the bank`}
    >
      {!compact && <span className="font-ui text-ui-xs text-ink-muted">Net worth</span>}
      <span className="whitespace-nowrap font-num text-ui-base font-semibold tabular-nums text-amber-200 sm:text-[17px]">{formatCredits(netWorth)}</span>
      {showRate && (
        <span className={cx('whitespace-nowrap font-num text-ui-xs tabular-nums', rate > 0 ? 'text-emerald-300' : 'text-red-300')}>{formatRate(rate)}</span>
      )}
    </div>
  );
}
