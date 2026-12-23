import { useContext, useState, type ReactNode } from 'react';
import { FOCUS_DEFINITIONS, FOCUS_IDS } from '@/game/focus/focus.config';
import { RANK_STEPS, pathCount, pathRank, type PathUnlock } from '@/game/paths/ranks';
import { fleetChoices, type FleetChoice } from '@/ui/features/paths/pathFormat';
import { PathArtContext, usePaths } from '@/ui/features/paths/pathsContext';
import { FOCUS_PLACE } from '@/ui/features/founding/focusPlace';
import { ActionButton, Dropdown, Meter, PlaceArt, compactNumber, cx } from '@/ui/primitives';

/**
 * <summary>A card for one contract, target, chart or plan: a picture, a title, a line under it, and an action at the top right.</summary>
 * <param name="art">The card's own picture, about 52 pixels high; by default the one of the open tab.</param>
 */
export function PathItem({ art, title, detail, action, tone = 'plain', children }: { art?: ReactNode; title: ReactNode; detail?: ReactNode; action?: ReactNode; tone?: 'plain' | 'active' | 'warn'; children?: ReactNode }) {
  const place = useContext(PathArtContext);
  return (
    <article className={cx('flex flex-col gap-3 rounded-xl border px-3.5 py-3', tone === 'active' ? 'border-cyan-400/40 bg-[#0a1322]' : tone === 'warn' ? 'border-amber-400/40 bg-amber-400/[0.05]' : 'border-transparent bg-slate-400/[0.055]')}>
      <div className="flex flex-wrap items-center gap-3">
        {art ?? (place && <PlaceArt place={place} width={72} height={48} />)}
        <span className="flex min-w-[8rem] flex-1 flex-col gap-0.5">
          <span className="font-ui text-ui-base font-semibold text-ink-strong">{title}</span>
          {detail && <span className="font-ui text-ui-xs text-ink-muted">{detail}</span>}
        </span>
        {action}
      </div>
      {children}
    </article>
  );
}

/** <summary>A row of labelled numbers.</summary> */
export function FactRow({ facts }: { facts: ReadonlyArray<{ label: string; value: ReactNode; tone?: string } | null | false> }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2">
      {facts.map(fact => fact && (
        <div key={fact.label} className="flex flex-col">
          <dt className="font-ui text-ui-xs text-ink-subtle">{fact.label}</dt>
          <dd className={cx('font-num text-ui-sm', fact.tone ?? 'text-ink-strong')}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** <summary>What a locked part needs: the rank that opens it and how far along its goal is.</summary> */
export function LockedPart({ unlock }: { unlock: PathUnlock }) {
  const { state } = usePaths();
  const focus = FOCUS_IDS.find(id => RANK_STEPS[id].some(step => step.unlock === unlock));
  if (!focus) return null;
  const step = RANK_STEPS[focus].find(entry => entry.unlock === unlock)!;
  const rank = pathRank(state, focus);
  const next = RANK_STEPS[focus].find(entry => entry.rank === rank + 1);
  const count = next ? pathCount(state, next.counter) : 0;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-surface-600 px-3.5 py-3">
      <span className="flex items-center gap-3">
        <PlaceArt place={FOCUS_PLACE[focus]} width={72} height={48} className="opacity-60" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 font-ui">
          <span className="text-ui-base font-semibold text-ink-strong">{step.unlockName} <span className="text-ui-xs font-normal text-ink-muted">{FOCUS_DEFINITIONS[focus].name} rank {step.rank}</span></span>
          <span className="text-ui-xs text-ink-muted">{step.unlockText}</span>
        </span>
      </span>
      {next && (
        <>
          <span className="flex items-baseline justify-between gap-3 font-ui text-ui-xs text-ink-muted"><span>Rank {next.rank}: {next.goalText}</span><span className="shrink-0 font-num">{compactNumber(Math.min(count, next.goal))} / {compactNumber(next.goal)}</span></span>
          <Meter value={count / next.goal} label={`${FOCUS_DEFINITIONS[focus].name} rank ${next.rank}`} />
        </>
      )}
    </div>
  );
}

/**
 * <summary>Picks a fleet and sends it. Starts on the first fleet that can go; the others say why they can't.</summary>
 * <param name="blocker">What keeps a fleet from the job, or null when it can go.</param>
 * <param name="detail">The number that matters for the job, such as its rating.</param>
 */
export function FleetSend({ label, blocker, detail, onSend, onPick }: { label: string; blocker: (fleetId: string) => string | null; detail: (fleetId: string) => string; onSend: (fleetId: string) => void; onPick?: (fleetId: string) => void }) {
  const { state } = usePaths();
  const [picked, setPicked] = useState<string | null>(null);
  const choices = fleetChoices(state, blocker, detail);
  const chosen: FleetChoice | undefined = choices.find(choice => choice.id === picked) ?? choices[0];
  if (!chosen) return <span className="font-ui text-ui-xs text-ink-muted">No fleets</span>;
  return (
    <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
      <Dropdown label={`Fleet for ${label}`} value={chosen.id} menuWidth={280} options={choices.map(choice => ({ value: choice.id, label: choice.name, description: choice.blocker ?? choice.detail, disabled: !!choice.blocker }))} onChange={id => { setPicked(id); onPick?.(id); }} />
      <ActionButton tone="solid" disabled={!!chosen.blocker} onClick={() => onSend(chosen.id)}>{label}</ActionButton>
      {chosen.blocker && <span className="w-full text-right font-ui text-ui-2xs text-amber-200">{chosen.name}: {chosen.blocker}</span>}
    </span>
  );
}
