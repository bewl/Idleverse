import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { StarSystem } from '@/types/galaxy.types';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { getStandingLabel } from '@/game/systems/factions/faction.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { getTutorialFleetTravelContext, isTutorialStepCurrent } from '@/game/progression/tutorialSequence';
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
import { ActionButton, CloseIcon, IconButton, Meter, StatusChip, Switch, cx, formatCountdown, formatPercent, useNow } from '@/ui/primitives';
import { SelectField } from '@/ui/features/fleets/rosterParts';
import { systemIndexFromId } from '@/ui/inspector/inspectorData';
import type { SystemSelection } from '@/ui/scene/system/SystemScene';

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
  idle: 'Idle',
};

function CardShell({ title, meta, onClose, children, anchor }: { title: string; meta?: ReactNode; onClose: () => void; children: ReactNode; anchor?: string }) {
  return (
    <section
      aria-label={title}
      data-tutorial-anchor={anchor}
      className="flex max-h-full flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-400/20 bg-gradient-to-b from-[rgba(14,22,40,0.95)] to-[rgba(8,12,24,0.95)] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
    >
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
  tutorialTarget,
}: {
  deposit: BeltDeposit;
  wings: ReadyWing[];
  systemId: string;
  inWarp: boolean;
  tutorialTarget: boolean;
}) {
  const now = useNow();
  const assign = useGameStore(s => s.assignWingToMiningBelt);
  const navigate = useUiStore(s => s.navigate);
  const setPanelState = useUiStore(s => s.setPanelState);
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
  else if (choice && estimate !== null) line = <>Untouched. {choice.wingName} would mine about <span className="font-num text-emerald-300">{perSecond(estimate)}</span> here.</>;
  else line = <>Untouched.</>;

  const canSend = deposit.status !== 'locked' && deposit.status !== 'depleted' && !inWarp;

  return (
    <div
      data-tutorial-anchor={tutorialTarget ? 'system-target-belt-card' : undefined}
      className={cx('flex flex-col gap-2 rounded-xl border px-3 py-2.5', deposit.status === 'mining' ? 'border-cyan-400/30 bg-cyan-400/[0.05]' : 'border-surface-600/60 bg-surface-950/40')}
    >
      <div className="flex items-baseline gap-2">
        <span className="flex-1 font-ui text-ui-sm font-semibold text-ink-strong">{deposit.name}</span>
        <span className="font-ui text-ui-2xs text-ink-muted">{deposit.oreNames.join(', ')} · {richnessWord(deposit.richness)}</span>
      </div>
      <p className="font-ui text-ui-sm text-ink">{line}</p>
      {deposit.status === 'locked' && (
        <ActionButton size="sm" onClick={() => { setPanelState('skills', { selectedSkillId: null }); navigate('skills'); }}>Open skills</ActionButton>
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
            <div className="min-w-[10rem] flex-1" data-tutorial-anchor={tutorialTarget ? 'system-target-belt-wing-select' : undefined}>
              <SelectField
                label="Mining wing"
                value={choice?.wingId ?? ''}
                options={wings.map(wing => ({ value: wing.wingId, label: `${wing.wingName} · ${wing.fleetName}${wing.currentBeltId ? ' · busy' : ''}` }))}
                onChange={value => { setWingId(value); setFeedback(null); }}
              />
            </div>
          )}
          <ActionButton
            tone="primary"
            className="min-h-[40px] flex-1"
            disabled={!choice || alreadyHere}
            onClick={send}
            data-tutorial-anchor={tutorialTarget ? 'system-target-belt-assign' : undefined}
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

  const tutorial = getTutorialFleetTravelContext(state);
  const tutorialOn = isTutorialStepCurrent(state, 'system-assign-mining') && tutorial.targetSystemId === system.id;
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
          tutorialTarget={tutorialOn && deposit.beltId === tutorial.targetBeltId}
        />
      ))}
      {inWarp && <p className="font-ui text-ui-xs text-amber-300">Wings cannot be moved while the corp is warping.</p>}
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
    <CardShell title={station.name} meta={`${faction?.name ?? station.factionId} · standing ${getStandingLabel(info.standing).toLowerCase()} (${info.standing})`} onClose={onClose}>
      <div className="flex flex-wrap gap-1.5">
        {info.isHq && <StatusChip status="queued">Corp HQ</StatusChip>}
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
        {info.canSetHq && <ActionButton onClick={() => setHome(station.id, system.id)}>Make Corp HQ</ActionButton>}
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
    <CardShell title={outpost.name} meta={`Your outpost · level ${outpost.level}`} onClose={onClose}>
      {info.isOutpostHq
        ? <StatusChip status="queued">Corp HQ</StatusChip>
        : <ActionButton tone="primary" onClick={() => setHome(outpost.id, system.id)}>Make Corp HQ</ActionButton>}
    </CardShell>
  );
}

function AnomalyCard({ system, anomalyId, onClose }: { system: StarSystem; anomalyId: string; onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const loot = useGameStore(s => s.lootSite);
  const activate = useGameStore(s => s.activateOrePocket);
  const anomaly = visibleAnomalies(state, system.id).find(candidate => candidate.id === anomalyId);
  if (!anomaly) return null;
  const fleet = Object.values(state.systems.fleet.fleets).find(candidate => candidate.currentSystemId === system.id && candidate.shipIds.length > 0) ?? null;
  const scanning = Object.values(state.systems.fleet.fleets).some(candidate => candidate.currentSystemId === system.id && candidate.isScanning);
  const canLoot = (anomaly.type === 'data-site' && !!state.unlocks['loot-data-sites']) || (anomaly.type === 'relic-site' && !!state.unlocks['loot-relic-sites']);

  if (!anomaly.revealed) {
    return (
      <CardShell title="Unknown signal" meta="Needs scanning before you can see what it is" onClose={onClose}>
        <Meter value={anomaly.scanProgress / 100} status="active" label="Scan progress" showValue />
        <p className="font-ui text-ui-xs text-ink-muted">{scanning ? 'A fleet here is scanning it.' : 'Turn on scanning for a fleet in this system to reveal it.'}</p>
      </CardShell>
    );
  }

  return (
    <CardShell title={anomaly.name} meta={ANOMALY_LABEL[anomaly.type]} onClose={onClose}>
      {anomaly.type === 'wormhole' && anomaly.linkedSystemId && (
        <p className="font-ui text-ui-sm text-ink">Leads to {anomaly.linkedSystemId} · {((anomaly.massRemaining ?? 0) / 1000).toFixed(1)}kt of mass left.</p>
      )}
      {!fleet && <p className="font-ui text-ui-xs text-ink-subtle">Bring a fleet here to work this site.</p>}
      {fleet && anomaly.type === 'ore-pocket' && (
        <ActionButton tone="primary" disabled={anomaly.bonusExpiresAt !== null} onClick={() => activate(fleet.id, anomaly.id)}>
          {anomaly.bonusExpiresAt !== null ? 'Active' : `Open with ${fleet.name}`}
        </ActionButton>
      )}
      {fleet && (anomaly.type === 'data-site' || anomaly.type === 'relic-site') && (
        <ActionButton tone="primary" disabled={!canLoot} onClick={() => loot(fleet.id, anomaly.id)}>
          {canLoot ? `Loot with ${fleet.name}` : anomaly.type === 'data-site' ? 'Needs Hacking' : 'Needs Archaeology'}
        </ActionButton>
      )}
    </CardShell>
  );
}

function FleetCard({ summary, onClose }: { summary: FleetSummary; onClose: () => void }) {
  const navigate = useUiStore(s => s.navigate);
  const setScanning = useGameStore(s => s.setFleetScanning);
  const scanning = useGameStore(s => !!s.state.systems.fleet.fleets[summary.id]?.isScanning);
  const exploration = useGameStore(s => !!s.state.unlocks['system-exploration']);
  return (
    <CardShell title={summary.name} meta={`${FLEET_STATE_LABEL[summary.state]} · ${summary.shipCount} ship${summary.shipCount === 1 ? '' : 's'}`} onClose={onClose}>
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

/** <summary>The one card for whatever is picked on the System scene, holding every action for it.</summary> */
export function SystemCard({ system, selection, fleets, onClose }: { system: StarSystem; selection: SystemSelection; fleets: FleetSummary[]; onClose: () => void }) {
  if (selection.kind === 'body') return <BodyCard system={system} bodyId={selection.id} onClose={onClose} />;
  if (selection.kind === 'station') return <StationCard system={system} onClose={onClose} />;
  if (selection.kind === 'outpost') return <OutpostCard system={system} onClose={onClose} />;
  if (selection.kind === 'anomaly') return <AnomalyCard system={system} anomalyId={selection.id} onClose={onClose} />;
  const summary = fleets.find(fleet => fleet.id === selection.id);
  return summary ? <FleetCard summary={summary} onClose={onClose} /> : null;
}
