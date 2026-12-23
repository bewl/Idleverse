import { charterOf, influenceIn, planPoints } from '@/game/paths/charters';
import { pathsAtRank } from '@/game/paths/ranks';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore, type InspectorTarget } from '@/stores/uiStore';
import { getSystemById, systemDistance } from '@/game/galaxy/galaxy.gen';
import { unitsToLy } from '@/game/galaxy/route.logic';
import { NpcTradeHere } from '@/ui/inspector/NpcTradeHere';
import { UNCHARTED_SYSTEM_NAME } from '@/game/galaxy/charted';
import { getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { meets } from '@/game/licences/licences.logic';
import { needsLicence } from '@/game/selectors/licences';
import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { getStandingLabel, getStationInSystem } from '@/game/systems/factions/faction.logic';
import { getFleetStorageCapacity, getFleetStoredCargo } from '@/game/systems/fleet/wings.logic';
import { marketSize, marketTier, type MarketTier } from '@/game/systems/market/marketStock';
import { RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { ActionButton, ArtPicture, ListRow, Meter, SectionLabel, Stat, StatusChip, Timer, type ArtRef, type Status } from '@/ui/primitives';
import { listSystemBelts, SECURITY_LABEL, SECURITY_STATUS, systemIndexFromId } from '@/ui/inspector/inspectorData';
import { fleetArt } from '@/ui/shell/activityArt';
import { PostSection } from '@/ui/inspector/PostSection';
import { beltKey } from '@/game/systems/mining/beltKeys';
import { useFleetSummary } from '@/ui/scene/galaxy/fleetJobHooks';
import { FLEET_STATE_LABEL, FLEET_STATE_STATUS } from '@/ui/features/fleets/fleetsView';
import { describeFleetActivity } from '@/ui/utils/fleetActivity';
import { BeltDangerBoxes, DoHereList, MarketHere } from '@/ui/inspector/SystemDecisionCard';
import { buyBlocker } from '@/game/selectors/buyHere';
import { goodsAt, lotUnits } from '@/game/systems/market/stationGoods';
import { compactNumber } from '@/ui/primitives/compare';
import type { TradeEntry } from '@/ui/scene/galaxy/tradeView';
import { tripFromHqText, useSystemDecision } from '@/ui/inspector/systemDecisionHooks';

export interface InspectorView {
  eyebrow: ReactNode;
  title: ReactNode;
  status: ReactNode;
  /** <summary>The few key facts shown in the compact inspector card, above the full details. Views without one always show their whole body.</summary> */
  summary?: ReactNode;
  body: ReactNode;
  footer: ReactNode;
}

interface InspectorContext {
  onRouteTo?: (systemId: string) => void;
  onTrade?: (entry: TradeEntry) => void;
}

function TradeActions({ systemId, onTrade }: { systemId: string; onTrade?: (entry: TradeEntry) => void }) {
  const canBuy = useGameStore(s => buyBlocker(s.state, systemId) === null);
  const waiting = useGameStore(s => Math.floor(lotUnits(goodsAt(s.state, systemId))));
  if (!onTrade || (!canBuy && waiting === 0)) return null;
  return (
    <div className="flex basis-full gap-2">
      {canBuy && <ActionButton tone="solid" className="flex-1" onClick={() => onTrade({ systemId, view: 'buy' })}>Buy goods here</ActionButton>}
      {waiting > 0 && <ActionButton tone={canBuy ? 'primary' : 'solid'} className="flex-1 !px-2" onClick={() => onTrade({ systemId, view: 'goods' })}>Your goods · {compactNumber(waiting)}</ActionButton>}
    </div>
  );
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

function Stage({ art }: { art: ArtRef }) {
  return (
    <div className="fleet-stage flex h-[112px] items-center justify-center">
      <ArtPicture art={art} width={180} height={100} />
    </div>
  );
}

function BackLink({ systemId, seed }: { systemId: string; seed: number }) {
  const inspect = useUiStore(s => s.inspect);
  const name = getSystemById(seed, systemId)?.name ?? systemId;
  return (
    <button
      type="button"
      className="font-ui text-ui-xs font-semibold text-cyan-300 hover:text-cyan-100"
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
  const [refresh, setRefresh] = useState(0);
  const bumpRefresh = useCallback(() => setRefresh(count => count + 1), []);
  const decision = useSystemDecision(systemId, refresh);
  const canBuy = useGameStore(s => buyBlocker(s.state, systemId) === null);
  const { onTrade } = context;
  const holder = useGameStore(s => s.state.paths?.ground?.[systemId]);
  const charterText = useGameStore(s => {
    const region = getSystemById(s.state.galaxy.seed, systemId)?.regionIndex;
    if (region === undefined) return null;
    const charter = charterOf(s.state, region);
    if (charter) return `Charter · ${planPoints(charter.plan)} of ${charter.points} points spent`;
    const influence = Math.floor(influenceIn(s.state, region));
    return influence > 0 || pathsAtRank(s.state, 5) > 0 ? `No charter · ${influence} influence` : null;
  });

  const system = useMemo(() => getSystemById(seed, systemId), [seed, systemId]);
  const current = useMemo(() => getSystemById(seed, currentSystemId), [seed, currentSystemId]);
  const station = useMemo(() => (system ? getStationInSystem(system, seed, systemIndexFromId(systemId)) : null), [seed, system, systemId]);
  const belts = useMemo(() => (system ? listSystemBelts(system) : []), [system]);
  const crossesTo = useMemo(
    () => (system ? [...new Set(system.crossings.map(id => getSystemById(seed, id).regionName))] : []),
    [seed, system],
  );
  const isCurrent = systemId === currentSystemId;
  const tier = marketTier(marketSize(seed, systemId));
  const distance = system && current ? unitsToLy(systemDistance(current, system)) : null;
  const now = Date.now();
  const minedCount = new Map<string, number>();
  for (const beltId of minedBelts) minedCount.set(beltId, (minedCount.get(beltId) ?? 0) + 1);

  if (!system) {
    return { eyebrow: 'System', title: 'Unknown system', status: null, body: null, footer: null };
  }

  if (!visited && !isCurrent) {
    return {
      eyebrow: 'Uncharted space',
      title: UNCHARTED_SYSTEM_NAME,
      status: (
        <div className="flex flex-wrap gap-1.5">
          <StatusChip status="idle">Uncharted</StatusChip>
          {warpTarget === systemId && <StatusChip status="pending">Warp target</StatusChip>}
        </div>
      ),
      summary: (
        <>
          <dl className="grid grid-cols-4 gap-3 px-4 pt-3">
            <Stat label="Distance" value={distance === null ? '—' : distance.toFixed(1)} meta="light years" />
          </dl>
          <p className="px-4 pt-3 font-ui text-ui-sm text-ink-subtle">
            Nothing is known about this system yet. Fly there, or send a fleet to or through it, to chart it.
          </p>
        </>
      ),
      body: null,
      footer: (
        <>
          <ActionButton tone="primary" size="sm" onClick={() => initiateWarp(systemId)} disabled={warpTarget === systemId}>
            Set course
          </ActionButton>
          {context.onRouteTo && (
            <ActionButton size="sm" onClick={() => context.onRouteTo?.(systemId)}>
              Route here
            </ActionButton>
          )}
        </>
      ),
    };
  }

  return {
    eyebrow: system.regionName || 'System',
    title: system.name,
    status: (
      <div className="flex flex-wrap gap-1.5">
        <StatusChip status={SECURITY_STATUS[system.security]}>{SECURITY_LABEL[system.security]}</StatusChip>
        {isCurrent && <StatusChip status="active">You are here</StatusChip>}
        {homeSystemId === systemId && <StatusChip status="queued">HQ</StatusChip>}
        {warpTarget === systemId && <StatusChip status="pending">Warp target</StatusChip>}
        {crossesTo.length > 0 && <StatusChip status="pending">Border crossing</StatusChip>}
      </div>
    ),
    summary: (
      <>
      <div className="flex flex-col gap-0.5 px-4 pt-3">
        <p className="font-ui text-ui-sm text-ink">
          {(decision && tripFromHqText(decision)) ?? (distance === null || isCurrent ? 'Where you are' : `${distance.toFixed(1)} light years away`)}
        </p>
        <p className="font-ui text-ui-xs text-ink-subtle">
          {station ? `${station.name} · ${FACTION_DEFINITIONS[station.factionId]?.name ?? station.factionId} · ` : 'No station · '}
          {MARKET_TIER_LABEL[tier].name} market, {MARKET_TIER_LABEL[tier].meta}
        </p>
        {holder && <p className="font-ui text-ui-xs text-ink-subtle">Held by {FACTION_DEFINITIONS[holder as keyof typeof FACTION_DEFINITIONS]?.name ?? holder}</p>}
        {charterText && (
          <button type="button" className="self-start font-ui text-ui-xs text-cyan-300 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400" onClick={() => {
            useUiStore.getState().setPanelState('paths', { tab: 'charters', regionIndex: system.regionIndex });
            useUiStore.getState().navigate('paths');
          }}>{system.regionName}: {charterText}</button>
        )}
      </div>
      {decision && <DoHereList decision={decision} onRan={bumpRefresh} />}
      {decision && <MarketHere decision={decision} onBuy={canBuy && onTrade ? good => onTrade({ systemId, view: 'buy', good }) : undefined} />}
      <NpcTradeHere systemId={systemId} />
      {decision && <BeltDangerBoxes decision={decision} />}
      {crossesTo.length > 0 && (
        <p className="px-4 pt-2 font-ui text-ui-sm text-ink-subtle">
          One of the few places to jump across the controlled border into {crossesTo.join(' and ')}.
        </p>
      )}
      </>
    ),
    body: (
      <>

        {belts.length > 0 && (
          <>
            <SectionLabel trailing={belts.length}>Belts</SectionLabel>
            {belts.map(belt => {
              const def = ORE_BELTS[belt.beltId];
              const respawnAt = beltRespawnAt[beltKey(systemId, belt.beltId)] ?? 0;
              const depleted = respawnAt > now;
              const miners = minedCount.get(belt.beltId) ?? 0;
              const status: Status = depleted ? 'queued' : miners > 0 ? 'active' : 'idle';
              return (
                <ListRow
                  key={`${belt.bodyId}:${belt.beltId}`}
                  leading={<ArtPicture art={{ good: def?.outputs[0]?.resourceId ?? '' }} width={40} height={36} />}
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
              leading={<ArtPicture art={{ place: 'station' }} width={48} height={36} />}
              title={station.name}
              subtitle={FACTION_DEFINITIONS[station.factionId]?.name ?? station.factionId}
              status="done"
              onSelect={() => inspect({ kind: 'station', id: station.id, systemId })}
            />
          </>
        )}

        <PostSection systemId={systemId} />

        {fleetsHere.length > 0 && (
          <>
            <SectionLabel trailing={fleetsHere.length}>Your fleets here</SectionLabel>
            {fleetsHere.map(entry => {
              const [id, name, ships, moving, fighting] = entry.split('|');
              const status: Status = fighting === '1' ? 'danger' : moving === '1' ? 'active' : 'idle';
              return (
                <ListRow
                  key={id}
                  leading={<ArtPicture art={fleetArt(id)} width={48} height={36} />}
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
              return <ListRow key={id} title={name} leading={<ArtPicture art={{ place: 'combat' }} width={48} height={32} />} status="danger" value={`STR ${strength}`} />;
            })}
          </>
        )}
      </>
    ),
    footer: (
      <>
        <TradeActions systemId={systemId} onTrade={onTrade} />
        {!isCurrent && (
          <ActionButton tone={canBuy ? 'secondary' : 'primary'} size="sm" onClick={() => initiateWarp(systemId)} disabled={warpTarget === systemId}>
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
  const respawnAt = useGameStore(s => s.state.systems.mining.beltRespawnAt[beltKey(systemId, beltId)] ?? 0);
  const pool = useGameStore(s => s.state.systems.mining.beltPool[beltKey(systemId, beltId)]);
  const richnessOverride = useGameStore(s => s.state.galaxy.beltRichnessOverride?.[systemId]?.[beltId]);
  const locked = useGameStore(s => !meets(s.state, ORE_BELTS[beltId]?.requiredLicence));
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
  const req = def?.requiredLicence;
  const status: Status = depleted ? 'queued' : miners.length > 0 ? 'active' : locked ? 'pending' : 'idle';

  return {
    eyebrow: <BackLink systemId={systemId} seed={seed} />,
    title: def?.name ?? beltId,
    status: (
      <div className="flex flex-wrap gap-1.5">
        <StatusChip status={status}>{depleted ? 'Respawning' : miners.length > 0 ? `${miners.length} mining` : locked ? 'Licence required' : 'Unworked'}</StatusChip>
        {belt && <StatusChip status="idle">{belt.bodyName}</StatusChip>}
      </div>
    ),
    body: def ? (
      <>
        <Stage art={{ good: def.outputs[0]?.resourceId ?? '' }} />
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
            leading={<ArtPicture art={{ good: output.resourceId }} width={40} height={36} />}
            title={RESOURCE_REGISTRY[output.resourceId]?.name ?? output.resourceId}
            value={`${(output.baseRate * richness).toFixed(2)}/s`}
            subtitle="base rate per miner, before bonuses"
          />
        ))}
        {req && (
          <>
            <SectionLabel>Requirement</SectionLabel>
            <ListRow
              title={needsLicence(req)}
              subtitle={locked ? 'Not held' : 'Held'}
              status={locked ? 'pending' : 'done'}
            />
          </>
        )}
        <p className="px-4 pt-3 font-ui text-ui-xs text-ink-subtle">{def.description}</p>
      </>
    ) : null,
    footer: locked && req ? <BuyLicenceButton id={req.id} named /> : (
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
  const modifiers = useGameStore(s => s.state.modifiers);
  const navigate = useUiStore(s => s.navigate);
  const inspect = useUiStore(s => s.inspect);
  const summary = useFleetSummary(fleetId);
  const activity = useGameStore(s => {
    const live = s.state.systems.fleet.fleets[fleetId];
    return live ? describeFleetActivity(s.state, live, id => getSystemById(s.state.galaxy.seed, id)?.name ?? id).detail : '';
  });

  if (!fleet) {
    return { eyebrow: 'Fleet', title: 'Fleet not found', status: null, body: null, footer: null };
  }

  const order = fleet.fleetOrder;
  const legs = order ? Math.max(0, order.route.length - 1) : 0;
  const location = getSystemById(seed, fleet.currentSystemId)?.name ?? fleet.currentSystemId;
  const destination = order ? (getSystemById(seed, order.destinationSystemId)?.name ?? order.destinationSystemId) : null;
  const capacity = getFleetStorageCapacity(fleet, ships, pilots, modifiers);
  const stored = getFleetStoredCargo(fleet);
  const state = summary?.state ?? (fleet.combatOrder ? 'combat' : order ? 'transit' : 'idle');
  const status: Status = summary?.stall ? 'pending' : FLEET_STATE_STATUS[state];
  const legEndsAt = order && order.legDurationSeconds ? order.legDepartedAt + order.legDurationSeconds * 1000 : null;

  return {
    eyebrow: 'Fleet',
    title: fleet.name,
    status: (
      <div className="flex flex-wrap gap-1.5">
        <StatusChip status={status}>{summary?.stall ? 'Stopped' : FLEET_STATE_LABEL[state]}</StatusChip>
      </div>
    ),
    body: (
      <>
        <Stage art={fleetArt(fleetId)} />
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
          subtitle={activity || (order && destination ? `Heading to ${destination}` : 'Waiting for orders')}
          status={status}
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

function useStationView(systemId: string, context: InspectorContext): InspectorView {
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
        {isHome && <StatusChip status="queued">HQ</StatusChip>}
        {!isHome && registered && <StatusChip status="done">Registered</StatusChip>}
        {docked && <StatusChip status="active">Docked</StatusChip>}
        {!canDock && <StatusChip status="danger">Docking denied</StatusChip>}
      </div>
    ),
    body: (
      <>
        <Stage art={{ place: 'station' }} />
        <dl className="grid grid-cols-3 gap-3 px-4 pt-3">
          <Stat label="Standing" value={getStandingLabel(rep)} meta={`${rep} rep`} tone={rep < 0 ? 'negative' : rep >= 100 ? 'positive' : 'default'} />
          {isHome || registered ? (
            <Stat label="Register" value="Done" meta={isHome ? 'HQ' : 'registered'} tone="positive" />
          ) : (
            <Stat label="Register" value={formatCredits(station.registrationCost)} meta={credits >= station.registrationCost ? 'affordable' : 'short on marks'} tone={credits >= station.registrationCost ? 'default' : 'warning'} />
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
      <>
        <TradeActions systemId={systemId} onTrade={context.onTrade} />
        <ActionButton size="sm" onClick={() => enterSystem(systemId)}>
          Open system
        </ActionButton>
      </>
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

function StationTarget({ systemId, context, children }: { systemId: string; context: InspectorContext; children: ViewRenderer }) {
  return <>{children(useStationView(systemId, context))}</>;
}

interface InspectorTargetViewProps {
  target: InspectorTarget;
  onRouteTo?: (systemId: string) => void;
  /** <summary>Opens the Trade tab on one of its views; without it the views show no trade buttons.</summary> */
  onTrade?: (entry: TradeEntry) => void;
  children: ViewRenderer;
}

export function InspectorTargetView({ target, onRouteTo, onTrade, children }: InspectorTargetViewProps) {
  const context: InspectorContext = { onRouteTo, onTrade };
  if (target.kind === 'belt' && target.systemId) {
    return <BeltTarget key={`belt:${target.systemId}:${target.id}`} beltId={target.id} systemId={target.systemId}>{children}</BeltTarget>;
  }
  if (target.kind === 'fleet') {
    return <FleetTarget key={`fleet:${target.id}`} fleetId={target.id}>{children}</FleetTarget>;
  }
  if (target.kind === 'station' && target.systemId) {
    return <StationTarget key={`station:${target.systemId}`} systemId={target.systemId} context={context}>{children}</StationTarget>;
  }
  const systemId = target.kind === 'system' ? target.id : target.systemId ?? target.id;
  return <SystemTarget key={`system:${systemId}`} systemId={systemId} context={context}>{children}</SystemTarget>;
}
