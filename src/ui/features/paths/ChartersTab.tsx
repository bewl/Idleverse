import { useState } from 'react';
import type { Charter, CharterPlan, QuietRule } from '@/types/paths.types';
import { FOCUS_DEFINITIONS, FOCUS_IDS } from '@/game/focus/focus.config';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { LAW_STEP } from '@/game/paths/charter.rules';
import { CAPITAL_POINTS, CHARTER_BRANCHES, CHARTER_POINTS, MAX_CHARTERS, PLAN_DELAY_HOURS, QUIET_RULES, branchOpen, charterBlocker, charterOf, chartersOf, influenceIn, maxPoints, onlyAdds, planBlocker, planPoints, pointBlocker, pointCost, samePlan } from '@/game/paths/charters';
import { PAIRS, pairOpen } from '@/game/paths/pairs';
import { regionName } from '@/game/paths/places';
import { pathRank, pathsAtRank } from '@/game/paths/ranks';
import { workingRegions } from '@/game/paths/regions';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { DetailSection } from '@/ui/features/fleets/rosterParts';
import { FactRow, PathItem } from '@/ui/features/paths/pathParts';
import { systemName, timeLeft } from '@/ui/features/paths/pathFormat';
import { usePaths } from '@/ui/features/paths/pathsContext';
import { ActionButton, Switch, cx } from '@/ui/primitives';

function PlanEditor({ charter }: { charter: Charter }) {
  const { state, run } = usePaths();
  const save = useGameStore(s => s.setCharterPlan);
  const saved = (charter.next ?? charter).plan;
  const [draft, setDraft] = useState<CharterPlan | null>(null);
  const plan = draft ?? saved;
  const spent = planPoints(plan);
  const changed = !samePlan(plan, saved);
  const blocker = planBlocker(state, charter, plan);
  const left = charter.points - spent;
  const waits = !onlyAdds(charter.plan, plan) && !samePlan(plan, charter.plan);
  const setQuiet = (rule: QuietRule, on: boolean) => setDraft({ ...plan, quiet: on ? [...plan.quiet, rule] : plan.quiet.filter(id => id !== rule) });
  return (
    <>
      <div className="sticky -top-3 z-10 -mx-1 flex shadow-[0_-12px_0_0_theme(colors.surface.900)] flex-wrap items-center gap-3 rounded-xl border border-surface-600 bg-surface-900 px-4 py-2.5">
        <span className="flex-1 font-ui text-ui-sm text-ink"><span className={cx('font-num font-semibold', left < 0 ? 'text-rose-300' : 'text-ink-strong')}>{spent}</span> of <span className="font-num">{charter.points}</span> points spent{changed && <span className="text-ink-muted"> · {waits ? `in force after ${PLAN_DELAY_HOURS} h` : 'in force at once'}</span>}</span>
        {draft && <ActionButton size="sm" tone="ghost" onClick={() => setDraft(null)}>Undo</ActionButton>}
        <ActionButton size="sm" tone="solid" disabled={!changed || !!blocker} title={blocker ?? undefined} onClick={() => { if (run(() => save(charter.regionIndex, plan), waits ? `New plan in ${PLAN_DELAY_HOURS} h.` : 'Plan in force.')) setDraft(null); }}>{blocker && changed ? blocker : 'Set plan'}</ActionButton>
      </div>
      {charter.next && <p className="font-ui text-ui-xs text-amber-200">A changed plan takes over in {timeLeft(state, charter.next.at)}. Until then the old one holds.</p>}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] items-start gap-3">
        {CHARTER_BRANCHES.map(branch => {
          const open = branchOpen(state, branch.id);
          const taken = plan.steps[branch.id];
          return (
            <section key={branch.id} aria-label={branch.name} className="flex flex-col gap-1.5 rounded-xl border border-surface-600/60 bg-surface-900/55 p-3">
              <span className="flex items-baseline justify-between gap-2 font-ui"><span className="text-ui-sm font-semibold text-ink-strong">{branch.name}</span><span className="text-ui-xs text-ink-muted">{open ? `${taken} of ${LAW_STEP}` : `${FOCUS_DEFINITIONS[branch.focus].name} rank ${pathRank(state, branch.focus)} of 5`}</span></span>
              {branch.steps.map((step, index) => {
                const on = index < taken;
                const reach = index + 1 - taken;
                const locked = !open || (!on && reach > left);
                return (
                  <button
                    key={step.name}
                    type="button"
                    aria-pressed={on}
                    disabled={locked}
                    onClick={() => setDraft({ ...plan, steps: { ...plan.steps, [branch.id]: on ? index : index + 1 } })}
                    className={cx('flex flex-col rounded-lg border px-3 py-2 text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', on ? 'border-cyan-400/60 bg-cyan-400/10' : locked ? 'border-surface-700 opacity-70' : 'border-surface-600 bg-surface-950/40 hover:border-slate-500')}
                  >
                    <span className="flex justify-between gap-2 text-ui-xs font-semibold text-ink-strong"><span>{step.name}</span>{index + 1 === LAW_STEP && <span className="font-normal text-violet-300">Law</span>}</span>
                    <span className="text-ui-xs text-ink-muted">{step.gives}</span>
                    {step.costs && <span className="text-ui-xs text-amber-200">{step.costs}</span>}
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
      <DetailSection title="Quiet rules" trailing="1 point each">
        {QUIET_RULES.map(rule => {
          const on = plan.quiet.includes(rule.id);
          return (
            <label key={rule.id} className="flex items-center gap-3 rounded-xl border border-surface-600/60 bg-surface-900/55 px-4 py-2.5 font-ui">
              <span className="flex min-w-0 flex-1 flex-col"><span className="text-ui-sm font-semibold text-ink-strong">{rule.name}</span><span className="text-ui-xs text-ink-muted">{rule.gives}</span>{rule.costs !== '1 point' && <span className="text-ui-xs text-amber-200">{rule.costs}</span>}</span>
              <Switch label={rule.name} checked={on} disabled={!on && left < 1} onChange={next => setQuiet(rule.id, next)} />
            </label>
          );
        })}
      </DetailSection>
    </>
  );
}

function CharterView({ charter }: { charter: Charter }) {
  const { state, run } = usePaths();
  const buy = useGameStore(s => s.buyCharterPoint);
  const name = useGameStore(s => s.nameCapital);
  const cost = pointCost(charter.points);
  const blocker = pointBlocker(state, charter);
  const capital = !charter.capital && pathsAtRank(state, 5) === 4 && !chartersOf(state).some(entry => entry.capital);
  return (
    <>
      <PathItem
        tone="active"
        title={`${regionName(state.galaxy.seed, charter.regionIndex)}${charter.capital ? ' · Capital' : ''}`}
        detail={`Held by the Outpost in ${systemName(state, charter.systemId)}`}
        action={<span className="flex gap-2">{capital && <ActionButton size="sm" tone="secondary" onClick={() => run(() => name(charter.regionIndex), 'This is the Capital now.')}>Make it the Capital, {CAPITAL_POINTS} points</ActionButton>}<ActionButton size="sm" tone="solid" disabled={!!blocker} onClick={() => run(() => buy(charter.regionIndex), 'Point bought.')}>{blocker ?? `Buy point ${charter.points + 1}`}</ActionButton></span>}
      >
        <FactRow facts={[
          { label: 'Points', value: `${charter.points} of ${maxPoints(charter)}` },
          { label: 'Influence here', value: Math.floor(influenceIn(state, charter.regionIndex)) },
          charter.points < maxPoints(charter) && { label: 'Next point costs', value: `${cost.influence} influence + ${formatCredits(cost.credits)}` },
        ]} />
      </PathItem>
      <PlanEditor key={charter.regionIndex} charter={charter} />
    </>
  );
}

function Pairs() {
  const { state } = usePaths();
  return (
    <DetailSection title="Path pairs" trailing="Open at rank 3 in both">
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] gap-2">
        {PAIRS.map(pair => {
          const open = pairOpen(state, pair.id);
          return (
            <li key={pair.id} className={cx('flex flex-col rounded-lg border px-3 py-2 font-ui', open ? 'border-cyan-400/40 bg-cyan-400/[0.05]' : 'border-surface-600/60')}>
              <span className="flex flex-wrap justify-between gap-x-2 text-ui-sm font-semibold text-ink-strong"><span>{pair.name}</span><span className="text-ui-xs font-normal text-ink-muted">{pair.paths.map(focus => `${FOCUS_DEFINITIONS[focus].name} ${Math.min(3, pathRank(state, focus))}/3`).join(' · ')}</span></span>
              <span className="text-ui-xs text-ink-muted">{pair.text}</span>
            </li>
          );
        })}
      </ul>
    </DetailSection>
  );
}

/** <summary>Region charters: which regions have one, how their points are spent, and what two paths open together.</summary> */
export function ChartersTab() {
  const { state, run } = usePaths();
  const open = useGameStore(s => s.openCharter);
  const picked = useUiStore(s => s.panelStates.paths.regionIndex);
  const setPanelState = useUiStore(s => s.setPanelState);
  const working = workingRegions(state);
  const regions = picked != null && !working.includes(picked) ? [...working, picked] : working;
  const region = picked ?? chartersOf(state)[0]?.regionIndex ?? regions[0];
  const charter = region === undefined ? null : charterOf(state, region);
  const blocker = region === undefined ? null : charterBlocker(state, region);
  const best = Math.max(...FOCUS_IDS.map(focus => pathRank(state, focus)));
  return (
    <>
      <DetailSection title="Regions" trailing={`${chartersOf(state).length} of ${MAX_CHARTERS} charters`}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Region">
          {regions.map(index => {
            const held = charterOf(state, index);
            return (
              <button key={index} type="button" aria-pressed={index === region} onClick={() => setPanelState('paths', { regionIndex: index })} className={cx('rounded-lg border px-3 py-1.5 text-left font-ui text-ui-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', index === region ? 'border-cyan-400/60 bg-cyan-400/10 text-ink-strong' : 'border-surface-600 text-ink-muted hover:border-slate-500')}>
                {regionName(state.galaxy.seed, index)} <span className="font-num text-ink-subtle">{held ? `${held.points}/${maxPoints(held)}` : `${Math.floor(influenceIn(state, index))} influence`}</span>
              </button>
            );
          })}
        </div>
      </DetailSection>
      {region !== undefined && !charter && (
        <PathItem title={regionName(state.galaxy.seed, region)} detail={`A charter holds up to ${CHARTER_POINTS} points that change how the region works.`} action={<ActionButton size="sm" tone="solid" disabled={!!blocker} onClick={() => run(() => open(region), 'Charter opened.')}>{blocker ?? 'Open charter'}</ActionButton>}>
          <FactRow facts={[
            { label: 'Highest rank', value: `${best} of 5`, tone: best >= 5 ? 'text-emerald-300' : 'text-amber-200' },
            { label: 'Influence here', value: Math.floor(influenceIn(state, region)) },
            { label: 'First point costs', value: `${pointCost(0).influence} influence + ${formatCredits(pointCost(0).credits)}` },
          ]} />
        </PathItem>
      )}
      {charter && <CharterView charter={charter} />}
      <Pairs />
    </>
  );
}
