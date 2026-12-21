import { SKILL_ROMAN } from '@/game/selectors/skills';
import { cx } from '@/ui/primitives';

/** <summary>Five level boxes: trained levels filled, the level in training half filled, queued levels violet and locked levels dashed.</summary> */
export function SkillLevelBoxes({ level, pendingLevel, trainingLevel, locked, progress = 0, name }: {
  level: number;
  pendingLevel: number;
  trainingLevel: number | null;
  locked: boolean;
  progress?: number;
  name: string;
}) {
  const label = [
    `${name}: level ${level} of 5`,
    trainingLevel ? `training level ${SKILL_ROMAN[trainingLevel]}` : null,
    pendingLevel > (trainingLevel ?? level) ? `queued to level ${SKILL_ROMAN[pendingLevel]}` : null,
  ].filter(Boolean).join(', ');
  return (
    <span className="inline-flex gap-[3px]" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map(step => {
        const training = step === trainingLevel;
        return (
          <span
            key={step}
            className={cx(
              'relative h-3 w-3 overflow-hidden rounded-[3px]',
              step <= level && 'bg-cyan-400',
              training && 'border-[1.5px] border-cyan-400 bg-cyan-400/15',
              !training && step > level && step <= pendingLevel && 'border-[1.5px] border-violet-400 bg-violet-400/20',
              step > pendingLevel && (locked ? 'border-[1.5px] border-dashed border-slate-400/35' : 'border-[1.5px] border-slate-400/40'),
            )}
          >
            {training && <span className="absolute inset-y-0 left-0 bg-cyan-400" style={{ width: `${Math.round(progress * 100)}%` }} />}
          </span>
        );
      })}
    </span>
  );
}
