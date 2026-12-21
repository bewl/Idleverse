import type { FleetOverview } from '@/game/selectors/fleets';
import { useUiStore } from '@/stores/uiStore';
import { ActionButton, CloseIcon, IconButton } from '@/ui/primitives';

interface FleetsHeaderProps {
  overview: FleetOverview;
}

function oreText(rate: number): string {
  return rate.toFixed(rate >= 100 ? 0 : 1);
}

/** <summary>Command panel title bar with one summary line: fleets, ships and total ore output.</summary> */
export function FleetsHeader({ overview }: FleetsHeaderProps) {
  const closeDock = useUiStore(s => s.closeDock);
  const goBack = useUiStore(s => s.goBack);
  const canGoBack = useUiStore(s => s.navigationHistory.length > 0);

  return (
    <header className="flex shrink-0 items-center gap-3 px-5 pb-3 pt-4">
      <div className="min-w-0 flex-1">
        <h1 className="font-ui text-ui-2xl font-semibold tracking-tight text-ink-strong">Command</h1>
        <p className="truncate font-ui text-ui-sm text-ink-muted">
          <span className="font-num">{overview.fleetCount}</span> {overview.fleetCount === 1 ? 'fleet' : 'fleets'}
          {' · '}
          <span className="font-num">{overview.shipCount}</span> {overview.shipCount === 1 ? 'ship' : 'ships'}
          {overview.oreRate > 0 && (
            <>
              {' · ore '}
              <span className="font-num text-ink">{oreText(overview.oreRate)}/s</span>
            </>
          )}
        </p>
      </div>
      {canGoBack && (
        <ActionButton size="sm" tone="ghost" onClick={goBack}>
          Back
        </ActionButton>
      )}
      <IconButton label="Close Command" onClick={closeDock}>
        <CloseIcon />
      </IconButton>
    </header>
  );
}
