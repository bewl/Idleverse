import { useGameStore } from '@/stores/gameStore';
import { formatResourceAmount, RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { ActionButton, Panel } from '@/ui/primitives';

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
    <Panel as="div" padded role="status" className="absolute left-1/2 top-3 z-[60] flex w-[min(40rem,calc(100%-1.5rem))] -translate-x-1/2 items-start gap-4">
      <div className="min-w-0 flex-1">
        <h2 className="font-ui text-ui-sm font-semibold text-violet-200">
          Welcome back: {formatElapsed(summary.elapsedSeconds)} of progress applied{summary.wasCapped ? ' (capped at 24h)' : ''}
        </h2>
        {shownGains.length > 0 && (
          <p className="mt-1 font-ui text-ui-xs text-ink-muted">
            Gained {shownGains.map(([id, amount]) => `${formatResourceAmount(amount, 1)} ${RESOURCE_REGISTRY[id]?.name ?? id}`).join(', ')}
            {gains.length > shownGains.length ? ` and ${gains.length - shownGains.length} more` : ''}.
          </p>
        )}
        {summary.skillsAdvanced.length > 0 && (
          <p className="mt-1 font-ui text-ui-xs text-ink-muted">
            {summary.skillsAdvanced.length} skill level{summary.skillsAdvanced.length === 1 ? '' : 's'} trained.
          </p>
        )}
      </div>
      <ActionButton size="sm" onClick={dismiss}>
        Dismiss
      </ActionButton>
    </Panel>
  );
}
