import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { FleetKind, FleetSummary } from '@/game/selectors/fleets';
import type { ShipClass } from '@/types/game.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { FleetWingAssignmentPicker } from '@/ui/features/fleets/legacy/FleetLegacy';
import { FLEET_STATE_STATUS } from '@/ui/features/fleets/fleetsView';
import { HullGlyph, Meter, SectionLabel, StatusDot, Timer, cx, hullLabel, type Status } from '@/ui/primitives';

type KindFilter = 'all' | Exclude<FleetKind, 'empty'>;

const FILTER_LABELS: Record<KindFilter, string> = {
  all: 'All',
  mining: 'Mining',
  combat: 'Combat',
  hauling: 'Hauling',
};

const MAX_GLYPHS = 6;

interface FleetListProps {
  summaries: FleetSummary[];
  activityById: Record<string, string>;
  selectedId: string | null;
  onSelect: (fleetId: string) => void;
}

function HullRow({ hulls, status }: { hulls: FleetSummary['hulls']; status: Status }) {
  const glyphs: ShipClass[] = hulls.flatMap(({ shipClass, count }) => Array.from({ length: count }, () => shipClass));
  const shown = glyphs.slice(0, MAX_GLYPHS);
  const extra = glyphs.length - shown.length;
  if (glyphs.length === 0) return <span className="font-ui text-ui-xs text-ink-subtle">No ships assigned</span>;
  return (
    <span className="flex items-center gap-1.5" aria-label={hulls.map(({ shipClass, count }) => `${count} ${hullLabel(shipClass)}`).join(', ')}>
      {shown.map((shipClass, index) => (
        <HullGlyph key={`${shipClass}-${index}`} shipClass={shipClass} status={status} size={30} />
      ))}
      {extra > 0 && <span className="font-num text-ui-2xs text-ink-muted">+{extra}</span>}
    </span>
  );
}

function FleetListCard({ summary, activity, selected, onSelect }: { summary: FleetSummary; activity: string; selected: boolean; onSelect: () => void }) {
  const status = FLEET_STATE_STATUS[summary.state];
  const statusTone = status === 'idle' ? 'active' : status;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cx(
        'flex w-full flex-col gap-2 rounded-xl border p-3 text-left font-ui transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400',
        selected
          ? 'border-cyan-400/45 bg-gradient-to-b from-cyan-400/[0.12] to-cyan-400/[0.04] shadow-[0_0_0_3px_rgba(34,211,238,0.08)]'
          : 'border-surface-600/60 bg-surface-900/50 hover:border-slate-500/60 hover:bg-surface-800/60',
      )}
    >
      <span className="flex items-center gap-2">
        <StatusDot status={status} />
        <span className="min-w-0 flex-1 truncate text-ui-sm font-semibold text-ink-strong">{summary.name}</span>
        <span className={cx('font-num text-ui-xs', selected ? 'text-cyan-300' : 'text-ink-muted')}>{summary.shipCount}</span>
      </span>
      <span className="line-clamp-2 text-ui-xs text-ink">{activity}</span>
      <HullRow hulls={summary.hulls} status={status === 'idle' ? 'idle' : status} />
      {summary.transit && summary.transit.endsAt !== null && summary.transit.durationSeconds !== null ? (
        <Timer endsAt={summary.transit.endsAt} durationSeconds={summary.transit.durationSeconds} label={`${summary.name} current jump`} status="pending" />
      ) : summary.holdFraction !== null ? (
        <Meter
          value={summary.holdFraction}
          label={`${summary.name} hold`}
          status={summary.holdFraction >= 0.9 ? 'pending' : statusTone}
          showValue
        />
      ) : null}
    </button>
  );
}

function ReserveHulls() {
  const fleetSystem = useGameStore(s => s.state.systems.fleet);
  const addShipToFleet = useGameStore(s => s.addShipToFleet);
  const assignShipToWing = useGameStore(s => s.assignShipToWing);
  const createFleet = useGameStore(s => s.createPlayerFleet);
  const reserve = useMemo(() => Object.values(fleetSystem.ships).filter(ship => ship.fleetId === null), [fleetSystem.ships]);
  const fleets = useMemo(() => Object.values(fleetSystem.fleets), [fleetSystem.fleets]);

  if (reserve.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <SectionLabel className="px-0" trailing={reserve.length}>Reserve hulls</SectionLabel>
      <p className="font-ui text-ui-xs text-ink-subtle">Pick a hull to add it to a fleet or form a new one.</p>
      {reserve.map(ship => {
        const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
        return (
          <FleetWingAssignmentPicker
            key={ship.id}
            ship={ship}
            fleets={fleets}
            maxFleets={fleetSystem.maxFleets}
            onAddToFleet={addShipToFleet}
            onAssignShipToWing={assignShipToWing}
            onCreateFleet={createFleet}
            buttonClassName="flex w-full items-center gap-2.5 rounded-xl border border-dashed border-surface-600 bg-transparent px-3 py-2 text-left font-ui text-ink transition-colors hover:border-cyan-400/45 hover:bg-cyan-400/5"
            buttonTitle="Assign hull to a fleet or wing"
          >
            {hull && <HullGlyph shipClass={hull.shipClass} status="idle" size={28} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ui-sm font-medium text-ink-strong">{ship.customName ?? hull?.name ?? ship.shipDefinitionId}</span>
              <span className="block text-ui-xs text-ink-subtle">{hull ? hullLabel(hull.shipClass) : 'Unknown hull'}</span>
            </span>
            <span className="text-ui-xs font-semibold text-cyan-300">Assign</span>
          </FleetWingAssignmentPicker>
        );
      })}
    </div>
  );
}

/** <summary>Filterable list of fleet cards plus the pool of unassigned hulls.</summary> */
export function FleetList({ summaries, activityById, selectedId, onSelect }: FleetListProps) {
  const [filter, setFilter] = useState<KindFilter>('all');
  const counts = useMemo(() => {
    const result: Record<KindFilter, number> = { all: summaries.length, mining: 0, combat: 0, hauling: 0 };
    for (const summary of summaries) if (summary.kind !== 'empty') result[summary.kind] += 1;
    return result;
  }, [summaries]);
  const filters = (Object.keys(FILTER_LABELS) as KindFilter[]).filter(key => key === 'all' || counts[key] > 0);
  const activeFilter = filters.includes(filter) ? filter : 'all';
  const visible = activeFilter === 'all' ? summaries : summaries.filter(summary => summary.kind === activeFilter);

  return (
    <div className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain p-3">
      {filters.length > 2 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter fleets">
          {filters.map(key => (
            <button
              key={key}
              type="button"
              aria-pressed={activeFilter === key}
              onClick={() => setFilter(key)}
              className={cx(
                'min-h-[28px] rounded-full border px-2.5 font-ui text-ui-xs transition-colors',
                activeFilter === key ? 'border-cyan-400/40 bg-cyan-400/10 font-semibold text-cyan-100' : 'border-surface-600 text-ink hover:border-slate-500',
              )}
            >
              {FILTER_LABELS[key]} <span className="font-num">{counts[key]}</span>
            </button>
          ))}
        </div>
      )}
      {visible.length === 0 && (
        <p className="rounded-xl border border-dashed border-surface-600 p-4 font-ui text-ui-sm text-ink-muted">
          No fleets yet. Assign a reserve hull below to form your first fleet.
        </p>
      )}
      {visible.map(summary => (
        <FleetListCard
          key={summary.id}
          summary={summary}
          activity={activityById[summary.id] ?? ''}
          selected={summary.id === selectedId}
          onSelect={() => onSelect(summary.id)}
        />
      ))}
      <ReserveHulls />
    </div>
  );
}
