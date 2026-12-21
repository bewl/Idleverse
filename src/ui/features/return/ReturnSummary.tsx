import { useEffect, useId, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { MINERAL_IDS, ORE_IDS, RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { SKILL_ROMAN } from '@/game/selectors/skills';
import { buildReturnPlan, computeNetWorth, type ReturnPlanItem } from '@/game/selectors/hq';
import type { GameState, OfflineSummary } from '@/types/game.types';
import { ActionButton, Switch, cx } from '@/ui/primitives';

type EventTone = 'done' | 'info' | 'warn';

const TONE_DOT: Record<EventTone, string> = {
  done: 'bg-emerald-400',
  info: 'bg-cyan-400',
  warn: 'bg-amber-400',
};

function formatAway(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

function buildEvents(summary: OfflineSummary, state: GameState): Array<{ text: string; tone: EventTone }> {
  const events: Array<{ text: string; tone: EventTone }> = [];
  const topLevels = new Map<string, number>();
  for (const step of summary.skillsAdvanced) topLevels.set(step.skillId, Math.max(topLevels.get(step.skillId) ?? 0, step.toLevel));
  for (const [skillId, level] of topLevels) {
    events.push({ text: `${SKILL_DEFINITIONS[skillId]?.name ?? skillId} ${SKILL_ROMAN[level]} finished training`, tone: 'done' });
  }
  for (const [recipeId, count] of Object.entries(summary.completedManufacturing)) {
    events.push({ text: `${formatResourceAmount(count, 0)} ${MANUFACTURING_RECIPES[recipeId]?.name ?? recipeId} built`, tone: 'done' });
  }
  const ores = new Set<string>(ORE_IDS);
  const mined = Object.entries(summary.resourcesGained).filter(([id]) => ores.has(id)).sort((a, b) => b[1] - a[1]);
  if (mined.length > 0) {
    const shown = mined.slice(0, 3).map(([id, amount]) => `${formatResourceAmount(amount, 0)} ${RESOURCE_REGISTRY[id]?.name ?? id}`).join(', ');
    events.push({ text: `Mined ${shown}${mined.length > 3 ? ` and ${mined.length - 3} more` : ''}`, tone: 'info' });
  }
  const minerals = new Set<string>(MINERAL_IDS);
  const refined = Object.keys(summary.resourcesGained).filter(id => minerals.has(id));
  if (refined.length > 0) events.push({ text: `Refined ${refined.length} kind${refined.length === 1 ? '' : 's'} of mineral`, tone: 'info' });
  if (state.unlocks['system-reprocessing'] && state.systems.reprocessing.queue.length === 0) events.push({ text: 'The refinery ran out of work and is idle', tone: 'warn' });
  if (state.unlocks['system-manufacturing'] && state.systems.manufacturing.queue.length === 0) events.push({ text: 'The factory ran out of work and is idle', tone: 'warn' });
  if (!state.systems.skills.activeSkillId) events.push({ text: 'The skill queue ran dry', tone: 'warn' });
  return events;
}

/** <summary>Shown after a break of five minutes or more: what happened, what was earned, and a short plan to get everything running again.</summary> */
export function ReturnSummary() {
  const summary = useGameStore(s => s.offlineSummary);
  return summary ? <ReturnDialog summary={summary} /> : null;
}

function ReturnDialog({ summary }: { summary: OfflineSummary }) {
  const state = useGameStore(s => s.state);
  const dismiss = useGameStore(s => s.dismissOfflineSummary);
  const titleId = useId();
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const [plan] = useState<ReturnPlanItem[]>(() => buildReturnPlan(useGameStore.getState().state));
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(plan.map(item => [item.id, item.defaultOn])));
  const [events] = useState(() => buildEvents(summary, useGameStore.getState().state));

  useEffect(() => {
    primaryRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismiss]);

  const credits = state.resources.credits ?? 0;
  const earned = credits - (summary.creditsBefore ?? credits);
  const worthNow = computeNetWorth(state);
  const worthGain = summary.netWorthBefore !== undefined ? worthNow - summary.netWorthBefore : earned;
  const chosen = plan.filter(item => checked[item.id]);

  const run = () => {
    const store = useGameStore.getState();
    for (const item of chosen) {
      if (item.id === 'refine') store.queueReprocessing(item.oreId, item.amount);
      if (item.id === 'build') store.queueManufacturing(item.recipeId, item.quantity);
      if (item.id === 'skill') store.queueSkillPlan(item.skillId, item.level);
      if (item.id === 'sell') {
        for (const oreId of ORE_IDS) {
          if ((useGameStore.getState().state.resources[oreId] ?? 0) >= 1) useGameStore.getState().sellAll(oreId);
        }
      }
    }
    dismiss();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-surface-950/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[calc(100vh-2rem)] w-[min(34rem,100%)] flex-col gap-5 overflow-y-auto rounded-2xl border border-cyan-400/25 bg-surface-900 px-6 py-5 shadow-2xl">
        <header className="flex flex-col gap-1">
          <h2 id={titleId} className="font-ui text-ui-base text-ink-muted">
            Welcome back. You were away for <span className="font-semibold text-ink-strong">{formatAway(summary.elapsedSeconds)}</span>
            {summary.wasCapped ? ' (progress is capped at 24h)' : ''}.
          </h2>
          <span className={cx('font-num text-[32px] font-semibold leading-tight', worthGain >= 0 ? 'text-emerald-300' : 'text-amber-300')}>
            {worthGain >= 0 ? '+' : '−'}{formatCredits(Math.abs(worthGain))}
          </span>
          <span className="font-ui text-ui-sm text-ink-muted">
            {summary.netWorthBefore !== undefined && <>Net worth {formatCredits(summary.netWorthBefore)} → <span className="text-ink-strong">{formatCredits(worthNow)}</span></>}
            {earned !== 0 && <> · {earned > 0 ? '+' : '−'}{formatCredits(Math.abs(earned))} in the bank</>}
          </span>
        </header>

        {events.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {events.map(event => (
              <li key={event.text} className="flex items-center gap-3 font-ui text-ui-sm text-ink">
                <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', TONE_DOT[event.tone])} aria-hidden="true" />
                {event.text}
              </li>
            ))}
          </ul>
        )}

        {plan.length > 0 && (
          <section className="flex flex-col gap-2 rounded-xl border border-surface-600/60 bg-surface-950/50 px-4 py-3">
            <h3 className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">Continue will</h3>
            {plan.map(item => (
              <label key={item.id} className="flex min-h-[36px] items-center gap-3 font-ui">
                <Switch label={item.text} checked={!!checked[item.id]} onChange={value => setChecked(previous => ({ ...previous, [item.id]: value }))} />
                <span className={cx('flex-1 text-ui-sm', checked[item.id] ? 'text-ink-strong' : 'text-ink-muted')}>{item.text}</span>
                <span className="font-num text-ui-xs text-ink-subtle">{item.detail}</span>
              </label>
            ))}
          </section>
        )}

        <div className="flex flex-wrap gap-2">
          <ActionButton ref={primaryRef} tone="primary" onClick={run}>
            {chosen.length > 0 ? `Continue · ${chosen.length} action${chosen.length === 1 ? '' : 's'}` : 'Continue'}
          </ActionButton>
          {chosen.length > 0 && <ActionButton tone="ghost" onClick={dismiss}>Just close</ActionButton>}
        </div>
      </div>
    </div>
  );
}
