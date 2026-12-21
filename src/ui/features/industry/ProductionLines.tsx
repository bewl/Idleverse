import { useState, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { GameState, ReprocessingJob } from '@/types/game.types';
import { BATCH_SIZE_BASE, BATCH_TIME_SECONDS, ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { getManufacturingSpeedMultiplier } from '@/game/systems/manufacturing/manufacturing.logic';
import { getReprocessingYield } from '@/game/systems/reprocessing/reprocessing.logic';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_QUEUE_LIMIT, formatIskPerHour, resourceName } from '@/ui/features/industry/industryFormat';
import { rankManufacturingOptions, rankRefiningOptions, type ManufacturingOption, type RefiningOption } from '@/game/selectors/industry';
import { DetailSection, QuietNote } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, IconButton, Meter, NumberField, Switch, cx, formatCountdown } from '@/ui/primitives';

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return words.length > 1 ? `${words[0][0]}${words[1][0]}` : name.slice(0, 2);
}

function LineTile({ label, idle }: { label: string; idle: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border font-ui text-ui-sm font-bold',
        idle ? 'border-amber-400/35 bg-amber-400/10 text-amber-200' : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200',
      )}
    >
      {initials(label)}
    </span>
  );
}

function LineCard({ title, sub, label, fraction, eta, idle, children }: { title: string; sub: string; label: string; fraction: number; eta: string; idle: boolean; children?: ReactNode }) {
  return (
    <div className={cx('flex flex-col gap-2.5 rounded-xl border px-3.5 py-3', idle ? 'border-amber-400/40 bg-amber-400/[0.06]' : 'border-surface-600/60 bg-surface-900/45')}>
      <div className="flex items-center gap-3.5">
        <LineTile label={label} idle={idle} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate font-ui text-ui-sm font-semibold text-ink-strong">{title}</span>
            <span className={cx('shrink-0 font-num text-ui-xs', idle ? 'text-amber-300' : 'text-ink')}>{eta}</span>
          </div>
          {!idle && <Meter value={fraction} label={`${title} progress`} />}
          <span className="truncate font-ui text-ui-xs text-ink-muted">{sub}</span>
        </div>
      </div>
      {children}
    </div>
  );
}

interface RefineryRun {
  oreId: string;
  start: number;
  count: number;
  auto: boolean;
}

function groupRuns(queue: ReprocessingJob[]): RefineryRun[] {
  const runs: RefineryRun[] = [];
  queue.forEach((job, index) => {
    const last = runs[runs.length - 1];
    if (last && last.oreId === job.oreId && last.auto === !!job.isAuto) last.count += 1;
    else runs.push({ oreId: job.oreId, start: index, count: 1, auto: !!job.isAuto });
  });
  return runs;
}

function yieldText(yieldPerBatch: Record<string, number>): string {
  return Object.entries(yieldPerBatch).map(([id, qty]) => `${qty} ${resourceName(id)}`).join(' + ');
}

function RefiningJobCard({ option, best }: { option: RefiningOption; best: boolean }) {
  const queue = useGameStore(s => s.queueReprocessing);
  const worthIt = option.profitPerHour > 0;
  return (
    <li className={cx('flex flex-col gap-2 rounded-xl border px-3.5 py-3', best ? 'border-cyan-400/40 bg-cyan-400/[0.06]' : 'border-surface-600/50 bg-surface-900/45')}>
      <div className="flex items-baseline gap-2 font-ui">
        <span className="min-w-0 flex-1 truncate text-ui-sm font-semibold text-ink-strong">{resourceName(option.oreId)}</span>
        <span className={cx('font-num text-ui-sm', worthIt ? 'text-emerald-300' : 'text-ink-subtle')}>{worthIt ? formatIskPerHour(option.profitPerHour) : 'sells better as ore'}</span>
      </div>
      <p className="font-ui text-ui-xs text-ink-muted">
        <span className="font-num">{formatResourceAmount(option.stock, 0)}</span> in stock, enough for {formatCountdown(option.secondsOfWork)} · each batch gives {yieldText(option.yieldPerBatch)}
      </p>
      <div className="flex flex-wrap gap-2">
        <ActionButton size="sm" tone={best ? 'primary' : 'secondary'} onClick={() => queue(option.oreId, option.batches * BATCH_SIZE_BASE)}>
          Refine all · {option.batches} {option.batches === 1 ? 'batch' : 'batches'}
        </ActionButton>
        {option.batches > 1 && <ActionButton size="sm" tone="ghost" onClick={() => queue(option.oreId, BATCH_SIZE_BASE)}>One batch</ActionButton>}
      </div>
    </li>
  );
}

function AutoRefine({ state }: { state: GameState }) {
  const toggle = useGameStore(s => s.toggleAutoReprocess);
  const setKeep = useGameStore(s => s.setAutoThreshold);
  const [choosing, setChoosing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { autoTargets, autoThreshold } = state.systems.reprocessing;
  const ores = Object.keys(ORE_YIELD_TABLE).filter(oreId => autoTargets[oreId] || (choosing && (showAll || (state.resources[oreId] ?? 0) > 0)));
  const armed = Object.values(autoTargets).filter(Boolean).length;
  return (
    <DetailSection title="Keep refining" trailing={armed > 0 ? `${armed} on` : undefined}>
      <p className="font-ui text-ui-xs text-ink-muted">Switch an ore on and the refinery queues it by itself whenever you hold more than the amount you keep.</p>
      {ores.length === 0 ? (
        choosing ? <QuietNote>No ore in stock yet.</QuietNote> : null
      ) : (
        <ul className="flex flex-col gap-1.5">
          {ores.map(oreId => {
            const on = !!autoTargets[oreId];
            return (
              <li key={oreId} className="flex min-h-[40px] items-center gap-3 font-ui text-ui-sm">
                <span className="min-w-0 flex-1 truncate text-ink-strong">
                  {resourceName(oreId)} <span className="font-num text-ui-xs text-ink-subtle">{formatResourceAmount(state.resources[oreId] ?? 0, 0)}</span>
                </span>
                {on && (
                  <label className="flex items-center gap-1.5 text-ui-xs text-ink-muted">
                    Keep
                    <NumberField label={`Ore to keep: ${resourceName(oreId)}`} value={autoThreshold[oreId] ?? 0} step={BATCH_SIZE_BASE} onCommit={next => setKeep(oreId, next)} />
                  </label>
                )}
                <Switch label={`Keep refining ${resourceName(oreId)}`} checked={on} onChange={() => toggle(oreId)} />
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <ActionButton size="sm" tone="ghost" onClick={() => setChoosing(previous => !previous)}>{choosing ? 'Done' : 'Choose ores'}</ActionButton>
        {choosing && (
          <ActionButton size="sm" tone="ghost" onClick={() => setShowAll(previous => !previous)}>{showAll ? 'Only ores in stock' : 'Show every ore'}</ActionButton>
        )}
      </div>
    </DetailSection>
  );
}

function Refinery({ state }: { state: GameState }) {
  const navigate = useUiStore(s => s.navigate);
  const cancel = useGameStore(s => s.cancelReprocessingJob);
  const [adding, setAdding] = useState(false);
  const unlocked = !!state.unlocks['system-reprocessing'];
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const queue = state.systems.reprocessing.queue;
  const options = rankRefiningOptions(state);

  if (!unlocked) {
    return (
      <DetailSection title="Refinery">
        <QuietNote>Refining turns ore into minerals. It unlocks with the Reprocessing skill.</QuietNote>
        <ActionButton size="sm" className="self-start" onClick={() => navigate('skills')}>Open skills</ActionButton>
      </DetailSection>
    );
  }
  if (!hasHq) {
    return (
      <DetailSection title="Refinery">
        <QuietNote tone="warn">Pick a home station first. The refinery works at your HQ.</QuietNote>
      </DetailSection>
    );
  }

  const runs = groupRuns(queue);
  const head = queue[0];
  const totalSeconds = head ? queue.length * BATCH_TIME_SECONDS - head.progress : 0;
  const cancelRun = (run: RefineryRun, keepFirst: boolean) => {
    const from = keepFirst ? run.start + 1 : run.start;
    for (let index = run.start + run.count - 1; index >= Math.max(1, from); index -= 1) cancel(index);
  };

  return (
    <DetailSection title="Refinery" trailing={head ? `${queue.length} ${queue.length === 1 ? 'batch' : 'batches'} · done in ${formatCountdown(totalSeconds)}` : undefined}>
      {head && runs[0] ? (
        <LineCard
          title={`${resourceName(head.oreId)} into minerals`}
          sub={`${runs[0].count > 1 ? `${runs[0].count} batches` : 'Last batch'}${runs[0].auto ? ' · kept refining' : ''} · ${yieldText(getReprocessingYield(state, head.oreId, head.amount)) || 'minerals'} each`}
          label={resourceName(head.oreId)}
          fraction={head.progress / BATCH_TIME_SECONDS}
          eta={formatCountdown(runs[0].count * BATCH_TIME_SECONDS - head.progress)}
          idle={false}
        >
          {runs[0].count > 1 && !runs[0].auto && (
            <ActionButton size="sm" tone="ghost" className="self-start" onClick={() => cancelRun(runs[0], true)}>Stop after this batch</ActionButton>
          )}
        </LineCard>
      ) : (
        <LineCard title="Refinery is idle" sub={options.length > 0 ? 'Pick a job below' : 'No ore to refine. Mine or buy some first.'} label="Refinery" fraction={0} eta="idle" idle />
      )}

      {runs.length > 1 && (
        <ol className="flex flex-col gap-1">
          {runs.slice(1).map(run => (
            <li key={`${run.oreId}-${run.start}`} className="flex items-center gap-2.5 rounded-lg border border-surface-600/50 px-3 py-1.5 font-ui text-ui-sm">
              <span className="min-w-0 flex-1 truncate text-ink">{resourceName(run.oreId)} · <span className="font-num">{run.count}</span> {run.count === 1 ? 'batch' : 'batches'}{run.auto ? ' · auto' : ''}</span>
              <span className="font-num text-ui-xs text-ink-muted">starts in {formatCountdown(run.start * BATCH_TIME_SECONDS - (head?.progress ?? 0))}</span>
              <IconButton label={`Cancel ${resourceName(run.oreId)}`} onClick={() => cancelRun(run, false)}>
                <CloseIcon />
              </IconButton>
            </li>
          ))}
        </ol>
      )}

      {options.length > 0 && (!head || adding) && (
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-baseline gap-2">
            <h4 className="font-ui text-ui-sm font-semibold text-ink-strong">Best jobs right now</h4>
            <span className="font-ui text-ui-2xs text-ink-subtle">by profit per hour, with what you have in stock</span>
          </div>
          <ul className="flex flex-col gap-2">
            {options.slice(0, 3).map((option, index) => <RefiningJobCard key={option.oreId} option={option} best={index === 0 && option.profitPerHour > 0} />)}
          </ul>
        </div>
      )}
      {head && options.length > 0 && (
        <ActionButton size="sm" tone="ghost" className="self-start" onClick={() => setAdding(previous => !previous)}>
          {adding ? 'Hide jobs' : 'Queue more ore'}
        </ActionButton>
      )}
      <AutoRefine state={state} />
    </DetailSection>
  );
}

function FactoryJobCard({ option, best, queueFull }: { option: ManufacturingOption; best: boolean; queueFull: boolean }) {
  const queue = useGameStore(s => s.queueManufacturing);
  const runs = Math.min(option.maxRuns, MANUFACTURING_QUEUE_LIMIT);
  return (
    <li className={cx('flex flex-col gap-2 rounded-xl border px-3.5 py-3', best ? 'border-cyan-400/40 bg-cyan-400/[0.06]' : 'border-surface-600/50 bg-surface-900/45')}>
      <div className="flex items-baseline gap-2 font-ui">
        <span className="min-w-0 flex-1 truncate text-ui-sm font-semibold text-ink-strong">{option.name}</span>
        <span className={cx('font-num text-ui-sm', option.profitPerHour !== null && option.profitPerHour > 0 ? 'text-emerald-300' : 'text-ink-subtle')}>
          {option.profitPerHour === null ? 'for your own use' : option.profitPerHour > 0 ? formatIskPerHour(option.profitPerHour) : 'costs more than it sells for'}
        </span>
      </div>
      <p className="font-ui text-ui-xs text-ink-muted">
        {formatCountdown(option.secondsPerRun)} each · materials for <span className="font-num">{option.maxRuns}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <ActionButton size="sm" tone={best ? 'primary' : 'secondary'} disabled={queueFull} onClick={() => queue(option.recipeId, 1)}>Make one</ActionButton>
        {runs > 1 && <ActionButton size="sm" tone="ghost" disabled={queueFull} onClick={() => queue(option.recipeId, runs)}>Make {runs} · {formatCountdown(option.secondsPerRun * runs)}</ActionButton>}
      </div>
    </li>
  );
}

function Factory({ state, onOpenRecipes }: { state: GameState; onOpenRecipes: () => void }) {
  const navigate = useUiStore(s => s.navigate);
  const cancel = useGameStore(s => s.cancelManufacturingJob);
  const prioritize = useGameStore(s => s.prioritizeManufacturingJob);
  const [adding, setAdding] = useState(false);
  const unlocked = !!state.unlocks['system-manufacturing'];
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const queue = state.systems.manufacturing.queue;
  const speed = getManufacturingSpeedMultiplier(state);

  if (!unlocked) {
    return (
      <DetailSection title="Factory">
        <QuietNote>The factory builds parts, modules and hulls from minerals. It unlocks with the Industry skill.</QuietNote>
        <ActionButton size="sm" className="self-start" onClick={() => navigate('skills')}>Open skills</ActionButton>
      </DetailSection>
    );
  }
  if (!hasHq) {
    return (
      <DetailSection title="Factory">
        <QuietNote tone="warn">Pick a home station first. The factory works at your HQ.</QuietNote>
      </DetailSection>
    );
  }

  const options = rankManufacturingOptions(state);
  const queueFull = queue.length >= MANUFACTURING_QUEUE_LIMIT;
  const jobSeconds = queue.map(job => ((MANUFACTURING_RECIPES[job.recipeId]?.timeCost ?? 0) * job.quantity - job.progress) / speed);
  const head = queue[0];
  const headRecipe = head ? MANUFACTURING_RECIPES[head.recipeId] : null;
  const total = jobSeconds.reduce((sum, seconds) => sum + Math.max(0, seconds), 0);

  return (
    <DetailSection title="Factory" trailing={head ? `${queue.length} ${queue.length === 1 ? 'job' : 'jobs'} · done in ${formatCountdown(total)}` : undefined}>
      {head && headRecipe ? (
        <LineCard
          title={`${headRecipe.name}${head.quantity > 1 ? ` × ${head.quantity}` : ''}`}
          sub={`${Math.min(head.quantity, Math.floor(head.progress / headRecipe.timeCost))} of ${head.quantity} done${head.blueprintId ? ' · from a blueprint copy' : ''}`}
          label={headRecipe.name}
          fraction={head.progress / (headRecipe.timeCost * head.quantity)}
          eta={formatCountdown(Math.max(0, jobSeconds[0]))}
          idle={false}
        >
          <ActionButton size="sm" tone="ghost" className="self-start" onClick={() => cancel(0)}>Cancel job</ActionButton>
        </LineCard>
      ) : (
        <LineCard title="Factory is idle" sub={options.length > 0 ? 'Pick a job below' : 'Not enough materials for any recipe.'} label="Factory" fraction={0} eta="idle" idle />
      )}

      {queue.length > 1 && (
        <ol className="flex flex-col gap-1">
          {queue.slice(1).map((job, offset) => {
            const index = offset + 1;
            const startsIn = jobSeconds.slice(0, index).reduce((sum, seconds) => sum + Math.max(0, seconds), 0);
            return (
              <li key={`${job.recipeId}-${index}`} className="flex items-center gap-2 rounded-lg border border-surface-600/50 px-3 py-1.5 font-ui text-ui-sm">
                <span className="min-w-0 flex-1 truncate text-ink">{MANUFACTURING_RECIPES[job.recipeId]?.name ?? job.recipeId} × <span className="font-num">{job.quantity}</span></span>
                <span className="font-num text-ui-xs text-ink-muted">in {formatCountdown(startsIn)}</span>
                <ActionButton size="sm" tone="ghost" onClick={() => prioritize(index)}>Do next</ActionButton>
                <IconButton label={`Cancel ${MANUFACTURING_RECIPES[job.recipeId]?.name ?? job.recipeId}`} onClick={() => cancel(index)}>
                  <CloseIcon />
                </IconButton>
              </li>
            );
          })}
        </ol>
      )}
      {queueFull && <p className="font-ui text-ui-xs text-amber-300">The queue is full ({MANUFACTURING_QUEUE_LIMIT} jobs).</p>}

      {options.length > 0 && (!head || adding) && (
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-baseline gap-2">
            <h4 className="font-ui text-ui-sm font-semibold text-ink-strong">Best jobs right now</h4>
            <span className="font-ui text-ui-2xs text-ink-subtle">by profit per hour, with materials in stock</span>
          </div>
          <ul className="flex flex-col gap-2">
            {options.slice(0, 3).map((option, index) => <FactoryJobCard key={option.recipeId} option={option} best={index === 0 && (option.profitPerHour ?? 0) > 0} queueFull={queueFull} />)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {head && options.length > 0 && (
          <ActionButton size="sm" tone="ghost" onClick={() => setAdding(previous => !previous)}>{adding ? 'Hide jobs' : 'Queue more'}</ActionButton>
        )}
        <ActionButton size="sm" tone="ghost" onClick={onOpenRecipes}>All recipes</ActionButton>
      </div>
    </DetailSection>
  );
}

/** <summary>The Lines tab of Industry: the refinery and the factory, each with its current job, its queue and the best jobs to start.</summary> */
export function ProductionLines({ onOpenRecipes }: { onOpenRecipes: () => void }) {
  const state = useGameStore(s => s.state);
  return (
    <div className="flex flex-col gap-6">
      <Refinery state={state} />
      <Factory state={state} onOpenRecipes={onOpenRecipes} />
    </div>
  );
}
