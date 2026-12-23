import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { StarSystem } from '@/types/galaxy.types';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { getStandingLabel } from '@/game/systems/factions/faction.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import {
  ANOMALY_LABEL,
  BODY_LABEL,
  beltDeposits,
  readyMiningWings,
  systemStructures,
  visibleAnomalies,
  wingRateAt,
  type BeltDeposit,
  type ReadyWing,
} from '@/game/selectors/system';
import type { FleetSummary } from '@/game/selectors/fleets';
import { ActionButton, ArtPicture, CloseIcon, GoodArt, IconButton, Meter, StatusChip, Switch, cx, formatCountdown, formatPercent, useNow, type ArtRef } from '@/ui/primitives';
import { SelectField } from '@/ui/features/fleets/rosterParts';
import { systemIndexFromId } from '@/ui/inspector/inspectorData';
import { oreColor, type SystemSelection } from '@/ui/scene/system/chartModel';
import { starKindLabel } from '@/game/galaxy/starProfile';
import type { SystemNeighbour } from '@/game/selectors/systemLanes';
import { secColor, secLabel } from '@/ui/scene/galaxy/galaxyMap.model';
import { getFleetScanStrength, scanPercentPerSecond } from '@/game/systems/fleet/exploration.logic';
import { isScanningHere } from '@/game/systems/fleet/survey.logic';
import { SITE_RETRY_MS, canWorkSite, isSiteWaiting, siteGuardian } from '@/game/systems/fleet/sites.logic';
import { avoidsGuards, isGuarded, signalScanRate } from '@/game/tree/siteRules';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { getSystemById } from '@/game/galaxy/galaxy.gen';

function perSecond(value: number): string {
  return `${value.toFixed(value >= 10 ? 1 : 2)}/s`;
}

function richnessWord(richness: number): string {
  if (richness >= 1.35) return 'rich';
  if (richness <= 0.85) return 'thin';
  return 'average';
}

const FLEET_STATE_LABEL: Record<FleetSummary['state'], string> = {
  mining: 'Mining',
  hauling: 'Hauling',
  transit: 'Travelling',
  combat: 'In combat',
  exploring: 'Exploring',
  idle: 'Idle',
};

function CardShell({ art, title, meta, onClose, children }: { art?: ArtRef; title: string; meta?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex max-h-full flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-400/20 bg-gradient-to-b from-[rgba(14,22,40,0.95)] to-[rgba(8,12,24,0.95)] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
    >
      {art && (
        <div className="fleet-stage -mx-4 -mt-4 flex h-[104px] shrink-0 items-center justify-center">
          <ArtPicture art={art} width={170} height={94} />
        </div>
      )}
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="font-ui text-[17px] font-semibold leading-tight text-ink-strong">{title}</h2>
          {meta && <div className="font-ui text-ui-xs text-ink-muted">{meta}</div>}
        </div>
        <IconButton label="Close" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      {children}
    </section>
  );
}

function DepositRow({
  deposit,
  wings,
  systemId,
  inWarp,
}: {
  deposit: BeltDeposit;
  wings: ReadyWing[];
  systemId: string;
  inWarp: boolean;
}) {
  const now = useNow();
  const assign = useGameStore(s => s.assignWingToMiningBelt);
  const navigate = useUiStore(s => s.navigate);
  const [wingId, setWingId] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const choice = wings.find(wing => wing.wingId === wingId) ?? wings.find(wing => wing.currentBeltId !== deposit.beltId) ?? wings[0] ?? null;
  const alreadyHere = !!choice && choice.currentBeltId === deposit.beltId;
  const estimate = useGameStore(s => (choice && !alreadyHere ? wingRateAt(s.state, choice.fleetId, choice.wingId, deposit.beltId) : null));

  useEffect(() => {
    setFeedback(null);
  }, [deposit.beltId, systemId]);

  const send = () => {
    if (!choice) return;
    const ok = assign(choice.fleetId, choice.wingId, deposit.beltId);
    setFeedback(ok
      ? { ok: true, text: `${choice.wingName} is now mining ${deposit.name}.` }
      : { ok: false, text: `${choice.wingName} could not start here. Check it has pilots and is not travelling.` });
  };

  let line: ReactNode;
  if (deposit.status === 'locked') line = <>Needs <span className="text-amber-200">{deposit.lockedBy}</span> to mine.</>;
  else if (deposit.status === 'depleted') line = <>Mined out. Grows back in <span className="font-num">{formatCountdown(Math.max(0, ((deposit.respawnAt ?? now) - now) / 1000))}</span>.</>;
  else if (deposit.status === 'mining') line = <>{deposit.miningWingNames.join(', ')} mining · <span className="font-num text-emerald-300">{perSecond(deposit.ratePerSecond)}</span></>;
  else if (choice && estimate !== null) line = <>{choice.wingName} would mine about <span className="font-num text-emerald-300">{perSecond(estimate)}</span> here.</>;
  else line = <>Nobody is mining here.</>;

  const canSend = deposit.status !== 'locked' && deposit.status !== 'depleted' && !inWarp;

  return (
    <div
      className={cx('flex flex-col gap-2 rounded-xl border px-3 py-2.5', deposit.status === 'mining' ? 'border-cyan-400/40 bg-[#0a1322]' : 'border-transparent bg-slate-400/[0.055]')}
    >
      <div className="flex items-center gap-3">
        <GoodArt resourceId={ORE_BELTS[deposit.beltId]?.outputs[0]?.resourceId ?? ''} size={46} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-ui text-ui-base font-semibold text-ink-strong">{deposit.name}</span>
          <span className="font-ui text-ui-xs text-ink-muted">{deposit.oreNames.join(', ')} · {richnessWord(deposit.richness)}</span>
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <div className="h-[3px] overflow-hidden rounded-full bg-surface-600" aria-hidden="true">
          <div className="h-full" style={{ width: `${(deposit.unitsLeft / Math.max(1, deposit.unitsFull)) * 100}%`, background: oreColor(deposit.beltId) }} />
        </div>
        <p className="font-num text-[11px] text-ink-subtle">{Math.floor(deposit.unitsLeft).toLocaleString()} of {deposit.unitsFull.toLocaleString()} left</p>
      </div>
      <p className="font-ui text-ui-sm text-ink">{line}</p>
      {deposit.status === 'locked' && (
        <BeltLicence beltId={deposit.beltId} />
      )}
      {canSend && wings.length === 0 && (
        <div className="flex items-center gap-2">
          <span className="flex-1 font-ui text-ui-xs text-ink-subtle">No mining wing is free in this system.</span>
          <ActionButton size="sm" onClick={() => navigate('fleet')}>Open Fleets</ActionButton>
        </div>
      )}
      {canSend && wings.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {wings.length > 1 && (
            <div className="min-w-[10rem] flex-1">
              <SelectField
                label="Mining wing"
                value={choice?.wingId ?? ''}
                options={wings.map(wing => ({ value: wing.wingId, label: `${wing.wingName} · ${wing.fleetName}${wing.currentBeltId ? ' · busy' : ''}` }))}
                onChange={value => { setWingId(value); setFeedback(null); }}
              />
            </div>
          )}
          <ActionButton
            tone="solid"
            className="min-h-[40px] flex-1"
            disabled={!choice || alreadyHere}
            onClick={send}
          >
            {alreadyHere ? `${choice?.wingName} is here` : `Send ${choice?.wingName ?? 'wing'}`}
          </ActionButton>
        </div>
      )}
      {feedback && <p className={cx('font-ui text-ui-xs', feedback.ok ? 'text-emerald-300' : 'text-amber-300')} role="status">{feedback.text}</p>}
    </div>
  );
}

function BodyCard({ system, bodyId, onClose }: { system: StarSystem; bodyId: string; onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const body = system.bodies.find(candidate => candidate.id === bodyId);
  const deposits = useMemo(() => (body ? beltDeposits(state, system.id, body) : []), [state, system.id, body]);
  const wings = useMemo(() => readyMiningWings(state, system.id), [state, system.id]);
  if (!body) return null;

  if (body.type !== 'asteroid-belt') {
    const moons = system.bodies.filter(candidate => candidate.id.startsWith(`${body.id}-moon`)).length;
    return (
      <CardShell title={body.name} meta={BODY_LABEL[body.type]} onClose={onClose}>
        <p className="font-ui text-ui-sm text-ink-muted">Nothing to mine here.{moons > 0 ? ` ${moons === 1 ? 'One moon' : `${moons} moons`}.` : ''}</p>
      </CardShell>
    );
  }

  const inWarp = !!state.galaxy?.warp;
  const oreNames = Array.from(new Set(deposits.flatMap(deposit => deposit.oreNames)));

  return (
    <CardShell title={body.name} meta={`${oreNames.join(', ')} · ${deposits.length} deposit${deposits.length === 1 ? '' : 's'}`} onClose={onClose}>
      {deposits.map(deposit => (
        <DepositRow
          key={deposit.beltId}
          deposit={deposit}
          wings={wings}
          systemId={system.id}
          inWarp={inWarp}
        />
      ))}
      {inWarp && <p className="font-ui text-ui-xs text-amber-300">Wings cannot be moved while the corporation is warping.</p>}
    </CardShell>
  );
}

function StationCard({ system, onClose }: { system: StarSystem; onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const dock = useGameStore(s => s.dockAtStation);
  const undock = useGameStore(s => s.undockFromStation);
  const register = useGameStore(s => s.registerWithStation);
  const setHome = useGameStore(s => s.setHomeStation);
  const info = systemStructures(state, system, systemIndexFromId(system.id));
  const station = info.station;
  if (!station) return null;
  const faction = FACTION_DEFINITIONS[station.factionId];

  return (
    <CardShell art={{ place: 'station' }} title={station.name} meta={`${faction?.name ?? station.factionId} · standing ${getStandingLabel(info.standing).toLowerCase()} (${info.standing})`} onClose={onClose}>
      <div className="flex flex-wrap gap-1.5">
        {info.isHq && <StatusChip status="queued">HQ</StatusChip>}
        {!info.isHq && info.isRegistered && <StatusChip status="done">Registered</StatusChip>}
        {info.isDocked && <StatusChip status="active">Docked</StatusChip>}
        {!info.isDocked && info.standing < station.minRepToDock && <StatusChip status="danger">Docking refused</StatusChip>}
      </div>
      <div className="flex flex-wrap gap-2">
        {info.isDocked
          ? <ActionButton onClick={undock}>Undock</ActionButton>
          : <ActionButton tone="primary" disabled={!info.canDock} onClick={() => dock(station.id)}>Dock</ActionButton>}
        {!info.isRegistered && (
          <ActionButton disabled={!info.canRegister} onClick={() => register(station.id)} title={info.registerBlocker ?? undefined}>
            Register · {formatCredits(station.registrationCost)}
          </ActionButton>
        )}
        {info.canSetHq && <ActionButton onClick={() => setHome(station.id, system.id)}>Make HQ</ActionButton>}
      </div>
      {!info.isRegistered && info.registerBlocker && <p className="font-ui text-ui-xs text-ink-subtle">To register: {info.registerBlocker.toLowerCase()}.</p>}
    </CardShell>
  );
}

function OutpostCard({ system, onClose }: { system: StarSystem; onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const setHome = useGameStore(s => s.setHomeStation);
  const info = systemStructures(state, system, systemIndexFromId(system.id));
  const outpost = info.outpost;
  if (!outpost) return null;
  return (
    <CardShell art={{ place: 'station' }} title={outpost.name} meta={`Your outpost · level ${outpost.level}`} onClose={onClose}>
      {info.isOutpostHq
        ? <StatusChip status="queued">HQ</StatusChip>
        : <ActionButton tone="primary" onClick={() => setHome(outpost.id, system.id)}>Make HQ</ActionButton>}
    </CardShell>
  );
}

function AnomalyCard({ system, anomalyId, onClose }: { system: StarSystem; anomalyId: string; onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const loot = useGameStore(s => s.lootSite);
  const activate = useGameStore(s => s.activateOrePocket);
  const jump = useGameStore(s => s.jumpWormhole);
  const now = useNow();
  const anomaly = visibleAnomalies(state, system.id).find(candidate => candidate.id === anomalyId);
  if (!anomaly) return null;
  const here = Object.values(state.systems.fleet.fleets).filter(candidate => candidate.currentSystemId === system.id && !candidate.fleetOrder && candidate.shipIds.length > 0);
  const fleet = here.find(candidate => canWorkSite(state, candidate, anomaly)) ?? here[0] ?? null;
  const strength = here.filter(isScanningHere).reduce((sum, candidate) => sum + getFleetScanStrength(state, candidate), 0);
  const canWork = !!fleet && canWorkSite(state, fleet, anomaly);
  const guardian = isGuarded(state, anomaly.type) ? siteGuardian(anomaly, system.security, state) : null;
  const wakesIn = anomaly.woken && isSiteWaiting(state, anomaly, now) ? (anomaly.attemptedAt ?? now) + SITE_RETRY_MS - now : 0;
  const destination = anomaly.linkedSystemId ? getSystemById(state.galaxy.seed, anomaly.linkedSystemId)?.name ?? anomaly.linkedSystemId : null;
  const jumpBlocked = fleet ? fleet.combatOrder || fleet.joinFleetId || fleet.shipIds.some(id => state.systems.fleet.ships[id]?.activity === 'mining') : true;

  if (!anomaly.revealed) {
    return (
      <CardShell art={{ place: 'explore' }} title="Unknown signal" meta="Needs scanning before you can see what it is" onClose={onClose}>
        <Meter value={anomaly.scanProgress / 100} status="active" label="Scan progress" showValue />
        <p className="font-ui text-ui-xs text-ink-muted">{strength > 0 ? `${here.filter(isScanningHere).map(candidate => candidate.name).join(' and ')} · ${formatCountdown((100 - anomaly.scanProgress) / (scanPercentPerSecond(strength, anomaly.signatureRadius) * signalScanRate(state, anomaly.type)))} left` : 'Turn on scanning for a fleet in this system to reveal it.'}</p>
      </CardShell>
    );
  }

  return (
    <CardShell art={{ place: 'explore' }} title={anomaly.name} meta={ANOMALY_LABEL[anomaly.type]} onClose={onClose}>
      {anomaly.type === 'wormhole' && destination && (
        <p className="font-ui text-ui-sm text-ink">
          Leads to {destination} · {((anomaly.massRemaining ?? 0) / 1000).toFixed(1)}kt of mass left
          {anomaly.expiresAt !== null ? ` · collapses in ${formatCountdown(Math.max(0, anomaly.expiresAt - now) / 1000)}` : ''}.
        </p>
      )}
      {guardian && (
        <p className="font-ui text-ui-sm text-ink">Held by {guardian.name}, strength {guardian.strength}.{fleet ? ` ${fleet.name} rates ${Math.round(computeFleetCombatRating(state, fleet.id))}.` : ''}</p>
      )}
      {anomaly.type !== 'wormhole' && <p className="font-ui text-ui-xs text-ink-muted">A scanning fleet works this site on its own when it can.</p>}
      {!fleet && <p className="font-ui text-ui-xs text-ink-subtle">Bring a fleet here to work this site.</p>}
      {fleet && anomaly.type === 'ore-pocket' && (
        <ActionButton tone="primary" onClick={() => activate(fleet.id, anomaly.id)}>{`Mine out with ${fleet.name}`}</ActionButton>
      )}
      {fleet && !guardian && (anomaly.type === 'data-site' || anomaly.type === 'relic-site') && (
        <ActionButton tone="primary" disabled={!canWork} onClick={() => loot(fleet.id, anomaly.id)}>
          {canWork ? `Loot with ${fleet.name}` : anomaly.type === 'data-site' ? 'Needs the Archives licence' : 'Needs the Ruins licence'}
        </ActionButton>
      )}
      {fleet && guardian && (
        <ActionButton tone="primary" disabled={!canWork || wakesIn > 0} onClick={() => loot(fleet.id, anomaly.id)}>
          {wakesIn > 0 ? `Wakes in ${formatCountdown(wakesIn / 1000)}` : canWork ? `Clear with ${fleet.name}` : avoidsGuards(state) ? 'Ghost Fleet can’t work guarded sites' : anomaly.type === 'relic-site' && !state.unlocks['loot-relic-sites'] ? 'Needs the Ruins licence' : 'Needs a stronger fleet'}
        </ActionButton>
      )}
      {fleet && anomaly.type === 'wormhole' && destination && (
        <ActionButton tone="primary" disabled={!!jumpBlocked} onClick={() => jump(fleet.id, anomaly.id)}>
          {jumpBlocked ? 'Fleet is busy' : `Jump ${fleet.name} through`}
        </ActionButton>
      )}
    </CardShell>
  );
}

function BeltLicence({ beltId }: { beltId: string }) {
  const licence = ORE_BELTS[beltId]?.requiredLicence;
  return licence ? <BuyLicenceButton id={licence.id} named className="self-start" /> : null;
}

function FleetCard({ summary, onClose }: { summary: FleetSummary; onClose: () => void }) {
  const navigate = useUiStore(s => s.navigate);
  const setScanning = useGameStore(s => s.setFleetScanning);
  const scanning = useGameStore(s => !!s.state.systems.fleet.fleets[summary.id]?.isScanning);
  const exploration = useGameStore(s => !!s.state.unlocks['system-exploration']);
  return (
    <CardShell art={summary.hulls[0] ? { hull: summary.hulls[0].shipClass } : undefined} title={summary.name} meta={`${FLEET_STATE_LABEL[summary.state]} · ${summary.shipCount} ship${summary.shipCount === 1 ? '' : 's'}`} onClose={onClose}>
      {summary.holdFraction !== null && (
        <Meter value={summary.holdFraction} status={summary.holdFraction >= 0.9 ? 'pending' : 'active'} label="Hold" showValue valueText={`Hold ${formatPercent(summary.holdFraction)}`} />
      )}
      {summary.oreRate > 0 && <p className="font-ui text-ui-sm text-ink">Mining <span className="font-num text-emerald-300">{perSecond(summary.oreRate)}</span></p>}
      {exploration && (
        <div className="flex items-center gap-2.5">
          <Switch label="Scan for signals" checked={scanning} onChange={value => setScanning(summary.id, value)} />
          <span className="font-ui text-ui-sm text-ink">{scanning ? 'Scanning for signals' : 'Scan for signals'}</span>
        </div>
      )}
      <ActionButton onClick={() => navigate('fleet', { entityType: 'fleet', entityId: summary.id })}>Open in Fleets</ActionButton>
    </CardShell>
  );
}

function GateCard({ neighbour, onOpenSystem, onClose }: { neighbour: SystemNeighbour; onOpenSystem: (systemId: string) => void; onClose: () => void }) {
  const leaveSystem = useUiStore(s => s.leaveSystem);
  const facts: Array<[string, ReactNode]> = [['Distance', `${neighbour.distanceLy.toFixed(1)} ly${neighbour.oneJump ? ', 1 jump' : ''}`]];
  if (neighbour.charted) {
    facts.push(['Security', <span key="security" style={{ color: secColor(neighbour.security) }}>{secLabel(neighbour.security)}</span>]);
    facts.push(['Star', starKindLabel(neighbour.starType)]);
    facts.push(['Station', neighbour.hasStation ? 'Yes' : 'None']);
  }
  return (
    <CardShell title={neighbour.name} meta={neighbour.charted ? (neighbour.oneJump ? 'Neighbouring system' : 'Charted system') : 'No fleet of yours has been there'} onClose={onClose}>
      <dl className="flex flex-col gap-1.5 font-ui text-ui-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-ink-subtle">{label}</dt>
            <dd className="font-num text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {neighbour.charted && <ActionButton tone="primary" className="min-h-[40px]" onClick={() => onOpenSystem(neighbour.id)}>Go to {neighbour.name}</ActionButton>}
      <ActionButton tone={neighbour.charted ? undefined : 'primary'} className="min-h-[40px]" onClick={() => leaveSystem(neighbour.id)}>Show on the galaxy map</ActionButton>
    </CardShell>
  );
}

/** <summary>The one card for whatever is picked on the System scene, holding every action for it.</summary> */
export function SystemCard({ system, selection, fleets, neighbours, onOpenSystem, onClose }: { system: StarSystem; selection: SystemSelection; fleets: FleetSummary[]; neighbours: SystemNeighbour[]; onOpenSystem: (systemId: string) => void; onClose: () => void }) {
  if (selection.kind === 'body') return <BodyCard system={system} bodyId={selection.id} onClose={onClose} />;
  if (selection.kind === 'station') return <StationCard system={system} onClose={onClose} />;
  if (selection.kind === 'outpost') return <OutpostCard system={system} onClose={onClose} />;
  if (selection.kind === 'anomaly') return <AnomalyCard system={system} anomalyId={selection.id} onClose={onClose} />;
  if (selection.kind === 'gate') {
    const neighbour = neighbours.find(entry => entry.id === selection.id);
    return neighbour ? <GateCard neighbour={neighbour} onOpenSystem={onOpenSystem} onClose={onClose} /> : null;
  }
  const summary = fleets.find(fleet => fleet.id === selection.id);
  return summary ? <FleetCard summary={summary} onClose={onClose} /> : null;
}
