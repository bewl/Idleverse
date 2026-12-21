import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { moveSkillQueueEntry } from '@/game/systems/skills/skills.logic';
import { isTutorialStepCurrent } from '@/game/progression/tutorialSequence';
import { describeSkillLevel, describeSkillUnlock, projectSkillQueue, skillsOpenedAt, suggestUnlockSkills, secondsBetweenLevels } from '@/game/selectors/skills';
import { DetailSection, QuietNote } from '@/ui/features/fleets/rosterParts';
import { formatClockTime, skillLevelName } from '@/ui/features/skills/skillFormat';
import { ActionButton, CloseIcon, IconButton, Meter, formatCountdown, cx } from '@/ui/primitives';

function ArrowIcon({ direction }: { direction: 'up' | 'down' }) {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d={direction === 'up' ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  );
}

function opensText(skillId: string, level: number): string | null {
  const def = SKILL_DEFINITIONS[skillId];
  const parts = [
    ...(level === 1 ? (def?.unlocks ?? []).map(describeSkillUnlock) : []),
    ...skillsOpenedAt(skillId, level).map(id => SKILL_DEFINITIONS[id]?.name ?? id),
  ];
  return parts.length ? parts.join(', ') : null;
}

function IdleTraining({ onPick }: { onPick: (skillId: string) => void }) {
  const state = useGameStore(s => s.state);
  const queueSkillPlan = useGameStore(s => s.queueSkillPlan);
  const suggestions = suggestUnlockSkills(state);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-400/30 bg-amber-400/[0.05] px-4 py-3.5">
      <div className="flex flex-col gap-0.5 font-ui">
        <span className="text-ui-sm font-semibold text-amber-100">Nothing is training</span>
        <span className="text-ui-xs text-ink-muted">Skills train in real time, even while you are away. Pick one below, or start with one of these.</span>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map(id => (
            <ActionButton key={id} size="sm" onClick={() => { queueSkillPlan(id, 1); onPick(id); }}>
              {skillLevelName(id, 1)} · {formatCountdown(secondsBetweenLevels(id, 0, 1))}
            </ActionButton>
          ))}
        </div>
      )}
    </div>
  );
}

/** <summary>The skill in training and the queue behind it, laid out in time with wall-clock finish times.</summary> */
export function SkillQueueView({ onOpenSkill }: { onOpenSkill: (skillId: string) => void }) {
  const state = useGameStore(s => s.state);
  const removeEntry = useGameStore(s => s.removeSkillFromQueue);
  const moveEntry = useGameStore(s => s.moveSkillInQueue);
  const navigate = useUiStore(s => s.navigate);
  const now = state.lastUpdatedAt;
  const skills = state.systems.skills;
  const { active, segments, totalSeconds } = projectSkillQueue(skills);
  const highlightActive = isTutorialStepCurrent(state, 'complete-first-skill') && active?.skillId === 'trade';
  const firstMovable = skills.activeSkillId && skills.queue[0]?.skillId === skills.activeSkillId ? 1 : 0;

  if (!active) return <IdleTraining onPick={onOpenSkill} />;

  const activeOpens = opensText(active.skillId, active.level);
  const timeline = [{ key: 'active', seconds: active.remainingSeconds, className: 'bg-cyan-400' }, ...segments.map((segment, order) => ({
    key: `${segment.index}`,
    seconds: segment.seconds,
    className: order % 2 ? 'bg-violet-500' : 'bg-violet-400',
  }))];

  return (
    <div className="flex flex-col gap-4">
      <div
        data-tutorial-anchor={highlightActive ? 'skills-active-training' : undefined}
        className={cx('flex flex-col gap-2 rounded-xl border border-cyan-400/35 bg-cyan-400/[0.06] px-4 py-3.5', highlightActive && 'tutorial-breathe relative')}
      >
        <div className="flex items-baseline gap-2 font-ui">
          <span className="text-ui-2xs font-semibold uppercase tracking-wider text-cyan-200/80">Training now</span>
          <span className="ml-auto font-num text-ui-xs text-ink-muted">
            {formatCountdown(active.remainingSeconds)} · done {formatClockTime(now + active.remainingSeconds * 1000, now)}
          </span>
        </div>
        <button type="button" onClick={() => onOpenSkill(active.skillId)} className="self-start text-left font-ui text-ui-lg font-semibold text-ink-strong hover:text-cyan-100">
          {skillLevelName(active.skillId, active.level)}
        </button>
        <Meter value={1 - active.remainingSeconds / active.totalSeconds} label={`${skillLevelName(active.skillId, active.level)} progress`} />
        <p className="font-ui text-ui-xs text-ink-muted">
          {describeSkillLevel(active.skillId)}
          {activeOpens && <> · <span className="text-emerald-300">opens {activeOpens}</span></>}
        </p>
      </div>

      <DetailSection
        title="Queue"
        trailing={segments.length > 0 ? `${segments.length} queued · ends ${formatClockTime(now + totalSeconds * 1000, now)}` : 'empty'}
      >
        <div className="flex h-1.5 gap-px overflow-hidden rounded-full bg-surface-800" aria-hidden="true">
          {timeline.map(part => <span key={part.key} className={cx('min-w-[3px]', part.className)} style={{ flex: Math.max(part.seconds, 1) }} />)}
        </div>
        <div className="flex justify-between font-ui text-ui-2xs text-ink-subtle">
          <span>now</span>
          <span>{formatCountdown(totalSeconds)} of training</span>
        </div>
        {segments.length === 0 ? (
          <QuietNote>Nothing queued after this. Add skills below so training never stops.</QuietNote>
        ) : (
          <ol className="flex flex-col gap-1">
            {segments.map((segment, order) => {
              const canUp = segment.index > firstMovable && moveSkillQueueEntry(skills, segment.index, segment.index - 1) !== skills;
              const canDown = segment.index >= firstMovable && moveSkillQueueEntry(skills, segment.index, segment.index + 1) !== skills;
              const name = skillLevelName(segment.skillId, segment.fromLevel, segment.toLevel);
              return (
                <li key={`${segment.index}-${segment.skillId}`} className="flex min-h-[40px] items-center gap-2.5 rounded-lg border border-surface-600/50 bg-surface-900/50 px-3 py-1.5 font-ui">
                  <span className={cx('h-2 w-2 shrink-0 rounded-full', order % 2 ? 'bg-violet-500' : 'bg-violet-400')} aria-hidden="true" />
                  <button type="button" onClick={() => onOpenSkill(segment.skillId)} className="min-w-0 flex-1 truncate text-left text-ui-sm text-ink-strong hover:text-cyan-100">
                    {name}
                  </button>
                  <span className="font-num text-ui-xs text-ink-muted">{formatCountdown(segment.seconds)}</span>
                  <span className="w-[92px] text-right font-num text-ui-2xs text-ink-subtle">{formatClockTime(now + segment.endsInSeconds * 1000, now)}</span>
                  <span className="flex">
                    <IconButton label={`Move ${name} earlier`} disabled={!canUp} onClick={() => moveEntry(segment.index, segment.index - 1)}>
                      <ArrowIcon direction="up" />
                    </IconButton>
                    <IconButton label={`Move ${name} later`} disabled={!canDown} onClick={() => moveEntry(segment.index, segment.index + 1)}>
                      <ArrowIcon direction="down" />
                    </IconButton>
                    <IconButton label={`Remove ${name}`} onClick={() => removeEntry(segment.index)}>
                      <CloseIcon />
                    </IconButton>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="font-ui text-ui-2xs text-ink-subtle">
          Removing a skill also removes anything queued that needed it. Pilots train their own skills from{' '}
          <button type="button" className="text-cyan-300 underline-offset-2 hover:underline" onClick={() => navigate('fleet')}>Command</button>.
        </p>
      </DetailSection>
    </div>
  );
}
