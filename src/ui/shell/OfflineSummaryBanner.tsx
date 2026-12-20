import { useGameStore } from '@/stores/gameStore';
import { formatResourceAmount, RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';

function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function OfflineSummaryBanner() {
  const summary = useGameStore(s => s.offlineSummary);
  const dismiss = useGameStore(s => s.dismissOfflineSummary);

  if (!summary) return null;

  const gains = Object.entries(summary.resourcesGained).sort((left, right) => right[1] - left[1]);
  const shownGains = gains.slice(0, 4);

  return (
    <div className="shell-panel absolute left-1/2 top-3 z-[60] flex w-[min(40rem,calc(100%-1.5rem))] -translate-x-1/2 items-start gap-4 p-4" role="status">
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-violet-200">
          Welcome back: {formatElapsed(summary.elapsedSeconds)} of progress applied{summary.wasCapped ? ' (capped at 24h)' : ''}
        </h2>
        {shownGains.length > 0 && (
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            Gained {shownGains.map(([id, amount]) => `${formatResourceAmount(amount, 1)} ${RESOURCE_REGISTRY[id]?.name ?? id}`).join(', ')}
            {gains.length > shownGains.length ? ` and ${gains.length - shownGains.length} more` : ''}.
          </p>
        )}
        {summary.skillsAdvanced.length > 0 && (
          <p className="mt-1 text-xs text-slate-300">
            {summary.skillsAdvanced.length} skill level{summary.skillsAdvanced.length === 1 ? '' : 's'} trained.
          </p>
        )}
      </div>
      <button
        type="button"
        className="min-h-[36px] shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-3 text-xs font-semibold text-slate-200 hover:border-slate-400"
        onClick={dismiss}
      >
        Dismiss
      </button>
    </div>
  );
}
