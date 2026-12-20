import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { FleetSummary } from '@/game/selectors/fleets';
import type { PilotInstance } from '@/types/game.types';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { DOCTRINE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getWingCargoCapacity, getWingCargoUsed } from '@/game/systems/fleet/wings.logic';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { describeWingActivity } from '@/ui/utils/fleetActivity';
import { FleetCard, PilotPortrait } from '@/ui/features/fleets/legacy/FleetLegacy';
import { ACTIVITY_TONE_STATUS, FLEET_KIND_LABEL, FLEET_STATE_STATUS, useSystemName } from '@/ui/features/fleets/fleetsView';
import { SECURITY_LABEL, SECURITY_STATUS } from '@/ui/inspector/inspectorData';
import { ActionButton, HullGlyph, Meter, Segmented, StatusChip, StatusDot, Timer, cx, hullLabel, formatRate } from '@/ui/primitives';

type DetailTab = 'overview' | 'orders';

const DETAIL_TABS: ReadonlyArray<{ value: DetailTab; label: string }> = [
  { value: 'overview', label: 'Overview' },
  { value: 'orders', label: 'Orders and setup' },
];

const WING_TYPE_LABEL: Record<string, string> = {
  mining: 'Mining',
  hauling: 'Hauling',
  combat: 'Combat',
  recon: 'Recon',
  industrial: 'Industrial',
};

interface FleetDetailProps {
  summary: FleetSummary;
  activity: string;
  selectedWingId: string | null;
  focusWingId: string | null;
  onSelectedWingChange: (wingId: string | null) => void;
  initialTab?: DetailTab;
}

function ShipLineup({ summary }: { summary: FleetSummary }) {
  const status = FLEET_STATE_STATUS[summary.state];
  if (summary.hulls.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-surface-600 font-ui text-ui-sm text-ink-muted">
        No ships assigned yet
      </div>
    );
  }
  return (
    <div className="relative flex min-h-[104px] items-end justify-center gap-6 overflow-hidden rounded-xl border border-surface-600/50 bg-[radial-gradient(ellipse_70%_90%_at_50%_100%,rgba(34,211,238,0.12),transparent_70%)] bg-surface-950/60 px-4 pb-3 pt-4">
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/4 border-t border-surface-600/25" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-2/4 border-t border-surface-600/25" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-3/4 border-t border-surface-600/25" />
      {summary.hulls.map(({ shipClass, count }) => (
        <figure key={shipClass} className="relative m-0 flex flex-col items-center gap-1">
          <HullGlyph shipClass={shipClass} status={status === 'idle' ? 'idle' : status} size={64} scaled label={hullLabel(shipClass)} />
          <figcaption className="font-ui text-ui-2xs text-ink">
            {hullLabel(shipClass)} <span className="font-num text-cyan-300">×{count}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function CommanderCard({ pilot, onAssign }: { pilot: PilotInstance | null; onAssign: () => void }) {
  if (!pilot) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-surface-600 p-3">
        <p className="min-w-0 flex-1 font-ui text-ui-sm text-ink-muted">No commander. A commander adds fleet-wide bonuses from their command skills.</p>
        <ActionButton size="sm" onClick={onAssign}>Assign</ActionButton>
      </div>
    );
  }
  const tracks = Object.keys(pilot.commandSkills?.levels ?? {}).length;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-surface-600/50 bg-surface-900/45 p-3">
      <PilotPortrait seed={pilot.portraitSeed} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-ui text-ui-sm font-semibold text-ink-strong">{pilot.name}</p>
        <p className="truncate font-ui text-ui-xs text-ink-muted">Fleet commander · {tracks} command track{tracks === 1 ? '' : 's'}</p>
      </div>
      <Meter className="w-28" value={pilot.morale / 100} label="Morale" status={pilot.morale < 40 ? 'pending' : 'done'} showValue />
    </div>
  );
}

function FleetOverview({ summary, activity, onOpenOrders }: { summary: FleetSummary; activity: string; onOpenOrders: () => void }) {
  const state = useGameStore(s => s.state);
  const navigate = useUiStore(s => s.navigate);
  const inspect = useUiStore(s => s.inspect);
  const systemName = useSystemName();
  const fleet = state.systems.fleet.fleets[summary.id];
  const system = getSystemById(state.galaxy.seed, summary.systemId);
  const commander = fleet?.commanderId ? state.systems.fleet.pilots[fleet.commanderId] ?? null : null;
  const status = FLEET_STATE_STATUS[summary.state];
  const doctrine = fleet ? DOCTRINE_DEFINITIONS[fleet.doctrine] : null;

  if (!fleet) return null;

  const findOnMap = () => {
    navigate('starmap');
    inspect({ kind: 'fleet', id: fleet.id, systemId: fleet.currentSystemId });
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-cyan-300">
          {FLEET_KIND_LABEL[summary.kind]}{doctrine ? ` · ${doctrine.label} doctrine` : ''}
        </p>
        <h2 className="mt-1 font-ui text-ui-2xl font-semibold tracking-tight text-ink-strong">{summary.name}</h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-ui text-ui-sm">
          {system && <StatusChip status={SECURITY_STATUS[system.security]}>{SECURITY_LABEL[system.security]}</StatusChip>}
          {system?.regionName && <span className="text-ink-muted">{system.regionName}</span>}
          {system?.regionName && <span aria-hidden="true" className="text-ink-subtle">›</span>}
          <button
            type="button"
            className="font-medium text-cyan-300 hover:text-cyan-100"
            onClick={() => navigate('system', { entityType: 'fleet', entityId: fleet.id })}
          >
            {systemName(summary.systemId)}
          </button>
        </div>
      </div>

      <ShipLineup summary={summary} />

      <section aria-label="Current order" className={cx('flex flex-col gap-2.5 rounded-xl border p-3.5', status === 'idle' ? 'border-surface-600/60 bg-surface-900/40' : 'border-cyan-400/20 bg-cyan-400/[0.05]')}>
        <div className="flex items-center gap-2.5">
          <StatusDot status={status} />
          <span className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-muted">Current order</span>
          <span className="flex-1" />
          {summary.oreRate > 0 && <span className="font-num text-ui-sm text-emerald-300">{formatRate(summary.oreRate, 'ore')}</span>}
        </div>
        <p className="font-ui text-ui-base font-semibold text-ink-strong">{activity}</p>
        {summary.transit && summary.transit.endsAt !== null && summary.transit.durationSeconds !== null ? (
          <Timer
            endsAt={summary.transit.endsAt}
            durationSeconds={summary.transit.durationSeconds}
            label={`Jump ${summary.transit.leg} of ${summary.transit.legs} to ${systemName(summary.transit.destinationSystemId)}`}
            status="pending"
          />
        ) : summary.holdFraction !== null ? (
          <Meter
            value={summary.holdFraction}
            label="Fleet hold"
            status={summary.holdFraction >= 0.9 ? 'pending' : 'active'}
            size="md"
            showValue
            valueText={`${formatResourceAmount(summary.holdUsed, 0)} / ${formatResourceAmount(summary.holdCapacity, 0)} m³`}
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <ActionButton size="sm" tone="primary" onClick={onOpenOrders}>Give orders</ActionButton>
          <ActionButton size="sm" onClick={findOnMap}>Find on map</ActionButton>
          <ActionButton size="sm" tone="ghost" onClick={() => navigate('system', { entityType: 'fleet', entityId: fleet.id })}>Open system</ActionButton>
        </div>
      </section>

      <section aria-label="Wings">
        <div className="mb-2 flex items-baseline">
          <h3 className="flex-1 font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-muted">Wings</h3>
          <button type="button" className="font-ui text-ui-xs font-medium text-cyan-300 hover:text-cyan-100" onClick={onOpenOrders}>
            Manage wings
          </button>
        </div>
        {fleet.wings.length === 0 ? (
          <p className="rounded-xl border border-dashed border-surface-600 p-3 font-ui text-ui-sm text-ink-muted">No wings. Split the fleet into wings to mine, haul and escort at the same time.</p>
        ) : (
          <table className="fleet-table w-full font-ui text-ui-sm">
            <thead>
              <tr>
                <th scope="col" style={{ width: '30%' }}>Wing</th>
                <th scope="col" style={{ width: '14%' }}>Ships</th>
                <th scope="col" style={{ width: '32%' }}>Activity</th>
                <th scope="col" style={{ width: '24%' }} className="text-right">Cargo</th>
              </tr>
            </thead>
            <tbody>
              {fleet.wings.map(wing => {
                const wingActivity = describeWingActivity(state, fleet, wing, systemName);
                const capacity = getWingCargoCapacity(wing, state.systems.fleet.ships);
                const used = getWingCargoUsed(wing);
                return (
                  <tr key={wing.id}>
                    <th scope="row">
                      <span className="block font-semibold text-ink-strong">{wing.name}</span>
                      <span className="block text-ui-2xs font-normal text-ink-subtle">{WING_TYPE_LABEL[wing.type] ?? wing.type}</span>
                    </th>
                    <td className="font-num text-ink">{wing.shipIds.length}</td>
                    <td>
                      <span className="inline-flex items-center gap-1.5 text-ink">
                        <StatusDot status={ACTIVITY_TONE_STATUS[wingActivity.tone]} />
                        {wingActivity.shortLabel}
                      </span>
                    </td>
                    <td className="text-right font-num text-ink">{capacity > 0 ? `${formatResourceAmount(used, 0)} m³` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <CommanderCard pilot={commander} onAssign={onOpenOrders} />
    </div>
  );
}

function FleetOrders({ fleetId, selectedWingId, focusWingId, onSelectedWingChange }: { fleetId: string; selectedWingId: string | null; focusWingId: string | null; onSelectedWingChange: (wingId: string | null) => void }) {
  const state = useGameStore(s => s.state);
  const galaxy = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const systemNameById = useMemo(() => Object.fromEntries(galaxy.map(system => [system.id, system.name])), [galaxy]);
  const order = Object.keys(state.systems.fleet.fleets);
  const index = order.indexOf(fleetId);
  return (
    <div className="fleet-legacy-sections">
      <FleetCard
        mode="sections"
        fleetId={fleetId}
        expanded
        isFirst={index <= 0}
        isLast={index === order.length - 1}
        onToggle={() => undefined}
        state={state}
        galaxy={galaxy}
        systemNameById={systemNameById}
        focusedWingId={focusWingId}
        selectedWingId={selectedWingId}
        onSelectedWingChange={onSelectedWingChange}
      />
    </div>
  );
}

/** <summary>Selected fleet: an overview of its ships, order, wings and commander, plus the full orders and setup controls.</summary> */
export function FleetDetail({ summary, activity, selectedWingId, focusWingId, onSelectedWingChange, initialTab = 'overview' }: FleetDetailProps) {
  const [tab, setTab] = useState<DetailTab>(initialTab);
  return (
    <div className="flex min-h-0 flex-col">
      <div className="shrink-0 px-5 pt-3">
        <Segmented mode="tabs" label={`${summary.name} views`} options={DETAIL_TABS} value={tab} onChange={setTab} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-4">
        {tab === 'overview' ? (
          <FleetOverview summary={summary} activity={activity} onOpenOrders={() => setTab('orders')} />
        ) : (
          <FleetOrders fleetId={summary.id} selectedWingId={selectedWingId} focusWingId={focusWingId} onSelectedWingChange={onSelectedWingChange} />
        )}
      </div>
    </div>
  );
}
