import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { FleetSummary } from '@/game/selectors/fleets';
import { selectFleetPrimaryAction, type FleetPrimaryAction } from '@/game/selectors/fleetActions';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { AssignHull } from '@/ui/features/fleets/AssignHull';
import { FLEET_STATE_STATUS, useSystemName } from '@/ui/features/fleets/fleetsView';
import type { FleetSetupTab } from '@/ui/features/fleets/setup/FleetSetup';
import { useHoldEta } from '@/ui/hooks/useHoldEta';
import { getTutorialFleetTravelContext, isTutorialStepCurrent } from '@/game/progression/tutorialSequence';
import { ActionButton, HullGlyph, Meter, StatusDot, Timer, cx, formatCountdown, formatRate, hullLabel, type Status } from '@/ui/primitives';

interface CommandFleetListProps {
  summaries: FleetSummary[];
  activityById: Record<string, string>;
  selectedId: string | null;
  onSelect: (fleetId: string) => void;
  onOpenSetup: (fleetId: string, tab: FleetSetupTab) => void;
}

function glyphStatus(summary: FleetSummary): Status {
  return FLEET_STATE_STATUS[summary.state];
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

function HoldLine({ summary, prominent }: { summary: FleetSummary; prominent: boolean }) {
  const systemName = useSystemName();
  const eta = useHoldEta(`hold:${summary.id}`, summary.holdUsed, summary.holdCapacity);
  if (summary.transit && summary.transit.endsAt !== null && summary.transit.durationSeconds !== null) {
    return (
      <Timer
        endsAt={summary.transit.endsAt}
        durationSeconds={summary.transit.durationSeconds}
        label={`Jump ${summary.transit.leg} of ${summary.transit.legs} to ${systemName(summary.transit.destinationSystemId)}`}
        status="pending"
      />
    );
  }
  if (summary.holdFraction === null) return null;
  const percent = Math.round(summary.holdFraction * 100);
  const full = summary.holdFraction >= 1;
  const etaText = full ? 'full' : eta !== null && eta > 0 ? `full in ${formatCountdown(eta)}` : null;
  const warn = summary.holdFraction >= 0.9;
  if (!prominent) {
    return <Meter value={summary.holdFraction} label={`${summary.name} hold`} status={warn ? 'pending' : 'active'} showValue />;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between font-ui text-ui-xs">
        <span className="text-ink-muted">Hold</span>
        <span className={cx('font-num', warn ? 'text-amber-300' : 'text-ink')}>
          {percent}%{etaText ? ` · ${etaText}` : ''}
        </span>
      </div>
      <Meter value={summary.holdFraction} label={`${summary.name} hold`} status={warn ? 'pending' : 'active'} size="md" />
    </div>
  );
}

function Lineup({ summary }: { summary: FleetSummary }) {
  if (summary.hulls.length === 0) {
    return <p className="rounded-lg border border-dashed border-surface-600 px-3 py-2.5 font-ui text-ui-xs text-ink-muted">No ships yet. Add hulls from the reserve to put this fleet to work.</p>;
  }
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-2" aria-label={summary.hulls.map(({ shipClass, count }) => `${count} ${hullLabel(shipClass)}`).join(', ')}>
      {summary.hulls.map(({ shipClass, count }) => (
        <figure key={shipClass} className="m-0 flex flex-col items-center gap-1">
          <HullGlyph shipClass={shipClass} status={glyphStatus(summary)} size={44} scaled />
          <figcaption className="font-ui text-ui-2xs text-ink-muted">
            {hullLabel(shipClass)} <span className="font-num text-ink">×{count}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function ActivityLine({ summary, activity }: { summary: FleetSummary; activity: string }) {
  return (
    <p className="font-ui text-ui-sm text-ink">
      {activity || 'Waiting for orders'}
      {summary.oreRate > 0 && <span className="font-num text-emerald-300"> · {formatRate(summary.oreRate).replace('+', '')}</span>}
    </p>
  );
}

function ExpandedFleetCard({ summary, activity, onOpenSetup }: { summary: FleetSummary; activity: string; onOpenSetup: CommandFleetListProps['onOpenSetup'] }) {
  const state = useGameStore(s => s.state);
  const action = selectFleetPrimaryAction(state, summary);
  const runAction = useRunAction(onOpenSetup);
  const showPrimary = action.kind !== 'orders' || summary.state === 'idle';
  const isStarter = getTutorialFleetTravelContext(state).starterFleetId === summary.id;
  const highlightCard = isStarter && isTutorialStepCurrent(state, 'fleet-command-intro');
  const highlightTransit = isStarter && isTutorialStepCurrent(state, 'fleet-arrival-watch');
  return (
    <article
      aria-label={summary.name}
      data-tutorial-anchor={highlightCard ? 'fleet-starter-card' : undefined}
      className="flex flex-col gap-3.5 rounded-xl border border-cyan-400/35 bg-gradient-to-b from-cyan-400/[0.09] to-cyan-400/[0.02] p-4"
    >
      <div className="flex items-center gap-2.5">
        <StatusDot status={FLEET_STATE_STATUS[summary.state]} />
        <h2 className="min-w-0 flex-1 truncate font-ui text-ui-lg font-semibold text-ink-strong">{summary.name}</h2>
        <span className="font-ui text-ui-xs text-ink-muted">
          <span className="font-num">{summary.shipCount}</span> {summary.shipCount === 1 ? 'ship' : 'ships'}
        </span>
      </div>
      <ActivityLine summary={summary} activity={activity} />
      <Lineup summary={summary} />
      <div data-tutorial-anchor={highlightTransit ? 'fleet-starter-transit' : undefined} className={highlightTransit ? 'tutorial-breathe rounded-lg' : undefined}>
        <HoldLine summary={summary} prominent />
      </div>
      <div className="flex flex-wrap gap-2">
        {showPrimary && (
          <ActionButton tone="primary" onClick={() => runAction(summary, action)}>
            {action.label}
          </ActionButton>
        )}
        {summary.shipCount > 0 && <ActionButton onClick={() => onOpenSetup(summary.id, 'orders')}>Change orders</ActionButton>}
        <ActionButton tone="ghost" onClick={() => onOpenSetup(summary.id, 'wings')}>Fleet setup</ActionButton>
      </div>
    </article>
  );
}

function SlimFleetRow({ summary, activity, onSelect, onOpenSetup }: { summary: FleetSummary; activity: string; onSelect: () => void; onOpenSetup: CommandFleetListProps['onOpenSetup'] }) {
  const state = useGameStore(s => s.state);
  const action = selectFleetPrimaryAction(state, summary);
  const runAction = useRunAction(onOpenSetup);
  return (
    <article aria-label={summary.name} className="flex items-center gap-3 rounded-xl border border-surface-600/60 bg-surface-900/45 px-3.5 py-3 transition-colors hover:border-slate-500/60">
      <StatusDot status={FLEET_STATE_STATUS[summary.state]} />
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 flex-col gap-1 text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
      >
        <span className="flex items-baseline gap-2">
          <span className="truncate text-ui-sm font-semibold text-ink-strong">{summary.name}</span>
          <span className="shrink-0 text-ui-2xs text-ink-subtle"><span className="font-num">{summary.shipCount}</span> {summary.shipCount === 1 ? 'ship' : 'ships'}</span>
        </span>
        <span className="truncate text-ui-xs text-ink-muted">{activity || 'Waiting for orders'}</span>
        {(summary.transit || (summary.holdFraction !== null && summary.holdFraction > 0)) && (
          <span className="block pt-0.5"><HoldLine summary={summary} prominent={false} /></span>
        )}
      </button>
      <ActionButton size="sm" tone={action.kind === 'orders' ? 'secondary' : 'primary'} onClick={() => runAction(summary, action)}>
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
            {hull && <HullGlyph shipClass={hull.shipClass} status="idle" size={28} />}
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
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain p-4">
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
