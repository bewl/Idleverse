import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { SKILL_CATEGORIES, SKILL_CATEGORY_LABELS, SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { planSkillTraining, projectedSkillLevels } from '@/game/systems/skills/skills.logic';
import { isTutorialStepCurrent } from '@/game/progression/tutorialSequence';
import {
  SKILL_ROMAN,
  describeSkillEffect,
  describeSkillLevel,
  describeSkillUnlock,
  projectSkillQueue,
  secondsBetweenLevels,
  skillLevelTotals,
  skillStanding,
  skillsOpenedAt,
  type SkillStanding,
} from '@/game/selectors/skills';
import { DetailSection, PillChoice, QuietNote, RosterRow, RosterRowButton } from '@/ui/features/fleets/rosterParts';
import { SkillLevelBoxes } from '@/ui/features/skills/SkillLevelBoxes';
import { formatClockTime, skillLevelName } from '@/ui/features/skills/skillFormat';
import { ActionButton, IconButton, formatCountdown, cx } from '@/ui/primitives';
import type { GameState, SkillQueueEntry } from '@/types/game.types';

type SkillFilter = 'all' | 'ready' | 'locked';

const FILTERS: ReadonlyArray<{ value: SkillFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'ready', label: 'Can train' },
  { value: 'locked', label: 'Locked' },
];

function PlusIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function missingPrerequisites(state: GameState, skillId: string): string {
  const levels = projectedSkillLevels(state.systems.skills);
  return Object.entries(SKILL_DEFINITIONS[skillId]?.prerequisiteSkills ?? {})
    .filter(([reqId, minLevel]) => (levels[reqId] ?? 0) < minLevel)
    .map(([reqId, minLevel]) => skillLevelName(reqId, minLevel))
    .join(', ');
}

function rowSubtitle(state: GameState, skillId: string, standing: SkillStanding): string {
  if (standing.status === 'maxed') return 'Fully trained';
  if (standing.status === 'locked') return `Needs ${missingPrerequisites(state, skillId)}`;
  return `Next level: ${describeSkillLevel(skillId)}`;
}

function rowTime(skillId: string, standing: SkillStanding, remainingSeconds: number | null): string {
  if (standing.status === 'maxed') return 'V';
  if (standing.status === 'training') return `${SKILL_ROMAN[standing.trainingLevel ?? 0]} training · ${formatCountdown(remainingSeconds ?? 0)}`;
  if (standing.status === 'queued') return `${SKILL_ROMAN[standing.pendingLevel]} queued`;
  return `${SKILL_ROMAN[standing.pendingLevel + 1]} · ${formatCountdown(secondsBetweenLevels(skillId, standing.pendingLevel, standing.pendingLevel + 1))}`;
}

function planSummary(plan: SkillQueueEntry[], state: GameState): { text: string; seconds: number } {
  const projected = projectedSkillLevels(state.systems.skills);
  let seconds = 0;
  const parts = plan.map(entry => {
    const from = (projected[entry.skillId] ?? 0) + 1;
    seconds += secondsBetweenLevels(entry.skillId, from - 1, entry.targetLevel);
    projected[entry.skillId] = entry.targetLevel;
    return skillLevelName(entry.skillId, from, entry.targetLevel);
  });
  return { text: parts.join(', '), seconds };
}

function RequirementList({ skillId, depth = 0 }: { skillId: string; depth?: number }) {
  const state = useGameStore(s => s.state);
  const skills = state.systems.skills;
  const prerequisites = Object.entries(SKILL_DEFINITIONS[skillId]?.prerequisiteSkills ?? {});
  if (prerequisites.length === 0) return null;
  const projection = projectSkillQueue(skills);
  return (
    <>
      {prerequisites.map(([reqId, minLevel]) => {
        const level = skills.levels[reqId] ?? 0;
        const standing = skillStanding(skills, reqId);
        const met = level >= minLevel;
        const training = !met && standing.trainingLevel !== null;
        const queued = !met && !training && standing.pendingLevel >= minLevel;
        const stateText = met
          ? 'Trained'
          : training
            ? `Training · ${formatCountdown(projection.active?.remainingSeconds ?? 0)}`
            : queued
              ? 'Queued'
              : level > 0 ? `At level ${SKILL_ROMAN[level]}` : 'Not started';
        return (
          <li key={reqId} className="flex flex-col gap-1">
            <div className="flex min-h-[34px] items-center gap-2.5 rounded-lg border border-surface-600/50 bg-surface-900/45 px-2.5 font-ui" style={{ marginLeft: depth * 20 }}>
              <span className={cx('h-2 w-2 shrink-0 rounded-full', met ? 'bg-emerald-400' : training ? 'bg-cyan-400' : queued ? 'bg-violet-400' : 'bg-slate-500')} aria-hidden="true" />
              <span className="flex-1 text-ui-sm text-ink-strong">{skillLevelName(reqId, minLevel)}</span>
              <span className={cx('text-ui-xs', training ? 'text-cyan-200' : queued ? 'text-violet-200' : 'text-ink-subtle')}>{stateText}</span>
            </div>
            {!met && <ul className="flex flex-col gap-1"><RequirementList skillId={reqId} depth={depth + 1} /></ul>}
          </li>
        );
      })}
    </>
  );
}

function SkillDetail({ skillId, standing }: { skillId: string; standing: SkillStanding }) {
  const state = useGameStore(s => s.state);
  const addSkill = useGameStore(s => s.addSkillToQueue);
  const queueSkillPlan = useGameStore(s => s.queueSkillPlan);
  const [message, setMessage] = useState<string | null>(null);
  const def = SKILL_DEFINITIONS[skillId];
  if (!def) return null;
  const now = state.lastUpdatedAt;
  const projection = projectSkillQueue(state.systems.skills);
  const nextLevel = standing.pendingLevel + 1;
  const highlightTrain = isTutorialStepCurrent(state, 'queue-first-skill') && skillId === 'trade';
  const pilots = Object.values(state.systems.fleet.pilots ?? {});
  const pilotsWithIt = pilots.filter(pilot => (pilot.skills?.levels?.[skillId] ?? 0) > 0).length;
  const plan = standing.status === 'locked' && nextLevel <= 5 ? planSkillTraining(state.systems.skills, skillId, nextLevel as SkillQueueEntry['targetLevel']) : [];
  const summary = planSummary(plan, state);

  const queue = (target: number) => {
    const ok = addSkill(skillId, target as SkillQueueEntry['targetLevel']);
    setMessage(ok ? null : 'That could not be queued. The queue may be full.');
  };

  return (
    <div className="flex flex-col gap-4 border-t border-surface-600/50 px-3.5 pb-4 pt-3">
      <p className="font-ui text-ui-sm text-ink-muted">{def.description}</p>

      <DetailSection title="Levels" trailing={`×${def.rank} training time`}>
        <ol className="flex flex-col">
          {[1, 2, 3, 4, 5].map(level => {
            const opens = [
              ...(level === 1 ? (def.unlocks ?? []).map(describeSkillUnlock) : []),
              ...skillsOpenedAt(skillId, level).map(id => SKILL_DEFINITIONS[id]?.name ?? id),
            ];
            const done = level <= standing.level;
            const training = level === standing.trainingLevel;
            const queued = !done && !training && level <= standing.pendingLevel;
            return (
              <li key={level} className="flex min-h-[34px] items-center gap-3 border-b border-surface-600/30 py-1.5 font-ui last:border-b-0">
                <span className={cx('w-7 shrink-0 font-num text-ui-xs font-semibold', done ? 'text-cyan-300' : training ? 'text-cyan-200' : queued ? 'text-violet-300' : 'text-ink-subtle')}>{SKILL_ROMAN[level]}</span>
                <span className="min-w-0 flex-1 text-ui-xs text-ink">
                  {def.effects.map(effect => describeSkillEffect(effect.modifier, effect.valuePerLevel)).join(', ')}
                  {opens.length > 0 && <span className="text-emerald-300"> · opens {opens.join(', ')}</span>}
                </span>
                <span className="shrink-0 font-num text-ui-2xs text-ink-subtle">
                  {done ? 'trained' : training ? 'training' : queued ? 'queued' : formatCountdown(secondsBetweenLevels(skillId, level - 1, level))}
                </span>
              </li>
            );
          })}
        </ol>
        {standing.level > 0 && (
          <p className="font-ui text-ui-2xs text-ink-subtle">
            Now: {def.effects.map(effect => describeSkillEffect(effect.modifier, effect.valuePerLevel * standing.level)).join(', ')}
          </p>
        )}
      </DetailSection>

      {Object.keys(def.prerequisiteSkills ?? {}).length > 0 && (
        <DetailSection title="Requires">
          <ul className="flex flex-col gap-1"><RequirementList skillId={skillId} /></ul>
        </DetailSection>
      )}

      {standing.status === 'maxed' ? null : standing.status === 'locked' ? (
        plan.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="font-ui text-ui-xs text-ink-muted">
              Adds {summary.text} to the end of the queue. Ready {formatClockTime(now + (projection.totalSeconds + summary.seconds) * 1000, now)}.
            </p>
            <ActionButton tone="primary" className="self-start" onClick={() => setMessage(queueSkillPlan(skillId, nextLevel as SkillQueueEntry['targetLevel']) ? null : 'That plan does not fit in the queue.')}>
              Queue with prerequisites · {formatCountdown(summary.seconds)}
            </ActionButton>
          </div>
        )
      ) : nextLevel <= 5 && (
        <div className="flex flex-wrap items-center gap-2">
          <span data-tutorial-anchor={highlightTrain ? 'skills-trade-train-next' : undefined} className={cx('inline-flex', highlightTrain && 'tutorial-breathe relative z-[74] rounded-lg')}>
            <ActionButton tone="primary" onClick={() => queue(nextLevel)}>
              Add {SKILL_ROMAN[nextLevel]} · {formatCountdown(secondsBetweenLevels(skillId, standing.pendingLevel, nextLevel))}
            </ActionButton>
          </span>
          {nextLevel < 5 && (
            <ActionButton tone="ghost" onClick={() => queue(5)}>
              Train to V · {formatCountdown(secondsBetweenLevels(skillId, standing.pendingLevel, 5))}
            </ActionButton>
          )}
        </div>
      )}
      {message && <p className="font-ui text-ui-xs text-amber-300">{message}</p>}

      {def.pilotTrainable && pilots.length > 0 && (
        <p className="font-ui text-ui-2xs text-ink-subtle">
          Pilots can train this too. {pilotsWithIt} of {pilots.length} already have level I.
        </p>
      )}
    </div>
  );
}

/** <summary>Every corporation skill by group, with level boxes, quick add and an expandable detail.</summary> */
export function SkillCatalogue({ category, onCategoryChange, openSkillId, onOpenSkill }: {
  category: string;
  onCategoryChange: (category: string) => void;
  openSkillId: string | null;
  onOpenSkill: (skillId: string | null) => void;
}) {
  const state = useGameStore(s => s.state);
  const addSkill = useGameStore(s => s.addSkillToQueue);
  const queueSkillPlan = useGameStore(s => s.queueSkillPlan);
  const [filter, setFilter] = useState<SkillFilter>('all');
  const openRef = useRef<HTMLDivElement | null>(null);
  const skills = state.systems.skills;
  const projected = projectedSkillLevels(skills);
  const projection = projectSkillQueue(skills);
  const totals = skillLevelTotals(skills);
  const groupTotals = skillLevelTotals(skills, category);

  useEffect(() => {
    openRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [openSkillId]);

  const ids = (SKILL_CATEGORIES[category] ?? []).filter(id => {
    if (filter === 'all') return true;
    const status = skillStanding(skills, id, projected).status;
    return filter === 'locked' ? status === 'locked' : status !== 'locked' && status !== 'maxed';
  });

  return (
    <DetailSection title="All skills" trailing={`${totals.done} of ${totals.total} levels`}>
      <PillChoice
        label="Skill group"
        options={Object.keys(SKILL_CATEGORIES).map(id => {
          const group = skillLevelTotals(skills, id);
          return { value: id, label: `${SKILL_CATEGORY_LABELS[id] ?? id} ${group.done}/${group.total}` };
        })}
        value={category}
        onChange={onCategoryChange}
      />
      <div className="flex items-center gap-3">
        <PillChoice label="Skill filter" options={FILTERS} value={filter} onChange={setFilter} />
        <span className="ml-auto font-ui text-ui-2xs text-ink-subtle">{groupTotals.done} of {groupTotals.total} in this group</span>
      </div>
      {ids.length === 0 ? (
        <QuietNote>No skills match.</QuietNote>
      ) : (
        <div className="flex flex-col gap-1.5">
          {ids.map(id => {
            const def = SKILL_DEFINITIONS[id];
            const standing = skillStanding(skills, id, projected);
            const expanded = openSkillId === id;
            const locked = standing.status === 'locked';
            const next = standing.pendingLevel + 1;
            const progress = standing.trainingLevel && projection.active ? 1 - projection.active.remainingSeconds / projection.active.totalSeconds : 0;
            return (
              <div key={id} ref={expanded ? openRef : undefined}>
                <RosterRow expanded={expanded}>
                  <div className="flex items-center pr-2">
                    <div className="min-w-0 flex-1">
                      <RosterRowButton expanded={expanded} onToggle={() => onOpenSkill(expanded ? null : id)}>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex items-baseline gap-2">
                            <span className={cx('truncate text-ui-sm font-semibold', locked ? 'text-ink-muted' : 'text-ink-strong')}>{def.name}</span>
                            <span className="font-num text-ui-2xs text-ink-subtle">×{def.rank}</span>
                          </span>
                          <span className={cx('truncate text-ui-xs', locked ? 'text-ink-subtle' : 'text-ink-muted')}>{rowSubtitle(state, id, standing)}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <SkillLevelBoxes name={def.name} level={standing.level} pendingLevel={standing.pendingLevel} trainingLevel={standing.trainingLevel} locked={locked} progress={progress} />
                          <span className={cx('font-num text-ui-2xs', standing.status === 'training' ? 'text-cyan-200' : standing.status === 'queued' ? 'text-violet-200' : 'text-ink-subtle')}>
                            {rowTime(id, standing, projection.active?.remainingSeconds ?? null)}
                          </span>
                        </span>
                      </RosterRowButton>
                    </div>
                    {standing.status !== 'maxed' && next <= 5 && (
                      <IconButton
                        label={locked ? `Plan ${def.name} with prerequisites` : `Add ${skillLevelName(id, next)} to the queue`}
                        onClick={() => (locked ? queueSkillPlan(id, next as SkillQueueEntry['targetLevel']) : addSkill(id, next as SkillQueueEntry['targetLevel']))}
                      >
                        <PlusIcon />
                      </IconButton>
                    )}
                  </div>
                  {expanded && <SkillDetail skillId={id} standing={standing} />}
                </RosterRow>
              </div>
            );
          })}
        </div>
      )}
    </DetailSection>
  );
}
