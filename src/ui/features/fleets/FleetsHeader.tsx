import type { FleetOverview } from '@/game/selectors/fleets';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { useUiStore } from '@/stores/uiStore';
import { useRateHistory } from '@/ui/hooks/useRateHistory';
import { ActionButton, CloseIcon, IconButton, Sparkline, cx } from '@/ui/primitives';

interface FleetsHeaderProps {
  overview: FleetOverview;
  strongestName: string | null;
}

function FleetIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
      <path d="M3 12 9 7h9l3 5-3 5H9z" />
      <path d="M9 7v10" />
    </svg>
  );
}

function trendText(values: number[]): { text: string; tone: string } {
  if (values.length < 2) return { text: 'mining output', tone: 'text-ink-subtle' };
  const first = values[0];
  const last = values[values.length - 1];
  if (first <= 0) return { text: last > 0 ? 'output started' : 'no miners working', tone: 'text-ink-subtle' };
  const change = (last - first) / first;
  if (Math.abs(change) < 0.01) return { text: 'steady', tone: 'text-ink-subtle' };
  return {
    text: `${change > 0 ? '+' : '−'}${Math.round(Math.abs(change) * 100)}% recently`,
    tone: change > 0 ? 'text-emerald-300' : 'text-amber-300',
  };
}

function StatCell({ label, children, meta, metaTone = 'text-ink-subtle', last = false }: { label: string; children: React.ReactNode; meta: string; metaTone?: string; last?: boolean }) {
  return (
    <div className={cx('min-w-0 px-4 py-2 sm:px-5 sm:py-3', !last && 'border-r border-surface-600/40')}>
      <dt className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-muted">{label}</dt>
      <dd className="mt-1 flex items-end gap-2.5">{children}</dd>
      <dd className={cx('mt-0.5 hidden truncate font-ui text-ui-xs sm:block', metaTone)}>{meta}</dd>
    </div>
  );
}

/** <summary>Fleets panel title bar plus the corp-wide fleet stats strip.</summary> */
export function FleetsHeader({ overview, strongestName }: FleetsHeaderProps) {
  const closeDock = useUiStore(s => s.closeDock);
  const goBack = useUiStore(s => s.goBack);
  const canGoBack = useUiStore(s => s.navigationHistory.length > 0);
  const oreHistory = useRateHistory('fleets:ore', Math.round(overview.oreRate * 100) / 100);
  const trend = trendText(oreHistory);
  const holdFraction = overview.holdCapacity > 0 ? overview.holdUsed / overview.holdCapacity : null;
  const summaryParts = [
    `${overview.fleetCount} of ${overview.maxFleets} fleets`,
    `${overview.shipCount} ships`,
    overview.workingCount > 0 ? `${overview.workingCount} working` : null,
    overview.transitCount > 0 ? `${overview.transitCount} in transit` : null,
    overview.reserveShipCount > 0 ? `${overview.reserveShipCount} in reserve` : null,
  ].filter(Boolean);

  return (
    <>
      <header className="relative flex shrink-0 items-center gap-3.5 overflow-hidden border-b border-surface-600/40 px-5 py-4">
        <svg aria-hidden="true" width="260" height="80" viewBox="0 0 260 80" className="pointer-events-none absolute -top-1.5 right-16 text-cyan-400 opacity-15">
          <path d="M10 40 60 20h120l50 14 20 6-20 6-50 14H60z" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M60 20v40M120 20v40M180 26v28" stroke="currentColor" strokeWidth=".8" />
        </svg>
        <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-300">
          <FleetIcon />
        </span>
        <div className="relative min-w-0 flex-1">
          <h1 className="font-ui text-ui-2xl font-semibold tracking-tight text-ink-strong">Fleets</h1>
          <p className="truncate font-ui text-ui-sm text-ink-muted">{summaryParts.join(' · ')}</p>
        </div>
        <div className="relative flex items-center gap-2">
          {canGoBack && (
            <ActionButton size="sm" tone="ghost" onClick={goBack}>
              Back
            </ActionButton>
          )}
          <IconButton label="Close Fleets" onClick={closeDock}>
            <CloseIcon />
          </IconButton>
        </div>
      </header>

      <dl className="grid shrink-0 grid-cols-2 border-b border-surface-600/40 sm:grid-cols-4">
        <StatCell label="Ore yield" meta={trend.text} metaTone={trend.tone}>
          <span className="font-num text-ui-xl font-semibold text-ink-strong">
            {overview.oreRate.toFixed(overview.oreRate >= 100 ? 0 : 1)}
            <span className="text-ui-sm text-ink-muted">/s</span>
          </span>
          <Sparkline values={oreHistory} label="Ore yield over the last few minutes" />
        </StatCell>
        <StatCell
          label="Holds"
          meta={overview.holdCapacity > 0 ? `${formatResourceAmount(overview.holdUsed, 0)} of ${formatResourceAmount(overview.holdCapacity, 0)} m³` : 'no cargo capacity'}
          metaTone={holdFraction !== null && holdFraction >= 0.9 ? 'text-amber-300' : 'text-ink-subtle'}
        >
          <span className="font-num text-ui-xl font-semibold text-ink-strong">{holdFraction === null ? '—' : `${Math.round(holdFraction * 100)}%`}</span>
        </StatCell>
        <StatCell label="Combat rating" meta={strongestName ? `top: ${strongestName}` : 'no armed fleets'}>
          <span className="font-num text-ui-xl font-semibold text-ink-strong">{Math.round(overview.combatRating).toLocaleString()}</span>
        </StatCell>
        <StatCell label="Payroll" meta="pilot wages per day" last>
          <span className="font-num text-ui-xl font-semibold text-ink-strong">{overview.payrollPerDay > 0 ? formatCredits(overview.payrollPerDay) : 'None'}</span>
        </StatCell>
      </dl>
    </>
  );
}
