import { useMemo, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore, type InspectorTarget } from '@/stores/uiStore';
import { getSystemById, systemDistance } from '@/game/galaxy/galaxy.gen';
import { unitsToLy } from '@/game/galaxy/route.logic';
import { getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { getStandingLabel, getStationInSystem } from '@/game/systems/factions/faction.logic';
import { getFleetStorageCapacity, getFleetStoredCargo } from '@/game/systems/fleet/wings.logic';
import { marketSize, marketTier, type MarketTier } from '@/game/systems/market/marketStock';
import { RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { ActionButton, ListRow, Meter, SectionLabel, Stat, StatusChip, Timer, type Status } from '@/ui/primitives';
import { listSystemBelts, SECURITY_LABEL, SECURITY_STATUS, systemIndexFromId } from '@/ui/inspector/inspectorData';

export interface InspectorView {
  eyebrow: ReactNode;
  title: ReactNode;
  status: ReactNode;
  body: ReactNode;
  footer: ReactNode;
}

interface InspectorContext {
  onRouteTo?: (systemId: string) => void;
}

/** <summary>How the Intel tab names each market size: an outpost one ship can sway, a town, or a hub that takes a fleet.</summary> */
const MARKET_TIER_LABEL: Record<MarketTier, { name: string; meta: string }> = {
  outpost: { name: 'Outpost', meta: 'easy to sway' },
  town: { name: 'Town', meta: 'takes a few ships' },
  hub: { name: 'Hub', meta: 'takes a fleet' },
};

function useSeed(): number {
  return useGameStore(s => s.state.galaxy.seed);
}

function useCurrentSystemId(): string {
  return useGameStore(s => s.state.galaxy.currentSystemId);
}

function BackLink({ systemId, seed }: { systemId: string; seed: number }) {
  const inspect = useUiStore(s => s.inspect);
  const name = getSystemById(seed, systemId)?.name ?? systemId;
  return (
    <button
      type="button"
      className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-cyan-300 hover:text-cyan-100"
      onClick={() => inspect({ kind: 'system', id: systemId, systemId })}
    >
      ← {name}
    </button>
  );
}

function useSystemView(systemId: string, context: InspectorContext): InspectorView {
  const seed = useSeed();
  const currentSystemId = useCurrentSystemId();
  const visited = useGameStore(s => !!s.state.galaxy.visitedSystems[systemId]);
  const warpTarget = useGameStore(s => s.state.galaxy.warp?.toSystemId ?? null);
  const beltRespawnAt = useGameStore(s => s.state.systems.mining.beltRespawnAt);
  const homeSystemId = useGameStore(s => s.state.systems.factions.homeStationSystemId);
  const fleetsHere = useGameStore(useShallow(s => Object.values(s.state.systems.fleet.fleets)
    .filter(fleet => fleet.currentSystemId === systemId)
    .map(fleet => `${fleet.id}|${fleet.name}|${fleet.shipIds.length}|${fleet.fleetOrder ? 1 : 0}|${fleet.combatOrder ? 1 : 0}`)));
  const minedBelts = useGameStore(useShallow(s => Object.values(s.state.systems.fleet.ships)
    .filter(ship => ship.systemId === systemId && ship.activity === 'mining' && !!ship.assignedBeltId)
    .map(ship => ship.assignedBeltId as string)));
  const threats = useGameStore(useShallow(s => getAliveNpcGroupsInSystem(s.state, systemId).map(group => `${group.id}|${group.name}|${group.strength}`)));
  const initiateWarp = useGameStore(s => s.initiateWarp);
  const enterSystem = useUiStore(s => s.enterSystem);
  const inspect = useUiStore(s => s.inspect);

  const system = useMemo(() => getSystemById(seed, systemId), [seed, systemId]);
  const current = useMemo(() => getSystemById(seed, currentSystemId), [seed, currentSystemId]);
  const station = useMemo(() => (system ? getStationInSystem(system, seed, systemIndexFromId(systemId)) : null), [seed, system, systemId]);
  const belts = useMemo(() => (system ? listSystemBelts(system) : []), [system]);
  const isCurrent = systemId === currentSystemId;
  const tier = marketTier(marketSize(seed, systemId));
  const distance = system && current ? unitsToLy(systemDistance(current, system)) : null;
  const now = Date.now();
  const minedCount = new Map<string, number>();
  for (const beltId of minedBelts) minedCount.set(beltId, (minedCount.get(beltId) ?? 0) + 1);

  if (!system) {
    return { eyebrow: 'System', title: 'Unknown system', status: null, body: null, footer: null };
  }

  return {
    eyebrow: system.regionName || 'System',
    title: visited || isCurrent ? system.name : `${system.name} (unvisited)`,
    status: (
      <div className="flex flex-wrap gap-1.5">
        <StatusChip status={SECURITY_STATUS[system.security]}>{SECURITY_LABEL[system.security]}</StatusChip>
        {isCurrent && <StatusChip status="active">You are here</StatusChip>}
        {homeSystemId === systemId && <StatusChip status="queued">Corp HQ</StatusChip>}
        {warpTarget === systemId && <StatusChip status="pending">Warp target</StatusChip>}
      </div>
    ),
    body: (
      <>
        <dl className="grid grid-cols-4 gap-3 px-4 pt-3">
          <Stat label="Distance" value={distance === null || isCurrent ? '—' : `${distance.toFixed(1)}`} meta={isCurrent ? 'current' : 'light years'} />
          <Stat label="Belts" value={belts.length} meta={`${system.bodies.length} bodies`} />
          <Stat label="Threats" value={threats.length} tone={threats.length > 0 ? 'negative' : 'default'} meta={threats.length > 0 ? 'hostiles' : 'quiet'} />
          <Stat label="Market" value={MARKET_TIER_LABEL[tier].name} meta={MARKET_TIER_LABEL[tier].meta} />
        </dl>

        {belts.length > 0 && (
          <>
            <SectionLabel trailing={belts.length}>Belts</SectionLabel>
            {belts.map(belt => {
              const def = ORE_BELTS[belt.beltId];
              const respawnAt = beltRespawnAt[belt.beltId] ?? 0;
              const depleted = respawnAt > now;
              const miners = minedCount.get(belt.beltId) ?? 0;
              const status: Status = depleted ? 'queued' : miners > 0 ? 'active' : 'idle';
              return (
                <ListRow
                  key={`${belt.bodyId}:${belt.beltId}`}
                  title={def?.name ?? belt.beltId}
                  subtitle={`${belt.bodyName} · richness ×${belt.richness.toFixed(2)}${miners > 0 ? ` · ${miners} mining` : ''}`}
                  status={status}
                  value={depleted && def ? <Timer endsAt={respawnAt} durationSeconds={def.respawnSeconds} label={`${def.name} respawn`} showMeter={false} /> : undefined}
                  onSelect={() => inspect({ kind: 'belt', id: belt.beltId, systemId })}
                />
              );
            })}
          </>
        )}

        {station && (
          <>
            <SectionLabel>Station</SectionLabel>
            <ListRow
              title={station.name}
              subtitle={FACTION_DEFINITIONS[station.factionId]?.name ?? station.factionId}
              status="done"
              onSelect={() => inspect({ kind: 'station', id: station.id, systemId })}
            />
          </>
        )}

        {fleetsHere.length > 0 && (
          <>
            <SectionLabel trailing={fleetsHere.length}>Your fleets here</SectionLabel>
            {fleetsHere.map(entry => {
              const [id, name, ships, moving, fighting] = entry.split('|');
              const status: Status = fighting === '1' ? 'danger' : moving === '1' ? 'active' : 'idle';
              return (
                <ListRow
                  key={id}
                  title={name}
                  subtitle={`${ships} ship${ships === '1' ? '' : 's'}${moving === '1' ? ' · departing' : ''}${fighting === '1' ? ' · in combat' : ''}`}
                  status={status}
                  onSelect={() => inspect({ kind: 'fleet', id, systemId })}
                />
              );
            })}
          </>
        )}

        {threats.length > 0 && (
          <>
            <SectionLabel trailing={threats.length}>Hostiles</SectionLabel>
            {threats.map(entry => {
              const [id, name, strength] = entry.split('|');
              return <ListRow key={id} title={name} status="danger" value={`STR ${strength}`} />;
            })}
          </>
        )}
      </>
    ),
    footer: (
      <>
        {!isCurrent && (
          <ActionButton tone="primary" size="sm" onClick={() => initiateWarp(systemId)} disabled={warpTarget === systemId}>
            Set course
          </ActionButton>
        )}
        {context.onRouteTo && !isCurrent && (
          <ActionButton size="sm" onClick={() => context.onRouteTo?.(systemId)}>
            Route here
          </ActionButton>
        )}
        <ActionButton size="sm" onClick={() => enterSystem(systemId)}>
          Open system
        </ActionButton>
      </>
    ),
  };
}

function useBeltView(beltId: string, systemId: string): InspectorView {
  const seed = useSeed();
  const respawnAt = useGameStore(s => s.state.systems.mining.beltRespawnAt[beltId] ?? 0);
  const pool = useGameStore(s => s.state.systems.mining.beltPool[beltId]);
  const richnessOverride = useGameStore(s => s.state.galaxy.beltRichnessOverride?.[systemId]?.[beltId]);
  const skillLevel = useGameStore(s => {
    const req = ORE_BELTS[beltId]?.requiredSkill;
    return req ? (s.state.systems.skills.levels[req.skillId] ?? 0) : 0;
  });
  const miners = useGameStore(useShallow(s => Object.values(s.state.systems.fleet.ships)
    .filter(ship => ship.systemId === systemId && ship.assignedBeltId === beltId && ship.activity === 'mining')
    .map(ship => ship.id)));
  const enterSystem = useUiStore(s => s.enterSystem);

  const def = ORE_BELTS[beltId];
  const system = getSystemById(seed, systemId);
  const belt = system ? listSystemBelts(system).find(entry => entry.beltId === beltId) : undefined;
  const richness = richnessOverride ?? belt?.richness ?? 1;
  const depleted = respawnAt > Date.now();
  const remaining = def ? (pool ?? def.poolSize) : 0;
  const req = def?.requiredSkill;
  const locked = req ? skillLevel < req.minLevel : false;
  const status: Status = depleted ? 'queued' : miners.length > 0 ? 'active' : locked ? 'pending' : 'idle';

  return {
    eyebrow: <BackLink systemId={systemId} seed={seed} />,
    title: def?.name ?? beltId,
    status: (
      <div className="flex flex-wrap gap-1.5">
        <StatusChip status={status}>{depleted ? 'Respawning' : miners.length > 0 ? `${miners.length} mining` : locked ? 'Skill required' : 'Unworked'}</StatusChip>
        {belt && <StatusChip status="idle">{belt.bodyName}</StatusChip>}
      </div>
    ),
    body: def ? (
      <>
        <dl className="grid grid-cols-3 gap-3 px-4 pt-3">
          <Stat label="Richness" value={`×${richness.toFixed(2)}`} tone={richness >= 1.2 ? 'positive' : 'default'} />
          <Stat label="Pool" value={formatResourceAmount(remaining, 0)} meta={`of ${formatResourceAmount(def.poolSize, 0)}`} />
          <Stat label="Tier" value={def.securityTier.replace('sec', '')} meta="security" />
        </dl>
        <div className="px-4 pt-3">
          {depleted ? (
            <Timer endsAt={respawnAt} durationSeconds={def.respawnSeconds} label="Belt respawn" status="queued" />
          ) : (
            <Meter value={def.poolSize > 0 ? remaining / def.poolSize : 0} label="Ore remaining" status={remaining / def.poolSize < 0.2 ? 'pending' : 'active'} showValue />
          )}
        </div>
        <SectionLabel>Yields</SectionLabel>
        {def.outputs.map(output => (
          <ListRow
            key={output.resourceId}
            title={RESOURCE_REGISTRY[output.resourceId]?.name ?? output.resourceId}
            value={`${(output.baseRate * richness).toFixed(2)}/s`}
            subtitle="base rate per miner, before bonuses"
          />
        ))}
        {req && (
          <>
            <SectionLabel>Requirement</SectionLabel>
            <ListRow
              title={`${SKILL_DEFINITIONS[req.skillId]?.name ?? req.skillId} ${req.minLevel}`}
              subtitle={locked ? `You have level ${skillLevel}` : 'Met'}
              status={locked ? 'pending' : 'done'}
            />
          </>
        )}
        <p className="px-4 pt-3 font-ui text-ui-xs text-ink-subtle">{def.description}</p>
      </>
    ) : null,
    footer: (
      <ActionButton tone="primary" size="sm" onClick={() => enterSystem(systemId)}>
        Assign miners in system
      </ActionButton>
    ),
  };
}

function useFleetView(fleetId: string): InspectorView {
  const seed = useSeed();
  const fleet = useGameStore(s => s.state.systems.fleet.fleets[fleetId]);
  const ships = useGameStore(s => s.state.systems.fleet.ships);
  const pilots = useGameStore(s => s.state.systems.fleet.pilots);
  const navigate = useUiStore(s => s.navigate);
  const inspect = useUiStore(s => s.inspect);

  if (!fleet) {
    return { eyebrow: 'Fleet', title: 'Fleet not found', status: null, body: null, footer: null };
  }

  const order = fleet.fleetOrder;
  const legs = order ? Math.max(0, order.route.length - 1) : 0;
  const location = getSystemById(seed, fleet.currentSystemId)?.name ?? fleet.currentSystemId;
  const destination = order ? (getSystemById(seed, order.destinationSystemId)?.name ?? order.destinationSystemId) : null;
  const capacity = getFleetStorageCapacity(fleet, ships, pilots);
  const stored = getFleetStoredCargo(fleet);
  const status: Status = fleet.combatOrder ? 'danger' : order ? 'active' : 'idle';
  const legEndsAt = order && order.legDurationSeconds ? order.legDepartedAt + order.legDurationSeconds * 1000 : null;

  return {
    eyebrow: 'Fleet',
    title: fleet.name,
    status: (
      <div className="flex flex-wrap gap-1.5">
        <StatusChip status={status}>{fleet.combatOrder ? 'In combat' : order ? 'In transit' : 'Holding'}</StatusChip>
        <StatusChip status="idle">{fleet.doctrine}</StatusChip>
      </div>
    ),
    body: (
      <>
        <dl className="grid grid-cols-3 gap-3 px-4 pt-3">
          <Stat label="Ships" value={fleet.shipIds.length} meta={`${fleet.wings.length} wings`} />
          <Stat label="Jump" value={fleet.maxJumpRangeLY.toFixed(0)} meta="LY range" />
          <Stat label="Hold" value={capacity > 0 ? `${Math.round((stored / capacity) * 100)}%` : '—'} tone={capacity > 0 && stored / capacity >= 0.9 ? 'warning' : 'default'} meta={capacity > 0 ? `${formatResourceAmount(stored, 0)} m³` : 'no cargo'} />
        </dl>
        {capacity > 0 && (
          <div className="px-4 pt-3">
            <Meter value={stored / capacity} label="Fleet ore hold" status={stored / capacity >= 0.9 ? 'pending' : 'active'} />
          </div>
        )}
        <SectionLabel>Location</SectionLabel>
        <ListRow
          title={location}
          subtitle={order && destination ? `Heading to ${destination}` : 'Stationary'}
          status={order ? 'active' : 'idle'}
          onSelect={() => inspect({ kind: 'system', id: fleet.currentSystemId, systemId: fleet.currentSystemId })}
        />
        {order && destination && (
          <ListRow
            title={`Jump ${Math.min(order.currentLeg + 1, legs)} of ${legs}`}
            subtitle={`Destination ${destination}`}
            status="active"
            detail={legEndsAt ? <Timer endsAt={legEndsAt} durationSeconds={order.legDurationSeconds ?? 0} label="Current jump" /> : undefined}
            onSelect={() => inspect({ kind: 'system', id: order.destinationSystemId, systemId: order.destinationSystemId })}
          />
        )}
        {fleet.wings.length > 0 && (
          <>
            <SectionLabel trailing={fleet.wings.length}>Wings</SectionLabel>
            {fleet.wings.map(wing => (
              <ListRow
                key={wing.id}
                title={wing.name}
                subtitle={`${wing.type} · ${wing.shipIds.length} ship${wing.shipIds.length === 1 ? '' : 's'}${wing.isDispatched ? ' · hauling' : ''}`}
                status={wing.isDispatched ? 'pending' : wing.shipIds.length > 0 ? 'active' : 'idle'}
              />
            ))}
          </>
        )}
      </>
    ),
    footer: (
      <ActionButton tone="primary" size="sm" onClick={() => navigate('fleet', { entityType: 'fleet', entityId: fleetId })}>
        Manage fleet
      </ActionButton>
    ),
  };
}

function useStationView(systemId: string): InspectorView {
  const seed = useSeed();
  const factions = useGameStore(s => s.state.systems.factions);
  const credits = useGameStore(s => s.state.resources['credits'] ?? 0);
  const enterSystem = useUiStore(s => s.enterSystem);

  const system = getSystemById(seed, systemId);
  const station = system ? getStationInSystem(system, seed, systemIndexFromId(systemId)) : null;

  if (!station) {
    return { eyebrow: <BackLink systemId={systemId} seed={seed} />, title: 'No station', status: null, body: null, footer: null };
  }

  const faction = FACTION_DEFINITIONS[station.factionId];
  const rep = factions.rep[station.factionId] ?? 0;
  const isHome = factions.homeStationId === station.id;
  const registered = factions.registeredStations.includes(station.id);
  const docked = factions.dockedStationId === station.id;
  const canDock = rep >= station.minRepToDock;

  return {
    eyebrow: <BackLink systemId={systemId} seed={seed} />,
    title: station.name,
    status: (
      <div className="flex flex-wrap gap-1.5">
        {isHome && <StatusChip status="queued">Corp HQ</StatusChip>}
        {!isHome && registered && <StatusChip status="done">Registered</StatusChip>}
        {docked && <StatusChip status="active">Docked</StatusChip>}
        {!canDock && <StatusChip status="danger">Docking denied</StatusChip>}
      </div>
    ),
    body: (
      <>
        <dl className="grid grid-cols-3 gap-3 px-4 pt-3">
          <Stat label="Standing" value={getStandingLabel(rep)} meta={`${rep} rep`} tone={rep < 0 ? 'negative' : rep >= 100 ? 'positive' : 'default'} />
          {isHome || registered ? (
            <Stat label="Register" value="Done" meta={isHome ? 'corp HQ' : 'registered'} tone="positive" />
          ) : (
            <Stat label="Register" value={formatCredits(station.registrationCost)} meta={credits >= station.registrationCost ? 'affordable' : 'short on ISK'} tone={credits >= station.registrationCost ? 'default' : 'warning'} />
          )}
          <Stat label="Factory" value={`+${Math.round(station.manufacturingSpeedBonus * 100)}%`} meta="build speed" />
        </dl>
        <SectionLabel>Faction</SectionLabel>
        <ListRow title={faction?.name ?? station.factionId} subtitle={`Registration needs ${station.registrationRepRequired} rep · docking ${station.minRepToDock}`} status={rep >= station.registrationRepRequired ? 'done' : 'pending'} />
        <SectionLabel trailing={station.services.length}>Services</SectionLabel>
        <div className="flex flex-wrap gap-1.5 px-4">
          {station.services.map(service => <StatusChip key={service} status="idle">{service}</StatusChip>)}
        </div>
      </>
    ),
    footer: (
      <ActionButton tone="primary" size="sm" onClick={() => enterSystem(systemId)}>
        Open system
      </ActionButton>
    ),
  };
}

type ViewRenderer = (view: InspectorView) => ReactNode;

function SystemTarget({ systemId, context, children }: { systemId: string; context: InspectorContext; children: ViewRenderer }) {
  return <>{children(useSystemView(systemId, context))}</>;
}

function BeltTarget({ beltId, systemId, children }: { beltId: string; systemId: string; children: ViewRenderer }) {
  return <>{children(useBeltView(beltId, systemId))}</>;
}

function FleetTarget({ fleetId, children }: { fleetId: string; children: ViewRenderer }) {
  return <>{children(useFleetView(fleetId))}</>;
}

function StationTarget({ systemId, children }: { systemId: string; children: ViewRenderer }) {
  return <>{children(useStationView(systemId))}</>;
}

interface InspectorTargetViewProps {
  target: InspectorTarget;
  onRouteTo?: (systemId: string) => void;
  children: ViewRenderer;
}

export function InspectorTargetView({ target, onRouteTo, children }: InspectorTargetViewProps) {
  const context: InspectorContext = { onRouteTo };
  if (target.kind === 'belt' && target.systemId) {
    return <BeltTarget key={`belt:${target.systemId}:${target.id}`} beltId={target.id} systemId={target.systemId}>{children}</BeltTarget>;
  }
  if (target.kind === 'fleet') {
    return <FleetTarget key={`fleet:${target.id}`} fleetId={target.id}>{children}</FleetTarget>;
  }
  if (target.kind === 'station' && target.systemId) {
    return <StationTarget key={`station:${target.systemId}`} systemId={target.systemId}>{children}</StationTarget>;
  }
  const systemId = target.kind === 'system' ? target.id : target.systemId ?? target.id;
  return <SystemTarget key={`system:${systemId}`} systemId={systemId} context={context}>{children}</SystemTarget>;
}
