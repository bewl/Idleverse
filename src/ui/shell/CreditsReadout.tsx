import { useResourceRates } from '@/game/hooks/useResourceRates';
import { useGameStore } from '@/stores/gameStore';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { cx, formatRate } from '@/ui/primitives';

export function CreditsReadout({ compact }: { compact: boolean }) {
  const credits = useGameStore(s => s.state.resources['credits'] ?? 0);
  const rate = useResourceRates()['credits'] ?? 0;
  return (
    <div className="flex min-w-0 items-baseline gap-2" aria-label="Credits">
      <span className="font-num text-ui-sm font-semibold tabular-nums text-amber-200">{formatCredits(credits)}</span>
      {!compact && Math.abs(rate) >= 0.005 && (
        <span className={cx('font-num text-ui-xs tabular-nums', rate > 0 ? 'text-emerald-300' : 'text-red-300')}>{formatRate(rate)}</span>
      )}
    </div>
  );
}
