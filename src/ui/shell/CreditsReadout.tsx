import { useEffect, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore, type SaleReceipt } from '@/stores/uiStore';
import { computeNetWorth } from '@/game/selectors/hq';
import { formatCredits } from '@/game/resources/resourceRegistry';

const SALE_POP_MS = 2600;
const FULL_DIGITS_BELOW = 1_000_000_000;

function cashText(credits: number, compact: boolean): string {
  return compact || credits >= FULL_DIGITS_BELOW ? formatCredits(credits) : `${Math.floor(credits).toLocaleString()} mk`;
}

/** <summary>The headline number: the marks the corporation can spend, in full digits where there is room so every sale and purchase shows, with net worth on hover.</summary> */
export function CreditsReadout({ compact }: { compact: boolean }) {
  const credits = useGameStore(s => s.state.resources.credits ?? 0);
  const netWorth = useGameStore(s => computeNetWorth(s.state));
  const lastSale = useUiStore(s => s.lastSale);
  const [shownSale, setShownSale] = useState<SaleReceipt | null>(null);
  useEffect(() => {
    if (!lastSale || Date.now() - lastSale.at > SALE_POP_MS) return;
    setShownSale(lastSale);
    const timer = window.setTimeout(() => setShownSale(null), SALE_POP_MS);
    return () => window.clearTimeout(timer);
  }, [lastSale]);
  return (
    <div
      className="relative flex min-w-0 items-baseline gap-2"
      title={`Net worth ${formatCredits(netWorth)}`}
      aria-label={`Cash ${cashText(credits, compact)}, net worth ${formatCredits(netWorth)}`}
    >
      {!compact && <span className="font-ui text-ui-xs text-ink-muted">Cash</span>}
      <span className="whitespace-nowrap font-num text-ui-base font-semibold tabular-nums text-amber-200 sm:text-[17px]">{cashText(credits, compact)}</span>
      {shownSale && (
        <span
          key={`${shownSale.id}-${shownSale.isk}`}
          role="status"
          className="sale-pop pointer-events-none absolute left-0 top-full mt-1 whitespace-nowrap rounded-md border border-emerald-400/30 bg-surface-950/90 px-2 py-0.5 font-num text-ui-xs font-semibold tabular-nums text-emerald-300"
        >
          +{formatCredits(shownSale.isk)}
        </span>
      )}
    </div>
  );
}
