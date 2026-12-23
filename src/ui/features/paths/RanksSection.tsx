import { useState } from 'react';
import { FOCUS_DEFINITIONS, FOCUS_IDS, corpFocuses, type FocusId } from '@/game/focus/focus.config';
import { FLEETS_PER_PATH, focusSlots } from '@/game/paths/focuses';
import { FIRST_RANK_NAME, RANK_STEPS, TOP_RANK, nextRankStep, pathCount, pathRank } from '@/game/paths/ranks';
import { useGameStore } from '@/stores/gameStore';
import { DetailSection } from '@/ui/features/fleets/rosterParts';
import { FocusIcon } from '@/ui/features/founding/FocusIcon';
import { cheaperLicenceNames } from '@/ui/features/founding/focusFacts';
import { ActionButton, Meter, compactNumber, cx } from '@/ui/primitives';

function RankPips({ rank }: { rank: number }) {
  return (
    <span className="inline-flex gap-1" role="img" aria-label={`Rank ${rank} of ${TOP_RANK}`}>
      {Array.from({ length: TOP_RANK }, (_, index) => (
        <span key={index} className={cx('h-2 w-4 rounded-sm border', index < rank ? 'border-cyan-300/70 bg-cyan-300/80' : 'border-surface-600 bg-surface-800')} />
      ))}
    </span>
  );
}

function PathCard({ focus, open, onToggleOpen }: { focus: FocusId; open: boolean; onToggleOpen: () => void }) {
  const state = useGameStore(s => s.state);
  const toggleCorpFocus = useGameStore(s => s.toggleCorpFocus);
  const def = FOCUS_DEFINITIONS[focus];
  const rank = pathRank(state, focus);
  const next = nextRankStep(state, focus);
  const followed = corpFocuses(state.corp);
  const on = followed.includes(focus);
  const slots = focusSlots(state);
  const only = on && followed.length === 1;
  const full = !on && slots > 1 && followed.length >= slots;
  const count = next ? pathCount(state, next.counter) : 0;
  const label = on ? 'Following' : slots === 1 ? 'Switch to this' : 'Follow';

  return (
    <article className={cx('flex flex-col gap-2.5 rounded-xl border px-3.5 pb-3 pt-2.5', on ? 'border-cyan-400/40 bg-[#0a1322]' : 'border-transparent bg-slate-400/[0.055]')}>
      <div className="flex items-center gap-3">
        <FocusIcon focus={focus} width={92} height={58} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-ui text-ui-base font-semibold text-ink-strong">{def.name} <span className="font-num text-ui-sm font-normal text-ink-muted">rank {rank}</span></span>
          <RankPips rank={rank} />
        </span>
        <ActionButton tone={on ? 'quiet' : 'tint'} disabled={only || full} aria-pressed={on} title={only ? 'The corporation always follows at least one path' : full ? `Room for ${slots}. Rank 3 in another path adds one` : undefined} onClick={() => toggleCorpFocus(focus)}>{label}</ActionButton>
      </div>
      {next ? (
        <div className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3 font-ui text-ui-sm text-ink"><span>{next.goalText}</span><span className="shrink-0 font-num text-ui-xs text-ink-muted">{compactNumber(Math.min(count, next.goal))} / {compactNumber(next.goal)}</span></span>
          <Meter value={count / next.goal} label={`${def.name}, rank ${next.rank}`} size="md" />
          <span className="font-ui text-ui-xs text-ink-muted">Rank {next.rank} opens {next.unlockName}. {next.unlockText}</span>
        </div>
      ) : <span className="font-ui text-ui-sm text-emerald-300">Every rank reached.</span>}
      <button type="button" aria-expanded={open} onClick={onToggleOpen} className="self-start font-ui text-ui-xs text-cyan-300 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400">{open ? 'Hide ranks' : 'All ranks'}</button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-surface-600/50 pt-3">
          <ol className="flex flex-col gap-1.5">
            {[{ rank: 1, name: FIRST_RANK_NAME[focus], goal: 'From the start' }, ...RANK_STEPS[focus].map(step => ({ rank: step.rank, name: step.unlockName, goal: step.goalText }))].map(row => (
              <li key={row.rank} className="flex items-baseline gap-3 font-ui text-ui-sm">
                <span className={cx('w-4 shrink-0 font-num', row.rank <= rank ? 'text-cyan-200' : 'text-ink-subtle')}>{row.rank}</span>
                <span className={cx('min-w-0 flex-1', row.rank <= rank ? 'text-ink-strong' : 'text-ink-muted')}>{row.name}</span>
                <span className="text-right text-ui-xs text-ink-subtle">{row.goal}</span>
              </li>
            ))}
          </ol>
          <span className="font-ui text-ui-xs text-ink-muted">Licences 20% cheaper while followed: {cheaperLicenceNames(focus)}</span>
        </div>
      )}
    </article>
  );
}

/** <summary>The four paths with their ranks: how far each has come, what the next rank opens, and which ones the corporation follows.</summary> */
export function RanksSection() {
  const state = useGameStore(s => s.state);
  const [open, setOpen] = useState<FocusId | null>(null);
  const slots = focusSlots(state);
  return (
    <DetailSection title="Paths" trailing={<span>Following <span className="font-num">{corpFocuses(state.corp).length}</span> of <span className="font-num">{slots}</span>{slots < FOCUS_IDS.length && ` · rank 3 in a path adds one and ${FLEETS_PER_PATH} fleet slots`}</span>}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] items-start gap-3">
        {FOCUS_IDS.map(focus => <PathCard key={focus} focus={focus} open={open === focus} onToggleOpen={() => setOpen(open === focus ? null : focus)} />)}
      </div>
    </DetailSection>
  );
}
