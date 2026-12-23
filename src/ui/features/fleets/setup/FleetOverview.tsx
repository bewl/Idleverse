import { useMemo, useState, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { FleetWing, GameState, PlayerFleet } from '@/types/game.types';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { DOCTRINE_DEFINITIONS, HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getHaulingWings } from '@/game/systems/fleet/wings.logic';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';
import { licenceName } from '@/game/licences/licences.logic';
import { FLEET_JOB_LABEL, fleetOreIncomePerHour, haulerGain, type FleetJob } from '@/game/selectors/fleetJobs';
import { planTravel } from '@/game/selectors/leads';
import { HAULER_HULL_ID, nextHaulerStep } from '@/game/selectors/growthLeads';
import { systemIndexFromId } from '@/ui/inspector/inspectorData';
import { jobPitch, optionTripText, useFleetJobs, useFleetSummary } from '@/ui/scene/galaxy/fleetJobHooks';
import type { FleetSummary } from '@/game/selectors/fleets';
import { useMapOrders } from '@/ui/scene/galaxy/useMapOrders';
import { describeFleetActivity } from '@/ui/utils/fleetActivity';
import { useHoldEta } from '@/ui/hooks/useHoldEta';
import { WING_TYPES, commanderBonuses } from '@/ui/features/fleets/setup/fleetSetupData';
import { ActionButton, CompareTable, cx, formatCountdown } from '@/ui/primitives';
import type { FleetSetupTab } from '@/ui/features/fleets/setup/FleetSetup';

function systemName(state: GameState, systemId: string): string {
  return getSystemById(state.galaxy.seed, systemId)?.name ?? systemId;
}

function hqStationName(state: GameState): string {
  const hq = state.systems.factions.homeStationSystemId;
  if (!hq) return 'HQ';
  const system = getSystemById(state.galaxy.seed, hq);
  return (system && getStationInSystem(system, state.galaxy.seed, systemIndexFromId(hq))?.name) ?? 'HQ';
}

function Section({ title, trailing, children }: { title: string; trailing?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2">
        <h3 className="font-ui text-ui-xs font-semibold text-ink-muted">{title}</h3>
        {trailing && <span className="ml-auto font-ui text-ui-2xs text-ink-subtle">{trailing}</span>}
      </div>
      {children}
    </section>
  );
}

interface CycleStep {
  label: string;
  meta: string;
  now: boolean;
}

function miningCycle(state: GameState, fleet: PlayerFleet, holdFraction: number | null, secondsToFull: number | null): CycleStep[] | null {
  const ships = state.systems.fleet.ships;
  const mining = fleet.shipIds.some(id => ships[id]?.activity === 'mining');
  const hq = state.systems.factions.homeStationSystemId;
  if (!mining || !hq) return null;
  const hasHaulers = getHaulingWings(fleet).some(wing => wing.shipIds.length > 0);
  const atHq = fleet.currentSystemId === hq;
  const trip = atHq ? null : planTravel(state, generateGalaxy(state.galaxy.seed), fleet.id, fleet.currentSystemId, hq);
  const percent = holdFraction === null ? null : `${Math.round(holdFraction * 100)}%`;
  return [
    { label: 'Mine', meta: percent ? `now · ${percent}` : 'now', now: true },
    { label: 'Hold full', meta: secondsToFull !== null ? `in ${formatCountdown(secondsToFull)}` : 'later', now: false },
    atHq
      ? { label: 'Unload at HQ', meta: 'right here', now: false }
      : { label: hasHaulers ? 'Haulers fly home' : 'Haul home', meta: trip ? formatCountdown(trip.travelSeconds) : 'trip', now: false },
    { label: atHq ? 'Keep mining' : hasHaulers ? 'Miners keep going' : 'Back to belt', meta: 'repeats', now: false },
  ];
}

function statusSentence(state: GameState, fleet: PlayerFleet, activity: string, secondsToFull: number | null): string {
  const hq = state.systems.factions.homeStationSystemId;
  const ships = state.systems.fleet.ships;
  const mining = fleet.shipIds.some(id => ships[id]?.activity === 'mining');
  if (!mining || !hq) return activity ? `${activity}.` : 'Waiting for a job.';
  const where = systemName(state, fleet.currentSystemId);
  const hasHaulers = getHaulingWings(fleet).some(wing => wing.shipIds.length > 0);
  const fills = secondsToFull !== null ? `The hold fills in ${formatCountdown(secondsToFull)}, then` : 'When the hold fills,';
  if (fleet.currentSystemId === hq) return `${activity} in ${where}, at HQ. ${fills} it unloads here and keeps going.`;
  if (hasHaulers) return `${activity} in ${where}. ${fills} its haulers carry the ore to ${hqStationName(state)} while the miners keep working.`;
  return `${activity} in ${where}. ${fills} it hauls to ${hqStationName(state)} and comes back.`;
}

function JobCard({ job, summary, onPick }: { job: FleetJob; summary: FleetSummary | null; onPick: () => void }) {
  const locked = !!job.locked && job.options.length === 0 && job.kind !== 'move';
  const pitch = jobPitch(job, summary);
  return (
    <button
      type="button"
      disabled={locked}
      onClick={onPick}
      className={cx(
        'flex min-h-[4.5rem] flex-col items-start gap-0.5 rounded-xl border p-3 text-left font-ui transition-colors',
        locked ? 'cursor-not-allowed border-surface-600/50 bg-surface-950/30' : 'border-surface-600/70 bg-surface-900/60 hover:border-cyan-400/60',
      )}
    >
      <span className="flex w-full items-baseline gap-2">
        <span className={cx('text-ui-sm font-semibold', locked ? 'text-ink-subtle' : 'text-ink-strong')}>
          {job.kind === 'mine' ? 'Mine elsewhere' : FLEET_JOB_LABEL[job.kind]}
        </span>
        {!locked && pitch.top && job.kind !== 'haul' && (
          <span className={cx('ml-auto text-right font-num text-ui-xs', pitch.tone === 'good' ? 'text-emerald-300' : pitch.tone === 'bad' ? 'text-rose-300' : 'text-ink-muted')}>{pitch.short}</span>
        )}
      </span>
      {locked ? (
        <span className="text-ui-xs text-amber-200/90">{job.locked}</span>
      ) : pitch.top ? (
        <span className="flex w-full flex-col text-ui-xs" title={pitch.detail}>
          <span className="truncate text-ink">{pitch.top.title}</span>
          <span className="text-ui-2xs text-ink-subtle">{job.kind === 'haul' ? `${pitch.short} · ` : ''}{optionTripText(pitch.top)}</span>
        </span>
      ) : (
        <span className="text-ui-xs text-ink-muted">{job.kind === 'move' ? 'Any star on the map' : pitch.short}</span>
      )}
    </button>
  );
}

function WingCard({ wing, state, onEdit }: { wing: FleetWing; state: GameState; onEdit: () => void }) {
  const type = WING_TYPES.find(candidate => candidate.value === wing.type);
  const ships = wing.shipIds.map(id => state.systems.fleet.ships[id]).filter(Boolean);
  const hulls = new Map<string, number>();
  for (const ship of ships) {
    const name = HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? ship.shipDefinitionId;
    hulls.set(name, (hulls.get(name) ?? 0) + 1);
  }
  const pilotIds = ships.map(ship => ship.assignedPilotId).filter((id): id is string => !!id);
  const pilots = pilotIds.map(id => state.systems.fleet.pilots[id]?.name).filter(Boolean);
  return (
    <div className="flex items-start gap-3 rounded-xl border border-surface-600/60 bg-surface-900/50 p-3">
      <div className="min-w-0 flex-1">
        <p className="font-ui text-ui-sm font-semibold text-ink-strong">{wing.name}</p>
        <p className="font-ui text-ui-xs text-ink-muted">
          {type?.label ?? wing.type} wing · {[...hulls].map(([name, count]) => `${count} ${name}`).join(', ') || 'no ships yet'}
        </p>
        <p className="pt-0.5 font-ui text-ui-xs text-ink-subtle">
          It {type?.purpose ?? 'works for the fleet'}.{pilots.length > 0 ? ` Pilot${pilots.length === 1 ? '' : 's'}: ${pilots.join(', ')}.` : ' No pilot yet.'}
          {wing.isDispatched ? ' Out on a haul run now.' : ''}
        </p>
      </div>
      <ActionButton size="sm" onClick={onEdit}>{wing.shipIds.length === 0 ? 'Add ship' : 'Edit'}</ActionButton>
    </div>
  );
}

function HaulerSuggestion({ state, fleet }: { state: GameState; fleet: PlayerFleet }) {
  const runOrder = useMapOrders();
  const navigate = useUiStore(s => s.navigate);
  const [note, setNote] = useState<string | null>(null);
  const gain = useMemo(() => haulerGain(state, generateGalaxy(state.galaxy.seed), fleet.id), [fleet.id, state]);
  if (!gain || gain.uptime >= 0.995) return null;
  const step = nextHaulerStep(state);
  let action: { label: string; run: () => void } | null = null;
  let next = 'Spare haulers: 0';
  if (step?.kind === 'join' && step.fleetId === fleet.id) {
    next = 'Spare haulers here: 1';
    action = { label: 'Add the hauler', run: () => setNote(runOrder({ type: 'joinFleet', fleetId: fleet.id, shipId: step.shipId }, fleet.name).text) };
  } else if (step?.kind === 'deploy') {
    next = 'Haulers in hangar: 1';
    action = { label: 'Deploy it', run: () => setNote(runOrder({ type: 'deploy', hullId: HAULER_HULL_ID }, fleet.name).text) };
  } else if (step?.kind === 'licence') {
    next = `Next step: the ${licenceName(step)} licence`;
    action = { label: 'Open Licences', run: () => navigate('licences', { entityType: 'licence', entityId: step.id }) };
  } else if (step && step.kind !== 'wait') {
    next = 'Next step: build a Hauler';
    action = { label: 'Open factory', run: () => navigate('manufacturing') };
  } else if (step?.kind === 'wait') {
    next = 'Next step: in progress';
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-cyan-400/40 bg-cyan-400/[0.04] p-3">
      <div className="flex items-baseline gap-2">
        <p className="font-ui text-ui-sm font-semibold text-cyan-100">Hauling wing</p>
        <p className="ml-auto font-ui text-ui-xs text-ink-subtle">{next}</p>
      </div>
      <CompareTable rows={gain.compare} nextLabel="With haulers" />
      <div className="flex items-center gap-2">
        {note && <p role="status" className="min-w-0 flex-1 font-ui text-ui-xs text-emerald-300">{note}</p>}
        {action && <ActionButton size="sm" tone="primary" className="ml-auto" onClick={action.run}>{action.label}</ActionButton>}
      </div>
    </div>
  );
}

/** <summary>A fleet's page: what it is doing in a plain sentence, its work cycle and income, the other jobs it could take with their best payoff or why they are locked, its wings with what each is for, and its commander and fighting style.</summary> */
export function FleetOverview({ fleetId, onOpenTab }: { fleetId: string; onOpenTab: (tab: FleetSetupTab) => void }) {
  const state = useGameStore(s => s.state);
  const startFleetJob = useUiStore(s => s.startFleetJob);
  const fleet = state.systems.fleet.fleets[fleetId];
  const summary = useFleetSummary(fleetId);
  const jobs = useFleetJobs(fleet ? fleetId : null);
  const eta = useHoldEta(`hold:${fleetId}`, summary?.holdUsed ?? 0, summary?.holdCapacity ?? 0);
  const activity = useMemo(() => (fleet ? describeFleetActivity(state, fleet, id => systemName(state, id)).detail : ''), [fleet, state]);
  if (!fleet || !summary) return null;

  const cycle = miningCycle(state, fleet, summary.holdFraction, eta);
  const income = fleetOreIncomePerHour(state, fleetId);
  const commander = fleet.commanderId ? state.systems.fleet.pilots[fleet.commanderId] ?? null : null;
  const bonuses = commander ? commanderBonuses(commander) : [];
  const doctrine = DOCTRINE_DEFINITIONS[fleet.doctrine];
  const hasCombat = fleet.wings.some(wing => wing.type === 'combat' && wing.shipIds.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <p className="font-ui text-ui-base text-ink-strong">{statusSentence(state, fleet, activity, eta)}</p>
        {summary.stall && (
          <p role="status" className="font-ui text-ui-sm text-amber-300">
            {summary.stall === 'hold-full' ? 'Stopped: the hold is full. Haul it home and mining starts again.' : summary.stall === 'no-pilot' ? 'Stopped: none of the miners has a pilot.' : 'Stopped: the belt is mined out. Give it a different belt below.'}
          </p>
        )}
        {cycle && (
          <ol className="grid grid-cols-4 gap-1.5" aria-label="Work cycle">
            {cycle.map((step, index) => (
              <li key={step.label} className={cx('relative flex flex-col rounded-lg border px-2 py-1.5', step.now ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-surface-600/60 bg-surface-900/50')}>
                <span className={cx('font-ui text-ui-xs font-semibold', step.now ? 'text-cyan-100' : 'text-ink')}>{step.label}</span>
                <span className="font-num text-ui-2xs text-ink-subtle">{step.meta}</span>
                {index < cycle.length - 1 && <span aria-hidden className="absolute -right-1.5 top-1/2 z-10 -translate-y-1/2 font-ui text-ui-2xs text-ink-subtle">›</span>}
              </li>
            ))}
          </ol>
        )}
        {income > 0 && (
          <p className="font-ui text-ui-sm text-ink-muted">
            Brings in about <span className="font-num text-emerald-300">{formatCredits(Math.round(income))}/h</span> of ore at HQ prices.
          </p>
        )}
      </section>

      {jobs.length > 0 && (
        <Section title="Give it a different job" trailing="opens the map">
          <div className="grid grid-cols-2 gap-2">
            {jobs.map(job => <JobCard key={job.kind} job={job} summary={summary} onPick={() => startFleetJob(fleetId, job.kind)} />)}
          </div>
        </Section>
      )}

      <Section title="Make-up" trailing={`${summary.shipCount} ship${summary.shipCount === 1 ? '' : 's'}`}>
        {fleet.wings.map(wing => <WingCard key={wing.id} wing={wing} state={state} onEdit={() => onOpenTab('wings')} />)}
        {fleet.wings.length === 0 && <p className="font-ui text-ui-sm text-ink-muted">No wings yet. Add one so its ships know their job.</p>}
        <HaulerSuggestion state={state} fleet={fleet} />
      </Section>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onOpenTab('command')} className="flex flex-col items-start gap-0.5 rounded-xl border border-surface-600/60 bg-surface-900/50 p-3 text-left font-ui hover:border-cyan-400/50">
          <span className="text-ui-xs font-semibold text-ink-muted">Commander</span>
          <span className="text-ui-sm font-semibold text-ink-strong">{commander?.name ?? 'None'}</span>
          <span className="text-ui-xs text-ink-muted">
            {commander
              ? bonuses.length > 0 ? bonuses.map(bonus => `${bonus.label} +${Math.round(bonus.value * 100)}%`).join(' · ') : 'No command training yet'
              : 'Pick a pilot to lead and train for bonuses'}
          </span>
        </button>
        <button type="button" onClick={() => onOpenTab('command')} className="flex flex-col items-start gap-0.5 rounded-xl border border-surface-600/60 bg-surface-900/50 p-3 text-left font-ui hover:border-cyan-400/50">
          <span className="text-ui-xs font-semibold text-ink-muted">Fighting style</span>
          <span className="text-ui-sm font-semibold text-ink-strong">{doctrine?.label ?? fleet.doctrine}</span>
          <span className="text-ui-xs text-ink-muted">
            {fleet.doctrine === 'balanced' ? 'No bonus.' : doctrine?.description}
            {!hasCombat && ' Other styles need combat ships.'}
          </span>
        </button>
      </div>
    </div>
  );
}
