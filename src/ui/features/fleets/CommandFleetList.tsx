import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { FleetHullCount, FleetSummary } from '@/game/selectors/fleets';
import { selectFleetPrimaryAction, type FleetPrimaryAction } from '@/game/selectors/fleetActions';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { FleetFormation } from '@/ui/features/fleets/FleetFormation';
import { AssignHull } from '@/ui/features/fleets/AssignHull';
import { FLEET_STATE_STATUS } from '@/ui/features/fleets/fleetsView';
import type { FleetSetupTab } from '@/ui/features/fleets/setup/FleetSetup';
import { useHoldEta } from '@/ui/hooks/useHoldEta';
import { ActionButton, HullArt, Meter, StatusDot, cx, formatCountdown, formatRate, hullLabel, timerProgress, useNow, type Status } from '@/ui/primitives';

interface CommandFleetListProps {
  summaries: FleetSummary[];
  activityById: Record<string, string>;
  selectedId: string | null;
  onSelect: (fleetId: string) => void;
  onOpenSetup: (fleetId: string, tab: FleetSetupTab) => void;
}

function glyphStatus(summary: FleetSummary): Status {
  return summary.stall ? 'pending' : FLEET_STATE_STATUS[summary.state];
}

function StallNote({ summary }: { summary: FleetSummary }) {
  if (!summary.stall) return null;
  const text = summary.stall === 'hold-full'
    ? 'Stopped: the hold is full. Haul the ore to HQ and mining resumes.'
    : summary.stall === 'no-pilot'
      ? 'Stopped: none of the miners has a pilot.'
      : <>Stopped: the belt is mined out. It grows back in <span className="font-num">{formatCountdown(Math.max(0, ((summary.stallEndsAt ?? Date.now()) - Date.now()) / 1000))}</span>, or send the miners to another belt.</>;
  return <p role="status" className="font-ui text-ui-xs text-amber-300">{text}</p>;
}

function useRunAction(onOpenSetup: CommandFleetListProps['onOpenSetup']) {
  const haulFleetToHQ = useGameStore(s => s.haulFleetToHQ);
  const dispatchHaulers = useGameStore(s => s.dispatchHaulingWingToHQ);
  const navigate = useUiStore(s => s.navigate);
  const inspect = useUiStore(s => s.inspect);
  return (summary: FleetSummary, action: FleetPrimaryAction) => {
    if (action.kind === 'haul') haulFleetToHQ(summary.id);
    else if (action.kind === 'dispatch-haulers') dispatchHaulers(summary.id);
    else if (action.kind === 'orders') onOpenSetup(summary.id, 'orders');
    else {
      navigate('starmap');
      inspect({ kind: 'fleet', id: summary.id, systemId: summary.systemId });
    }
  };
}

interface Progress {
  label: string;
  value: string;
  fraction: number;
  status: Status;
}

function useFleetProgress(summary: FleetSummary): Progress | null {
  const now = useNow();
  const eta = useHoldEta(`hold:${summary.id}`, summary.holdUsed, summary.holdCapacity);
  const { transit } = summary;
  if (transit && transit.endsAt !== null && transit.durationSeconds !== null) {
    const { remaining, fraction } = timerProgress(transit.endsAt, transit.durationSeconds, now);
    return { label: `Jump ${transit.leg} of ${transit.legs}`, value: formatCountdown(remaining), fraction, status: 'pending' };
  }
  if (summary.holdFraction === null) return null;
  const full = summary.holdFraction >= 1;
  const etaText = full ? ' · full' : eta !== null && eta > 0 ? ` · full in ${formatCountdown(eta)}` : '';
  return {
    label: 'Hold',
    value: `${Math.round(summary.holdFraction * 100)}%${etaText}`,
    fraction: summary.holdFraction,
    status: summary.holdFraction >= 0.9 ? 'pending' : 'active',
  };
}

function ExpandedFleetCard({ summary, activity, onOpenSetup }: { summary: FleetSummary; activity: string; onOpenSetup: CommandFleetListProps['onOpenSetup'] }) {
  const state = useGameStore(s => s.state);
  const action = selectFleetPrimaryAction(state, summary);
  const runAction = useRunAction(onOpenSetup);
  const progress = useFleetProgress(summary);
  const isOrders = action.kind === 'orders';
  return (
    <article aria-label={summary.name} className="shrink-0 overflow-hidden rounded-xl border border-cyan-400/40 bg-[#0a1322]">
      <div className={cx('fleet-stage w-full', summary.hulls.length === 0 ? 'h-[68px]' : 'aspect-[506/178] max-h-[240px]')}>
        <FleetFormation hulls={summary.hulls} />
        <div className="fleet-stage-shade" />
        <div className="absolute inset-x-0 top-0 px-4 pt-3 font-ui">
          <h2 className="flex max-w-[60%] items-center gap-2.5 text-ui-xl font-bold text-ink-strong">
            <StatusDot status={glyphStatus(summary)} />
            <span className="truncate">{summary.name}</span>
          </h2>
          <p className="mt-0.5 max-w-[60%] truncate text-ui-sm text-ink-muted">
            {activity || 'Waiting for orders'}
            {summary.oreRate > 0 && <span className="font-num text-emerald-300"> · {formatRate(summary.oreRate).replace('+', '')}</span>}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2.5 px-4 pb-3.5 pt-3">
        <StallNote summary={summary} />
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-ui text-ui-sm text-ink-muted">
          {summary.hulls.length === 0 && <span>No ships yet</span>}
          {summary.hulls.map(({ shipClass, count }) => (
            <span key={shipClass}>{hullLabel(shipClass)} <span className="font-num text-ink-strong">×{count}</span></span>
          ))}
          {progress && <span className="ml-auto">{progress.label} <span className="ml-1 font-num text-ink-strong">{progress.value}</span></span>}
        </div>
        {progress && <Meter value={progress.fraction} label={`${summary.name}: ${progress.label}`} valueText={progress.value} status={progress.status} size="md" />}
        <div className="flex flex-wrap gap-2 pt-1">
          <ActionButton tone="solid" size="lg" onClick={() => runAction(summary, action)}>
            {isOrders && summary.state !== 'idle' ? 'Change orders' : action.label}
          </ActionButton>
          {!isOrders && <ActionButton tone="quiet" size="lg" onClick={() => onOpenSetup(summary.id, 'orders')}>Change orders</ActionButton>}
          <ActionButton tone="ghost" size="lg" onClick={() => onOpenSetup(summary.id, 'wings')}>Fleet setup</ActionButton>
        </div>
      </div>
    </article>
  );
}

function RowArt({ hulls }: { hulls: FleetHullCount[] }) {
  const [lead, second] = hulls;
  return (
    <span aria-hidden="true" className="relative hidden h-[62px] w-[104px] shrink-0 sm:block">
      {second && <HullArt shipClass={second.shipClass} width={46} className="absolute left-[56px] top-px opacity-60" />}
      {lead && <HullArt shipClass={lead.shipClass} width={62} className={cx('absolute', second ? 'left-0.5 top-[9px]' : 'left-5 top-1')} />}
    </span>
  );
}

function slimStatus(summary: FleetSummary, activity: string): string {
  if (summary.stall === 'hold-full') return 'Stopped: hold full';
  if (summary.stall === 'mined-out') return 'Stopped: belt mined out';
  if (summary.stall === 'no-pilot') return 'Stopped: no pilot';
  return activity || 'Waiting for orders';
}

function SlimFleetRow({ summary, activity, onSelect, onOpenSetup }: { summary: FleetSummary; activity: string; onSelect: () => void; onOpenSetup: CommandFleetListProps['onOpenSetup'] }) {
  const state = useGameStore(s => s.state);
  const action = selectFleetPrimaryAction(state, summary);
  const runAction = useRunAction(onOpenSetup);
  const progress = useFleetProgress(summary);
  const showProgress = progress !== null && (summary.transit !== null || progress.fraction > 0);
  return (
    <article aria-label={summary.name} className="flex min-h-[70px] shrink-0 items-center gap-2.5 rounded-xl bg-slate-400/[0.055] pl-1.5 pr-3 transition-colors hover:bg-slate-400/10">
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400"
      >
        <RowArt hulls={summary.hulls} />
        <span className="block min-w-0 flex-1 pl-1.5 sm:pl-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-ui-base font-semibold text-ink-strong">{summary.name}</span>
            <span className="shrink-0 text-ui-xs text-ink-subtle"><span className="font-num">{summary.shipCount}</span> {summary.shipCount === 1 ? 'ship' : 'ships'}</span>
          </span>
          <span className="flex items-center gap-1.5 text-ui-xs">
            <StatusDot status={glyphStatus(summary)} pulse={false} />
            <span className={cx('truncate', summary.stall ? 'text-amber-300' : 'text-ink-muted')}>{slimStatus(summary, activity)}</span>
          </span>
          {showProgress && (
            <span className="mt-0.5 flex items-center gap-2.5">
              <Meter className="min-w-0 flex-1" value={progress.fraction} label={`${summary.name}: ${progress.label}`} valueText={progress.value} status={progress.status} />
              <span className="min-w-[50px] shrink-0 text-right font-num text-ui-xs text-ink">{progress.label === 'Hold' ? `${Math.round(progress.fraction * 100)}%` : progress.value}</span>
            </span>
          )}
        </span>
      </button>
      <ActionButton tone={action.kind === 'orders' ? 'quiet' : 'tint'} className="min-w-[108px]" onClick={() => runAction(summary, action)}>
        {action.label}
      </ActionButton>
    </article>
  );
}

function ReserveHulls() {
  const fleetSystem = useGameStore(s => s.state.systems.fleet);
  const [open, setOpen] = useState(false);
  const reserve = useMemo(() => Object.values(fleetSystem.ships).filter(ship => ship.fleetId === null), [fleetSystem.ships]);

  if (reserve.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(previous => !previous)}
        className="rounded-xl border border-dashed border-surface-600 px-3.5 py-3 text-left font-ui text-ui-sm text-ink-muted transition-colors hover:border-cyan-400/40 hover:text-ink"
      >
        <span className="font-num">{reserve.length}</span> {reserve.length === 1 ? 'hull' : 'hulls'} in reserve ·{' '}
        <span className="font-semibold text-cyan-300">{open ? 'Hide' : 'Form a fleet'}</span>
      </button>
      {open && reserve.map(ship => {
        const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
        return (
          <AssignHull
            key={ship.id}
            ship={ship}
            buttonClassName="flex w-full items-center gap-2.5 rounded-xl border border-surface-600/60 bg-surface-900/45 px-3 py-2 text-left font-ui text-ink transition-colors hover:border-cyan-400/45 hover:bg-cyan-400/5"
            buttonTitle="Add this hull to a fleet or form a new one"
          >
            {hull && <HullArt shipClass={hull.shipClass} width={44} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ui-sm font-medium text-ink-strong">{ship.customName ?? hull?.name ?? ship.shipDefinitionId}</span>
              <span className="block text-ui-xs text-ink-subtle">{hull ? hullLabel(hull.shipClass) : 'Unknown hull'}</span>
            </span>
            <span className="text-ui-xs font-semibold text-cyan-300">Assign</span>
          </AssignHull>
        );
      })}
    </div>
  );
}

/** <summary>The Command fleet list: the selected fleet as a full card with its main actions, the others as slim rows with one button each, and the reserve hulls.</summary> */
export function CommandFleetList({ summaries, activityById, selectedId, onSelect, onOpenSetup }: CommandFleetListProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[7px] overflow-y-auto overscroll-contain px-4 pb-2 pt-0.5">
      {summaries.length === 0 && (
        <p className="rounded-xl border border-dashed border-surface-600 p-4 font-ui text-ui-sm text-ink-muted">
          No fleets yet. Open the reserve below to form your first fleet.
        </p>
      )}
      {summaries.map(summary => (
        summary.id === selectedId ? (
          <ExpandedFleetCard key={summary.id} summary={summary} activity={activityById[summary.id] ?? ''} onOpenSetup={onOpenSetup} />
        ) : (
          <SlimFleetRow key={summary.id} summary={summary} activity={activityById[summary.id] ?? ''} onSelect={() => onSelect(summary.id)} onOpenSetup={onOpenSetup} />
        )
      ))}
      <ReserveHulls />
    </div>
  );
}
