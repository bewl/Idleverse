import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { GameState, PlayerFleet } from '@/types/game.types';
import type { RouteSecurityFilter } from '@/types/faction.types';
import type { StarSystem } from '@/types/galaxy.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { computeFleetJumpRange } from '@/game/systems/fleet/fleet.logic';
import { getFleetOrderEtaSeconds, previewFleetRoute } from '@/game/systems/fleet/fleet.orders';
import { getOperationalFleetShipIds, hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';
import { canDispatchHaulers, canHaulFleetToHq } from '@/game/selectors/fleetActions';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { describeFleetActivity } from '@/ui/utils/fleetActivity';
import { SECURITY_LABEL, SECURITY_STATUS } from '@/ui/inspector/inspectorData';
import { ACTIVITY_TONE_STATUS, useSystemName } from '@/ui/features/fleets/fleetsView';
import { DetailSection, PillChoice, QuietNote } from '@/ui/features/fleets/rosterParts';
import { ActionButton, StatusChip, StatusDot, cx, formatCountdown } from '@/ui/primitives';

type DestinationFilter = 'nearest' | 'belts' | 'stations' | 'quiet';

const DESTINATION_FILTERS: ReadonlyArray<{ value: DestinationFilter; label: string }> = [
  { value: 'nearest', label: 'Nearest' },
  { value: 'belts', label: 'Has belts' },
  { value: 'stations', label: 'Has station' },
  { value: 'quiet', label: 'Quiet' },
];

const ROUTE_POLICIES: ReadonlyArray<{ value: RouteSecurityFilter; label: string }> = [
  { value: 'shortest', label: 'Shortest' },
  { value: 'safest', label: 'Safest' },
  { value: 'avoid-null', label: 'Avoid null-sec' },
  { value: 'avoid-low', label: 'High-sec only' },
];

const PAGE_SIZE = 8;
const SECURITY_RANK = { highsec: 0, lowsec: 1, nullsec: 2 } as const;

interface DestinationEntry {
  system: StarSystem;
  visited: boolean;
  belts: number;
  threats: number;
  distanceLy: number;
  direct: boolean;
}

function useGalaxy(seed: number) {
  return useMemo(() => generateGalaxy(seed), [seed]);
}

function CurrentOrder({ fleet, state, galaxy }: { fleet: PlayerFleet; state: GameState; galaxy: StarSystem[] }) {
  const systemName = useSystemName();
  const navigate = useUiStore(s => s.navigate);
  const inspect = useUiStore(s => s.inspect);
  const cancelMove = useGameStore(s => s.cancelFleetGroupOrder);
  const activity = describeFleetActivity(state, fleet, systemName);
  const order = fleet.fleetOrder;
  const eta = order ? getFleetOrderEtaSeconds(state, fleet, state.systems.fleet.ships, order, galaxy, Date.now()) : 0;
  const legs = order ? Math.max(1, order.route.length - 1) : 0;
  const nextStop = order ? order.route[order.currentLeg + 1] ?? null : null;
  const locked = hasDispatchedHaulingWing(fleet);

  return (
    <section aria-label="Current order" className="flex flex-col gap-2.5 rounded-xl border border-surface-600/60 bg-surface-900/45 p-3.5">
      <div className="flex items-center gap-2">
        <StatusDot status={ACTIVITY_TONE_STATUS[activity.tone]} />
        <span className="font-ui text-ui-sm font-semibold text-ink-strong">{activity.shortLabel}</span>
        <span className="ml-auto font-ui text-ui-xs text-ink-muted">at {systemName(fleet.currentSystemId)}</span>
      </div>
      <p className="font-ui text-ui-sm text-ink">{activity.detail}</p>
      {order && (
        <p className="font-ui text-ui-xs text-ink-muted">
          Jump <span className="font-num text-ink">{Math.min(order.currentLeg + 1, legs)}</span> of <span className="font-num text-ink">{legs}</span>
          {nextStop ? <> · next {systemName(nextStop)}</> : null}
          {' · '}arrives in <span className="font-num text-cyan-300">{formatCountdown(eta)}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {order && (
          <ActionButton size="sm" tone="danger" disabled={locked} onClick={() => cancelMove(fleet.id)}>
            Stop moving
          </ActionButton>
        )}
        <ActionButton size="sm" onClick={() => { navigate('starmap'); inspect({ kind: 'fleet', id: fleet.id, systemId: fleet.currentSystemId }); }}>
          Find on map
        </ActionButton>
        <ActionButton size="sm" tone="ghost" onClick={() => navigate('system', { entityType: 'fleet', entityId: fleet.id })}>
          Open system
        </ActionButton>
      </div>
      {order && locked && <p className="font-ui text-ui-xs text-amber-300">A hauling wing is out on a run, so the fleet can't change course until it returns.</p>}
    </section>
  );
}

function CargoSection({ fleet, state }: { fleet: PlayerFleet; state: GameState }) {
  const haulFleetToHQ = useGameStore(s => s.haulFleetToHQ);
  const dispatchHaulers = useGameStore(s => s.dispatchHaulingWingToHQ);
  const cargo = Object.entries(fleet.cargoHold).filter(([, amount]) => amount > 0);
  const canSend = canDispatchHaulers(state, fleet.id);
  const canHaul = canHaulFleetToHq(state, fleet.id);
  if (cargo.length === 0 && !canSend && !canHaul) return null;
  return (
    <DetailSection title="Cargo">
      {cargo.length > 0 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 font-ui text-ui-xs text-ink">
          {cargo.map(([resourceId, amount]) => (
            <li key={resourceId}><span className="font-num text-ink-strong">{formatResourceAmount(amount, 0)}</span> {resourceId.replace(/-/g, ' ')}</li>
          ))}
        </ul>
      ) : (
        <p className="font-ui text-ui-xs text-ink-muted">The fleet hold is empty.</p>
      )}
      {(canSend || canHaul) && (
        <ActionButton size="sm" tone="primary" className="self-start" onClick={() => (canSend ? dispatchHaulers(fleet.id) : haulFleetToHQ(fleet.id))}>
          {canSend ? 'Send haulers to HQ' : 'Haul everything to HQ'}
        </ActionButton>
      )}
    </DetailSection>
  );
}

function DestinationRow({ entry, selected, onSelect }: { entry: DestinationEntry; selected: boolean; onSelect: () => void }) {
  const { system } = entry;
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cx(
          'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left font-ui transition-colors',
          selected ? 'border-cyan-400/45 bg-cyan-400/[0.08]' : 'border-surface-600/50 bg-surface-900/40 hover:border-slate-500/60',
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-ui-sm font-medium text-ink-strong">{entry.visited ? system.name : `${system.name} (unexplored)`}</span>
          <span className="truncate text-ui-2xs text-ink-subtle">
            {[system.regionName, entry.belts > 0 ? `${entry.belts} belt${entry.belts === 1 ? '' : 's'}` : null, system.stationId ? 'station' : null, entry.threats > 0 ? `${entry.threats} hostile` : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        <StatusChip status={SECURITY_STATUS[system.security]}>{SECURITY_LABEL[system.security]}</StatusChip>
        <span className="w-14 shrink-0 text-right font-num text-ui-xs text-ink-muted">{entry.distanceLy.toFixed(1)} ly</span>
      </button>
    </li>
  );
}

function MoveFleet({ fleet, state, galaxy }: { fleet: PlayerFleet; state: GameState; galaxy: StarSystem[] }) {
  const issueMove = useGameStore(s => s.issueFleetGroupOrder);
  const [filter, setFilter] = useState<DestinationFilter>('nearest');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [policy, setPolicy] = useState<RouteSecurityFilter>('shortest');
  const locked = hasDispatchedHaulingWing(fleet);

  const visitedSystems = state.galaxy.visitedSystems;
  const jumpRange = Math.max(fleet.maxJumpRangeLY, computeFleetJumpRange(state, fleet.shipIds));
  const entries = useMemo<DestinationEntry[]>(() => {
    const origin = galaxy.find(system => system.id === fleet.currentSystemId);
    if (!origin) return [];
    return galaxy
      .filter(system => system.id !== origin.id)
      .map(system => {
        const visited = !!visitedSystems[system.id];
        const distanceLy = Math.hypot(system.x - origin.x, system.y - origin.y, system.z - origin.z) * 200;
        return {
          system,
          visited,
          belts: system.bodies.filter(body => body.type === 'asteroid-belt').length,
          threats: visited ? getAliveNpcGroupsInSystem(useGameStore.getState().state, system.id).length : 0,
          distanceLy,
          direct: distanceLy <= jumpRange,
        };
      })
      .sort((left, right) => left.distanceLy - right.distanceLy);
  }, [galaxy, fleet.currentSystemId, visitedSystems, jumpRange]);

  const needle = query.trim().toLowerCase();
  const filtered = entries.filter(entry => {
    if (needle && !entry.system.name.toLowerCase().includes(needle) && !entry.system.regionName.toLowerCase().includes(needle)) return false;
    if (filter === 'belts') return entry.belts > 0;
    if (filter === 'stations') return !!entry.system.stationId;
    if (filter === 'quiet') return entry.visited && entry.threats === 0;
    return true;
  });
  const shown = filtered.slice(0, limit);
  const destination = destinationId ? entries.find(entry => entry.system.id === destinationId) ?? null : null;
  const shipKey = fleet.shipIds.join(',');
  const preview = useMemo(
    () => (destinationId && shipKey && fleet.currentSystemId !== destinationId ? previewFleetRoute(useGameStore.getState().state, fleet.id, destinationId, policy, galaxy) : null),
    [fleet.id, fleet.currentSystemId, shipKey, destinationId, policy, galaxy],
  );
  const worstSecurity = preview?.legSecurity.reduce<StarSystem['security']>((worst, security) => (SECURITY_RANK[security] > SECURITY_RANK[worst] ? security : worst), 'highsec') ?? null;

  if (fleet.shipIds.length === 0) return <QuietNote>Add ships to this fleet before giving it somewhere to go.</QuietNote>;
  if (locked) return <QuietNote tone="warn">A hauling wing is out on a run. The whole fleet can move again once it is back.</QuietNote>;

  const send = () => {
    if (!destinationId) return;
    if (issueMove(fleet.id, destinationId, policy)) setDestinationId(null);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search systems"
          placeholder="Search systems or regions"
          value={query}
          onChange={event => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
          className="min-h-[32px] min-w-0 flex-1 rounded-lg border border-surface-600 bg-surface-950 px-3 font-ui text-ui-xs text-ink-strong placeholder:text-ink-subtle focus:border-cyan-400 focus:outline-none"
        />
      </div>
      <PillChoice label="Destination filter" options={DESTINATION_FILTERS} value={filter} onChange={next => { setFilter(next); setLimit(PAGE_SIZE); }} />
      {shown.length === 0 ? (
        <QuietNote>No systems match. Try another filter.</QuietNote>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {shown.map(entry => (
            <DestinationRow key={entry.system.id} entry={entry} selected={entry.system.id === destinationId} onSelect={() => setDestinationId(entry.system.id === destinationId ? null : entry.system.id)} />
          ))}
        </ul>
      )}
      {filtered.length > shown.length && (
        <ActionButton size="sm" tone="ghost" className="self-start" onClick={() => setLimit(previous => previous + PAGE_SIZE)}>
          Show {Math.min(PAGE_SIZE, filtered.length - shown.length)} more
        </ActionButton>
      )}

      {destination && (
        <section aria-label="Route preview" className="flex flex-col gap-2.5 rounded-xl border border-cyan-400/30 bg-cyan-400/[0.05] p-3.5">
          <div className="flex items-baseline gap-2">
            <h4 className="font-ui text-ui-sm font-semibold text-ink-strong">To {destination.system.name}</h4>
            <span className="ml-auto font-ui text-ui-2xs text-ink-subtle">{destination.direct ? 'in jump range' : 'needs several jumps'}</span>
          </div>
          <PillChoice label="Route policy" options={ROUTE_POLICIES} value={policy} onChange={setPolicy} />
          {preview ? (
            <dl className="grid grid-cols-3 gap-2 font-ui text-ui-xs">
              <div><dt className="text-ink-subtle">Jumps</dt><dd className="font-num text-ui-sm text-ink-strong">{preview.hops}</dd></div>
              <div><dt className="text-ink-subtle">Flight time</dt><dd className="font-num text-ui-sm text-ink-strong">{formatCountdown(preview.totalSeconds)}</dd></div>
              <div>
                <dt className="text-ink-subtle">Riskiest stop</dt>
                <dd className="pt-0.5">{worstSecurity && <StatusChip status={SECURITY_STATUS[worstSecurity]}>{SECURITY_LABEL[worstSecurity]}</StatusChip>}</dd>
              </div>
            </dl>
          ) : (
            <p className="font-ui text-ui-xs text-amber-300">No route with this policy. Try Shortest or Safest.</p>
          )}
          <div className="flex gap-2">
            <ActionButton tone="primary" disabled={!preview} onClick={send}>Move fleet</ActionButton>
            <ActionButton tone="ghost" onClick={() => setDestinationId(null)}>Cancel</ActionButton>
          </div>
        </section>
      )}
    </div>
  );
}

function ScanSection({ fleet }: { fleet: PlayerFleet }) {
  const setScanning = useGameStore(s => s.setFleetScanning);
  const operational = getOperationalFleetShipIds(fleet).length;
  if (fleet.fleetOrder) return null;
  return (
    <DetailSection title="Scanning">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 font-ui text-ui-xs text-ink-muted">
          {operational === 0 ? 'Put at least one ship in a wing to scan.' : fleet.isScanning ? 'Scanning this system for hidden sites.' : 'Scan this system to reveal hidden sites.'}
        </p>
        <ActionButton size="sm" disabled={operational === 0} onClick={() => setScanning(fleet.id, !fleet.isScanning)}>
          {fleet.isScanning ? 'Stop scan' : 'Start scan'}
        </ActionButton>
      </div>
    </DetailSection>
  );
}

function ThreatSection({ fleet, state }: { fleet: PlayerFleet; state: GameState }) {
  const issuePatrol = useGameStore(s => s.issuePatrolOrder);
  const issueRaid = useGameStore(s => s.issueCombatRaidOrder);
  const cancelCombat = useGameStore(s => s.cancelCombatOrder);
  const groups = getAliveNpcGroupsInSystem(state, fleet.currentSystemId);
  const order = fleet.combatOrder;
  if (groups.length === 0 && !order) return null;

  const pilots = getOperationalFleetShipIds(fleet)
    .map(id => state.systems.fleet.ships[id]?.assignedPilotId)
    .map(id => (id ? state.systems.fleet.pilots[id] : undefined))
    .filter((pilot): pilot is NonNullable<typeof pilot> => !!pilot);
  const canPatrol = pilots.some(pilot => (pilot.skills.levels['spaceship-command'] ?? 0) >= 2);
  const canRaid = pilots.some(pilot => (pilot.skills.levels['military-operations'] ?? 0) >= 1);
  const moving = fleet.fleetOrder !== null;
  const locked = hasDispatchedHaulingWing(fleet);

  return (
    <DetailSection title="Hostiles here" trailing={order ? (order.type === 'patrol' ? 'patrolling' : 'raiding') : `${groups.length} group${groups.length === 1 ? '' : 's'}`}>
      {groups.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {groups.map(group => (
            <li key={group.id} className="flex items-center gap-3 rounded-lg border border-rose-400/25 bg-rose-400/[0.05] px-3 py-2 font-ui">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-ui-sm font-medium text-ink-strong">{group.name}</span>
                <span className="text-ui-2xs text-ink-subtle">Strength <span className="font-num">{group.strength}</span> · bounty <span className="font-num">{group.bounty.toLocaleString()}</span> ISK</span>
              </span>
              {!order && !moving && canRaid && <ActionButton size="sm" tone="danger" onClick={() => issueRaid(fleet.id, group.id)}>Raid</ActionButton>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-ui text-ui-xs text-ink-muted">No hostiles left in this system.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {order ? (
          <ActionButton size="sm" onClick={() => cancelCombat(fleet.id)}>Stand down</ActionButton>
        ) : !moving ? (
          <ActionButton size="sm" disabled={!canPatrol || locked} onClick={() => issuePatrol(fleet.id)}>Patrol this system</ActionButton>
        ) : null}
        {!order && (!canPatrol || !canRaid) && (
          <span className="font-ui text-ui-2xs text-ink-subtle">
            {!canPatrol ? 'Patrol needs a pilot with Spaceship command II. ' : ''}
            {!canRaid ? 'Raids need Military operations I.' : ''}
          </span>
        )}
      </div>
    </DetailSection>
  );
}

/** <summary>The Orders tab of a fleet's setup: what it is doing now, where it can go with a route preview, its cargo, scanning and hostiles.</summary> */
export function FleetOrdersView({ fleetId }: { fleetId: string }) {
  const state = useGameStore(s => s.state);
  const galaxy = useGalaxy(state.galaxy.seed);
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return null;
  return (
    <div className="flex flex-col gap-5">
      <CurrentOrder fleet={fleet} state={state} galaxy={galaxy} />
      <CargoSection fleet={fleet} state={state} />
      <ThreatSection fleet={fleet} state={state} />
      {!fleet.fleetOrder && (
        <DetailSection title="Move the fleet">
          <MoveFleet fleet={fleet} state={state} galaxy={galaxy} />
        </DetailSection>
      )}
      <ScanSection fleet={fleet} />
    </div>
  );
}
