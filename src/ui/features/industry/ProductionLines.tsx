import { LicenceGate } from '@/ui/features/licences/LicenceGate';
import { useState, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { GameState, ReprocessingJob } from '@/types/game.types';
import { BATCH_SIZE_BASE, ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { factoryLines, jobSecondsLeft, unitsMade } from '@/game/systems/manufacturing/manufacturing.logic';
import { batchSeconds } from '@/game/tree/industrialistRules';
import { getReprocessingYield } from '@/game/systems/reprocessing/reprocessing.logic';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_QUEUE_LIMIT, formatIskPerHour, resourceName } from '@/ui/features/industry/industryFormat';
import { rankManufacturingOptions, rankRefiningOptions, type ManufacturingOption, type RefiningOption } from '@/game/selectors/industry';
import { DetailSection, QuietNote, StageCard } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, GoodArt, IconButton, Meter, NumberField, Switch, cx, formatCountdown } from '@/ui/primitives';

function JobRow({ goodId, title, sub, label, fraction, eta, children }: { goodId: string; title: string; sub: string; label: string; fraction: number; eta: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 font-ui">
      <GoodArt resourceId={goodId} size={52} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-ui-base font-semibold text-ink-strong">{title}</span>
          <span className="shrink-0 font-num text-ui-sm text-ink-strong">{eta}</span>
        </div>
        <Meter value={fraction} label={`${label} progress`} size="md" />
        <span className="truncate text-ui-xs text-ink-muted">{sub}</span>
      </div>
      {children}
    </div>
  );
}

function OptionRow({ goodId, name, pay, good, detail, children }: { goodId: string; name: string; pay: string; good: boolean; detail: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-[62px] items-center gap-3 rounded-xl bg-slate-400/[0.055] py-1.5 pl-2.5 pr-3 font-ui">
      <GoodArt resourceId={goodId} size={44} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-ui-base font-semibold text-ink-strong">{name}</span>
        <span className="truncate text-ui-xs text-ink-muted"><span className={cx('font-num', good ? 'text-emerald-300' : 'text-ink-subtle')}>{pay}</span> · {detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">{children}</span>
    </li>
  );
}

function QueueRow({ goodId, children }: { goodId: string; children: ReactNode }) {
  return (
    <li className="flex min-h-[42px] items-center gap-2.5 rounded-lg bg-slate-400/[0.055] pl-2.5 pr-1.5 font-ui text-ui-sm">
      <GoodArt resourceId={goodId} size={30} />
      {children}
    </li>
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

function recipeGood(recipeId: string): string {
  return Object.keys(MANUFACTURING_RECIPES[recipeId]?.outputs ?? {})[0] ?? '';
}

function yieldText(yieldPerBatch: Record<string, number>): string {
  return Object.entries(yieldPerBatch).map(([id, qty]) => `${qty} ${resourceName(id)}`).join(' + ');
}

function RefiningOptionRow({ option, best }: { option: RefiningOption; best: boolean }) {
  const queue = useGameStore(s => s.queueReprocessing);
  const worthIt = option.profitPerHour > 0;
  return (
    <OptionRow
      goodId={option.oreId}
      name={resourceName(option.oreId)}
      pay={worthIt ? formatIskPerHour(option.profitPerHour) : 'sells better as ore'}
      good={worthIt}
      detail={<><span className="font-num">{formatResourceAmount(option.stock, 0)}</span> in stock · {formatCountdown(option.secondsOfWork)} · {yieldText(option.yieldPerBatch)} a batch</>}
    >
      {option.batches > 1 && <ActionButton tone="ghost" onClick={() => queue(option.oreId, BATCH_SIZE_BASE)}>One batch</ActionButton>}
      <ActionButton tone={best ? 'solid' : 'tint'} onClick={() => queue(option.oreId, option.batches * BATCH_SIZE_BASE)}>
        Refine {option.batches > 1 ? `all ${option.batches}` : 'it'}
      </ActionButton>
    </OptionRow>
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
      {ores.length === 0 ? (
        choosing ? <QuietNote>No ore in stock yet.</QuietNote> : null
      ) : (
        <ul className="flex flex-col gap-1.5">
          {ores.map(oreId => {
            const on = !!autoTargets[oreId];
            return (
              <li key={oreId} className="flex min-h-[42px] items-center gap-3 rounded-lg bg-slate-400/[0.055] pl-2.5 pr-3 font-ui text-ui-sm">
                <GoodArt resourceId={oreId} size={30} />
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
        <ActionButton size="sm" tone="quiet" onClick={() => setChoosing(previous => !previous)}>{choosing ? 'Done' : 'Choose ores'}</ActionButton>
        {choosing && (
          <ActionButton size="sm" tone="ghost" onClick={() => setShowAll(previous => !previous)}>{showAll ? 'Only ores in stock' : 'Show every ore'}</ActionButton>
        )}
      </div>
    </DetailSection>
  );
}

function Refinery({ state }: { state: GameState }) {
  const cancel = useGameStore(s => s.cancelReprocessingJob);
  const navigate = useUiStore(s => s.navigate);
  const [adding, setAdding] = useState(false);
  const unlocked = !!state.unlocks['system-reprocessing'];
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const queue = state.systems.reprocessing.queue;
  const options = rankRefiningOptions(state);

  if (!unlocked) {
    return (
      <LicenceGate id="refinery">Refining turns ore into minerals.</LicenceGate>
    );
  }
  if (!hasHq) {
    return (
      <StageCard place="refinery" title="Refinery" status="Pick a home station first" tone="pending" />
    );
  }

  const runs = groupRuns(queue);
  const batchTime = batchSeconds(state);
  const head = queue[0];
  const totalSeconds = head ? queue.length * batchTime - head.progress : 0;
  const cancelRun = (run: RefineryRun, keepFirst: boolean) => {
    const from = keepFirst ? run.start + 1 : run.start;
    for (let index = run.start + run.count - 1; index >= Math.max(1, from); index -= 1) cancel(index);
  };

  return (
    <div className="flex flex-col gap-4">
      <StageCard
        place="refinery"
        title="Refinery"
        tone={head ? 'active' : 'pending'}
        status={head ? `Refining ${resourceName(head.oreId)}` : options.length > 0 ? 'Idle' : 'Idle · no ore in stock'}
        trailing={head ? `${queue.length} ${queue.length === 1 ? 'batch' : 'batches'} · done in ${formatCountdown(totalSeconds)}` : undefined}
      >
      {head && runs[0] && (
        <JobRow
          goodId={head.oreId}
          title={resourceName(head.oreId)}
          sub={`${runs[0].count > 1 ? `${runs[0].count} batches` : 'Last batch'}${runs[0].auto ? ' · kept refining' : ''} · ${yieldText(getReprocessingYield(state, head.oreId, head.amount)) || 'minerals'} each`}
          label={resourceName(head.oreId)}
          fraction={head.progress / batchTime}
          eta={formatCountdown(runs[0].count * batchTime - head.progress)}
        />
      )}

      {runs.length > 1 && (
        <ol className="flex flex-col gap-1">
          {runs.slice(1).map(run => (
            <QueueRow key={`${run.oreId}-${run.start}`} goodId={run.oreId}>
              <span className="min-w-0 flex-1 truncate text-ink">{resourceName(run.oreId)} · <span className="font-num">{run.count}</span> {run.count === 1 ? 'batch' : 'batches'}{run.auto ? ' · auto' : ''}</span>
              <span className="font-num text-ui-xs text-ink-muted">starts in {formatCountdown(run.start * batchTime - (head?.progress ?? 0))}</span>
              <IconButton label={`Cancel ${resourceName(run.oreId)}`} onClick={() => cancelRun(run, false)}>
                <CloseIcon />
              </IconButton>
            </QueueRow>
          ))}
        </ol>
      )}

      {options.length > 0 && (!head || adding) && (
        <ul aria-label="Best refining jobs right now" className="flex flex-col gap-[7px]">
          {options.slice(0, 3).map((option, index) => <RefiningOptionRow key={option.oreId} option={option} best={index === 0 && option.profitPerHour > 0} />)}
        </ul>
      )}
      {!head && options.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {state.unlocks['system-mining'] && <ActionButton tone="tint" onClick={() => navigate('mining')}>Open Mining</ActionButton>}
          {state.unlocks['system-market'] && <ActionButton tone="quiet" onClick={() => navigate('market', { entityType: 'resource', entityId: '', panelSection: 'buy' })}>Buy ore</ActionButton>}
        </div>
      )}
      {head && (
        <div className="flex flex-wrap gap-2">
          {options.length > 0 && <ActionButton tone={adding ? 'quiet' : 'tint'} onClick={() => setAdding(previous => !previous)}>{adding ? 'Hide jobs' : 'Queue more ore'}</ActionButton>}
          {runs[0].count > 1 && !runs[0].auto && <ActionButton tone="ghost" onClick={() => cancelRun(runs[0], true)}>Stop after this batch</ActionButton>}
        </div>
      )}
      </StageCard>
      <AutoRefine state={state} />
    </div>
  );
}

function FactoryOptionRow({ option, best, queueFull }: { option: ManufacturingOption; best: boolean; queueFull: boolean }) {
  const queue = useGameStore(s => s.queueManufacturing);
  const runs = Math.min(option.maxRuns, MANUFACTURING_QUEUE_LIMIT);
  const pays = option.profitPerHour !== null && option.profitPerHour > 0;
  return (
    <OptionRow
      goodId={recipeGood(option.recipeId)}
      name={option.name}
      pay={option.profitPerHour === null ? 'for your own use' : pays ? formatIskPerHour(option.profitPerHour) : 'costs more than it sells for'}
      good={pays}
      detail={<>{formatCountdown(option.secondsPerRun)} each · materials for <span className="font-num">{option.maxRuns}</span></>}
    >
      {runs > 1 && <ActionButton tone="ghost" disabled={queueFull} onClick={() => queue(option.recipeId, runs)}>Make {runs}</ActionButton>}
      <ActionButton tone={best ? 'solid' : 'tint'} disabled={queueFull} onClick={() => queue(option.recipeId, 1)}>Make one</ActionButton>
    </OptionRow>
  );
}

function Factory({ state, onOpenRecipes }: { state: GameState; onOpenRecipes: () => void }) {
  const cancel = useGameStore(s => s.cancelManufacturingJob);
  const prioritize = useGameStore(s => s.prioritizeManufacturingJob);
  const [adding, setAdding] = useState(false);
  const unlocked = !!state.unlocks['system-manufacturing'];
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const queue = state.systems.manufacturing.queue;
  const lines = factoryLines(state);

  if (!unlocked) {
    return (
      <LicenceGate id="factory">The factory builds parts, modules and hulls from minerals.</LicenceGate>
    );
  }
  if (!hasHq) {
    return (
      <StageCard place="factory" title="Factory" status="Pick a home station first" tone="pending" />
    );
  }

  const options = rankManufacturingOptions(state);
  const queueFull = queue.length >= MANUFACTURING_QUEUE_LIMIT;
  const running = queue.slice(0, lines.length);
  const secondsLeft = queue.map((job, index) => jobSecondsLeft(state, job, (lines[index] ?? lines[0]).speed));
  const head = queue[0];
  const free = running.map((_, index) => secondsLeft[index]);
  const startsAt = queue.map((_, index) => {
    if (index < running.length) return 0;
    const line = free.indexOf(Math.min(...free));
    const at = free[line];
    free[line] += secondsLeft[index];
    return at;
  });
  const total = Math.max(0, ...free);

  return (
    <StageCard
      place="factory"
      title="Factory"
      tone={head ? 'active' : 'pending'}
      status={head ? `${running.length} of ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} working` : options.length > 0 ? 'Idle' : 'Idle · no materials for a recipe'}
      trailing={head ? `${queue.length} ${queue.length === 1 ? 'job' : 'jobs'} · done in ${formatCountdown(total)}` : undefined}
    >
      {running.map((job, index) => {
        const recipe = MANUFACTURING_RECIPES[job.recipeId];
        const units = unitsMade(job.recipeId, job.quantity);
        return recipe && (
          <JobRow
            key={`${job.recipeId}-${index}`}
            goodId={recipeGood(job.recipeId)}
            title={`${recipe.name}${units > 1 ? ` × ${units}` : ''}`}
            sub={`${unitsMade(job.recipeId, Math.min(job.quantity, Math.floor(job.progress / recipe.timeCost)))} of ${units} done${job.blueprintId ? ' · from a blueprint copy' : ''}${index > 0 ? lines[index].systemId === lines[0].systemId ? ' · second line at HQ' : ' · Outpost line' : ''}`}
            label={recipe.name}
            fraction={job.progress / (recipe.timeCost * job.quantity)}
            eta={formatCountdown(secondsLeft[index])}
          >
            <IconButton label={`Cancel ${recipe.name}`} onClick={() => cancel(index)}>
              <CloseIcon />
            </IconButton>
          </JobRow>
        );
      })}

      {queue.length > lines.length && (
        <ol className="flex flex-col gap-1">
          {queue.slice(lines.length).map((job, offset) => {
            const index = offset + lines.length;
            return (
              <QueueRow key={`${job.recipeId}-${index}`} goodId={recipeGood(job.recipeId)}>
                <span className="min-w-0 flex-1 truncate text-ink">{MANUFACTURING_RECIPES[job.recipeId]?.name ?? job.recipeId} × <span className="font-num">{unitsMade(job.recipeId, job.quantity)}</span></span>
                <span className="font-num text-ui-xs text-ink-muted">in {formatCountdown(startsAt[index])}</span>
                <ActionButton size="sm" tone="ghost" onClick={() => prioritize(index)}>Do next</ActionButton>
                <IconButton label={`Cancel ${MANUFACTURING_RECIPES[job.recipeId]?.name ?? job.recipeId}`} onClick={() => cancel(index)}>
                  <CloseIcon />
                </IconButton>
              </QueueRow>
            );
          })}
        </ol>
      )}
      {queueFull && <p className="font-ui text-ui-xs text-amber-300">The queue is full ({MANUFACTURING_QUEUE_LIMIT} jobs).</p>}

      {options.length > 0 && (!head || adding) && (
        <ul aria-label="Best factory jobs right now" className="flex flex-col gap-[7px]">
          {options.slice(0, 3).map((option, index) => <FactoryOptionRow key={option.recipeId} option={option} best={index === 0 && (option.profitPerHour ?? 0) > 0} queueFull={queueFull} />)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {head && options.length > 0 && (
          <ActionButton tone={adding ? 'quiet' : 'tint'} onClick={() => setAdding(previous => !previous)}>{adding ? 'Hide jobs' : 'Queue more'}</ActionButton>
        )}
        <ActionButton tone="quiet" onClick={onOpenRecipes}>All recipes</ActionButton>
      </div>
    </StageCard>
  );
}

/** <summary>The Lines tab of Industry: the refinery and the factory, each with its current job, its queue and the best jobs to start.</summary> */
export function ProductionLines({ onOpenRecipes }: { onOpenRecipes: () => void }) {
  const state = useGameStore(s => s.state);
  return (
    <div className="flex flex-col gap-4">
      <Refinery state={state} />
      <Factory state={state} onOpenRecipes={onOpenRecipes} />
    </div>
  );
}
