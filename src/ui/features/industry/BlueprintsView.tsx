import { holds } from '@/game/licences/licences.logic';
import { LicenceGate } from '@/ui/features/licences/LicenceGate';
import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { Blueprint, GameState } from '@/types/game.types';
import { BLUEPRINT_DEFINITIONS, MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { copyWork, getMaxResearchSlots, getResearchSpeedMultiplier, getResearchTimeForLevel } from '@/game/systems/manufacturing/manufacturing.logic';
import { maxCopyRuns } from '@/game/tree/industrialistRules';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { DetailSection, PillChoice, QuietNote, RosterRow, RosterRowButton, StageCard } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, GoodArt, IconButton, Meter, cx, formatCountdown } from '@/ui/primitives';

type BlueprintFilter = 'all' | 'original' | 'copy' | 't2';

const FILTERS: ReadonlyArray<{ value: BlueprintFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'original', label: 'Originals' },
  { value: 'copy', label: 'Copies' },
  { value: 't2', label: 'Advanced' },
];

const COPY_RUNS = [1, 2, 5, 10];
const MAX_RESEARCH_LEVEL = 10;

function blueprintGood(itemId: string): string {
  return Object.keys(MANUFACTURING_RECIPES[itemId]?.outputs ?? {})[0] ?? '';
}

function blueprintName(blueprint: Blueprint): string {
  return MANUFACTURING_RECIPES[blueprint.itemId]?.name ?? blueprint.itemId;
}

function ResearchLevel({ level }: { level: number }) {
  return (
    <span role="img" aria-label={`Research level ${level} of ${MAX_RESEARCH_LEVEL}`} className="flex shrink-0 gap-0.5">
      {Array.from({ length: MAX_RESEARCH_LEVEL }, (_, index) => (
        <span key={index} className={cx('h-2.5 w-1.5 rounded-[2px]', index < level ? 'bg-cyan-300' : 'bg-slate-500/30')} />
      ))}
    </span>
  );
}

function LabJobs({ state }: { state: GameState }) {
  const cancelResearch = useGameStore(s => s.cancelResearchJob);
  const cancelCopy = useGameStore(s => s.cancelCopyJob);
  const speed = getResearchSpeedMultiplier(state);
  const { researchJobs, copyJobs, blueprints } = state.systems.manufacturing;
  const byId = new Map(blueprints.map(blueprint => [blueprint.id, blueprint]));
  const jobs = [
    ...researchJobs.map(job => ({ id: job.id, label: `Researching ${byId.get(job.blueprintId) ? blueprintName(byId.get(job.blueprintId)!) : 'blueprint'} to level ${job.targetLevel}`, progress: job.progress, total: job.totalTime, cancel: () => cancelResearch(job.id) })),
    ...copyJobs.map(job => ({ id: job.id, label: `Copying ${byId.get(job.blueprintId) ? blueprintName(byId.get(job.blueprintId)!) : 'blueprint'} · ${job.runs} ${job.runs === 1 ? 'run' : 'runs'}`, progress: job.progress, total: job.totalTime, cancel: () => cancelCopy(job.id) })),
  ];
  const slots = getMaxResearchSlots(state);
  return (
    <StageCard place="lab" title="Blueprint lab" tone={jobs.length > 0 ? 'active' : 'plain'} status={`${jobs.length} of ${slots} slots in use`}>
      {jobs.length === 0 ? (
        <p className="font-ui text-ui-sm text-ink-muted">Open a blueprint below to research or copy it.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {jobs.map(job => (
            <li key={job.id} className="flex flex-col gap-1.5 rounded-lg bg-slate-400/[0.055] px-3 py-2">
              <div className="flex items-center gap-2 font-ui text-ui-sm">
                <span className="min-w-0 flex-1 truncate text-ink">{job.label}</span>
                <span className="font-num text-ui-xs text-cyan-300">{formatCountdown(Math.max(0, job.total - job.progress) / speed)}</span>
                <IconButton label={`Cancel: ${job.label}`} onClick={job.cancel}>
                  <CloseIcon />
                </IconButton>
              </div>
              <Meter value={job.total > 0 ? job.progress / job.total : 0} label={`${job.label} progress`} />
            </li>
          ))}
        </ul>
      )}
    </StageCard>
  );
}

function BlueprintDetail({ blueprint, state }: { blueprint: Blueprint; state: GameState }) {
  const research = useGameStore(s => s.researchBlueprint);
  const copy = useGameStore(s => s.copyBlueprint);
  const [runs, setRuns] = useState<number>(1);
  const speed = getResearchSpeedMultiplier(state);
  const definition = BLUEPRINT_DEFINITIONS[blueprint.itemId];
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const { researchJobs, copyJobs } = state.systems.manufacturing;
  const slotsFree = researchJobs.length + copyJobs.length < getMaxResearchSlots(state);
  const busy = researchJobs.some(job => job.blueprintId === blueprint.id) || copyJobs.some(job => job.blueprintId === blueprint.id);
  const datacores = definition ? state.resources[definition.datacoreId] ?? 0 : 0;
  const t2Name = definition?.t2RecipeId ? MANUFACTURING_RECIPES[definition.t2RecipeId]?.name ?? null : null;

  const sharedBlocker = !hasHq ? 'Pick a home station first.' : busy ? 'In the lab right now.' : blueprint.isLocked ? 'This blueprint is still locked.' : !slotsFree ? 'Every lab slot is in use.' : null;
  const researchBlocker = sharedBlocker
    ?? (blueprint.researchLevel >= MAX_RESEARCH_LEVEL ? 'Fully researched.' : null)
    ?? (!definition ? 'This blueprint cannot be researched.' : null)
    ?? (datacores < 1 && definition ? `Needs a ${resourceName(definition.datacoreId)}.` : null);

  if (blueprint.type === 'copy') {
    return (
      <div className="flex flex-col gap-2 border-t border-surface-600/40 px-3.5 pb-4 pt-3 font-ui text-ui-xs text-ink-muted">
        <p>{blueprint.copiesRemaining === null ? 'Unlimited runs.' : `${blueprint.copiesRemaining} ${blueprint.copiesRemaining === 1 ? 'run' : 'runs'} left.`} Copies are used up by building from them in Recipes.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5 border-t border-surface-600/40 px-3.5 pb-4 pt-3">
      <div className="flex flex-col gap-1.5">
        <p className="font-ui text-ui-xs text-ink-muted">
          Research level <span className="font-num text-ink">{blueprint.researchLevel}</span> of {MAX_RESEARCH_LEVEL}.
          {t2Name && blueprint.tier === 1 && (blueprint.researchLevel >= 5 ? ` The ${t2Name} blueprint is unlocked.` : ` Reaching level 5 unlocks the ${t2Name} blueprint.`)}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton tone="solid" disabled={!!researchBlocker} onClick={() => research(blueprint.id)}>
            Research to {Math.min(MAX_RESEARCH_LEVEL, blueprint.researchLevel + 1)}
          </ActionButton>
          {blueprint.researchLevel < MAX_RESEARCH_LEVEL && (
            <span className="font-ui text-ui-xs text-ink-muted">
              {formatCountdown(getResearchTimeForLevel(blueprint.researchLevel) / speed)} · uses 1 {definition ? resourceName(definition.datacoreId) : 'research core'} (you have <span className="font-num">{formatResourceAmount(datacores, 0)}</span>)
            </span>
          )}
        </div>
        {researchBlocker && blueprint.researchLevel < MAX_RESEARCH_LEVEL && <p className="font-ui text-ui-xs text-amber-300">{researchBlocker}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="font-ui text-ui-xs text-ink-muted">Make a copy with</span>
        <div className="flex flex-wrap items-center gap-2">
          {[...COPY_RUNS, ...(maxCopyRuns(state) > 10 ? [maxCopyRuns(state)] : [])].map(option => (
            <ActionButton key={option} size="sm" tone={runs === option ? 'primary' : 'ghost'} onClick={() => setRuns(option)}>{option} {option === 1 ? 'run' : 'runs'}</ActionButton>
          ))}
          <ActionButton size="sm" disabled={!!sharedBlocker} onClick={() => copy(blueprint.id, runs)}>Copy · {formatCountdown(copyWork(state, runs) / speed)}</ActionButton>
        </div>
        {sharedBlocker && <p className="font-ui text-ui-xs text-amber-300">{sharedBlocker}</p>}
      </div>
    </div>
  );
}

/** <summary>The Blueprints tab of Industry: lab jobs in progress, then every blueprint with research and copy controls.</summary> */
export function BlueprintsView() {
  const state = useGameStore(s => s.state);
  const [filter, setFilter] = useState<BlueprintFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  if (!state.unlocks['system-manufacturing']) {
    return <LicenceGate id="factory">Blueprints say what the factory can build.</LicenceGate>;
  }
  if (!holds(state, 'blueprint-lab')) {
    return <LicenceGate id="blueprint-lab">The lab researches and copies blueprints.</LicenceGate>;
  }

  const blueprints = state.systems.manufacturing.blueprints.filter(blueprint =>
    filter === 'all' ? true : filter === 't2' ? blueprint.tier === 2 : blueprint.type === filter,
  );

  return (
    <div className="flex flex-col gap-5">
      <LabJobs state={state} />
      <DetailSection title="Blueprints" trailing={`${state.systems.manufacturing.blueprints.length} owned`}>
        <PillChoice label="Blueprint type" options={FILTERS} value={filter} onChange={setFilter} />
        {blueprints.length === 0 && <QuietNote>No blueprints of this type.</QuietNote>}
        <div className="flex flex-col gap-2">
          {blueprints.map(blueprint => {
            const expanded = openId === blueprint.id;
            const inLab = state.systems.manufacturing.researchJobs.some(job => job.blueprintId === blueprint.id) || state.systems.manufacturing.copyJobs.some(job => job.blueprintId === blueprint.id);
            return (
              <RosterRow key={blueprint.id} expanded={expanded}>
                <RosterRowButton expanded={expanded} onToggle={() => setOpenId(expanded ? null : blueprint.id)} art={<GoodArt resourceId={blueprintGood(blueprint.itemId)} size={46} className={blueprint.isLocked ? 'opacity-45' : undefined} />}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-ui-base font-semibold text-ink-strong">{blueprintName(blueprint)}</span>
                      <span className="shrink-0 text-ui-2xs text-ink-subtle">{blueprint.tier === 2 ? 'Advanced' : 'Standard'} · {blueprint.type === 'original' ? 'original' : 'copy'}</span>
                    </span>
                    <span className="truncate text-ui-xs text-ink-muted">
                      {inLab ? 'In the lab' : blueprint.isLocked ? 'Locked' : blueprint.type === 'copy' ? (blueprint.copiesRemaining === null ? 'Unlimited runs' : `${blueprint.copiesRemaining} runs left`) : `Level ${blueprint.researchLevel}`}
                    </span>
                  </span>
                  {blueprint.type === 'original' && <ResearchLevel level={blueprint.researchLevel} />}
                </RosterRowButton>
                {expanded && <BlueprintDetail blueprint={blueprint} state={state} />}
              </RosterRow>
            );
          })}
        </div>
      </DetailSection>
    </div>
  );
}
