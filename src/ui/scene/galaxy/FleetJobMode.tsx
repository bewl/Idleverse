import type { FleetSummary } from '@/game/selectors/fleets';
import { FLEET_JOB_LABEL, JOB_SORT_LABEL, worstSecurity, type CompareRow, type FleetJob, type FleetJobKind, type JobOption } from '@/game/selectors/fleetJobs';
import { jobPitch, optionTripText } from '@/ui/scene/galaxy/fleetJobHooks';
import { ActionButton, CompareTable, Panel, compareDelta, cx, formatCompareValue } from '@/ui/primitives';


const JOB_TARGET: Record<FleetJobKind, string> = {
  mine: 'free belts',
  trade: 'paying runs',
  haul: 'HQ',
  explore: 'systems with fresh signals',
  patrol: 'pirates it outguns',
  move: 'any star',
};

function fallbackRows(option: JobOption): CompareRow[] {
  return [
    { label: 'Doing', format: 'text', now: null, next: option.title, better: null },
    { label: 'Trip there', format: 'seconds', now: null, next: option.travelSeconds, better: 'lower' },
    { label: 'Worst security', format: 'security', now: null, next: worstSecurity(option.legSecurity), better: 'lower' },
  ];
}

/** <summary>The bar of jobs shown when a fleet is selected on the map: one button per job with its best payoff or why it is locked.</summary> */
export function FleetJobBar({ fleetName, jobs, summary, activeKind, onPick, onClose, compact }: {
  fleetName: string;
  jobs: FleetJob[];
  summary: FleetSummary | null;
  activeKind: FleetJobKind | null;
  onPick: (kind: FleetJobKind) => void;
  onClose?: () => void;
  compact: boolean;
}) {
  return (
    <Panel as="div" aria-label={`Jobs for ${fleetName}`} className={cx('pointer-events-auto flex flex-col gap-2 p-3', compact && 'rounded-b-none border-x-0')}>
      <div className="flex items-center gap-2">
        <span className="font-ui text-ui-xs font-semibold text-ink-muted">Give a job</span>
        <span className="min-w-0 flex-1 truncate font-ui text-ui-sm font-semibold text-ink-strong">{fleetName}</span>
        {onClose && (
          <button type="button" onClick={onClose} className="font-ui text-ui-xs text-ink-subtle hover:text-ink">Close</button>
        )}
      </div>
      <div className={cx('flex gap-1.5', compact ? 'overflow-x-auto pb-1' : 'flex-wrap')}>
        {jobs.map(job => {
          const locked = !!job.locked && job.options.length === 0 && job.kind !== 'move';
          const active = job.kind === activeKind;
          const pitch = jobPitch(job, summary);
          return (
            <button
              key={job.kind}
              type="button"
              disabled={locked}
              title={pitch.detail}
              aria-pressed={active}
              onClick={() => onPick(job.kind)}
              className={cx(
                'flex shrink-0 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left font-ui transition-colors',
                compact ? 'w-[7.5rem]' : 'w-[8.25rem]',
                active ? 'border-cyan-300 bg-cyan-500/20' : locked ? 'cursor-not-allowed border-surface-600/50 bg-surface-950/40' : 'border-surface-600 bg-surface-800 hover:border-cyan-400/60',
              )}
            >
              <span className={cx('text-ui-sm font-semibold', locked ? 'text-ink-subtle' : 'text-ink-strong')}>{FLEET_JOB_LABEL[job.kind]}</span>
              <span className={cx('w-full truncate text-ui-2xs', locked ? 'text-amber-200/80' : pitch.tone === 'good' ? 'text-emerald-300' : pitch.tone === 'bad' ? 'text-rose-300' : 'text-ink-muted')}>{pitch.short}</span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/** <summary>The banner across the top of the map in job mode: what to pick, how, and a way out.</summary> */
export function JobBanner({ fleetName, kind, count, onCancel, compact }: { fleetName: string; kind: FleetJobKind; count: number; onCancel: () => void; compact: boolean }) {
  const sortLabel = JOB_SORT_LABEL[kind];
  return (
    <Panel as="div" role="status" className={cx('pointer-events-auto flex items-start gap-3 border-cyan-400/40 p-3', compact ? 'mx-3' : 'max-w-[30rem]')}>
      <div className="min-w-0 flex-1">
        <p className="font-ui text-ui-sm font-semibold text-cyan-100">{FLEET_JOB_LABEL[kind]} · {fleetName}</p>
        <p className="font-ui text-ui-xs text-ink-muted">
          Highlighted: {JOB_TARGET[kind]}{kind !== 'move' && kind !== 'haul' ? ` · ${count}` : ''}{sortLabel ? ` · labels show ${sortLabel}` : ''}
        </p>
        {!compact && <p className="pt-1 font-ui text-ui-2xs text-ink-subtle">Tip: right-click any star for every order a fleet can take there.</p>}
      </div>
      <ActionButton size="sm" onClick={onCancel}>Cancel</ActionButton>
    </Panel>
  );
}

/** <summary>The job mode side panel: the picked place's preview with what it pays, what it costs and one button, then the other places to pick from.</summary> */
export function JobPanel({ fleetName, kind, option, options, cost, outcome, onPick, onStart, onCancel }: {
  fleetName: string;
  kind: FleetJobKind;
  option: JobOption | null;
  options: JobOption[];
  cost: string | null;
  outcome: { ok: boolean; text: string } | null;
  onPick: (option: JobOption) => void;
  onStart: () => void;
  onCancel: () => void;
}) {
  const others = options.filter(candidate => candidate.id !== option?.id);
  const sortLabel = JOB_SORT_LABEL[kind] ?? null;
  return (
    <div className="flex flex-col gap-3 p-4">
      {option ? (
        <>
          <div className="flex flex-col gap-0.5">
            <h3 className="font-ui text-ui-lg font-semibold text-ink-strong">{option.title}</h3>
            <p className="font-ui text-ui-xs text-ink-subtle">{fleetName} · {optionTripText(option)}</p>
          </div>
          <CompareTable rows={option.compare ?? fallbackRows(option)} />
          {cost && <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 font-ui text-ui-xs text-amber-100">{cost}</p>}
          <div className="flex gap-2">
            <ActionButton tone="primary" onClick={onStart}>{kind === 'trade' ? 'Start run' : kind === 'move' ? 'Move here' : `Start ${kind === 'haul' ? 'hauling' : kind === 'mine' ? 'mining' : kind === 'explore' ? 'exploring' : 'patrol'}`}</ActionButton>
            <ActionButton tone="ghost" onClick={onCancel}>Cancel</ActionButton>
          </div>
        </>
      ) : (
        <p className="font-ui text-ui-sm text-ink-muted">
          {kind === 'move' ? 'Click any star on the map.' : options.length > 0 ? 'Click a highlighted star on the map, or pick one below.' : 'Nowhere in reach right now.'}
        </p>
      )}
      {outcome && (
        <p role="status" className={cx('font-ui text-ui-xs', outcome.ok ? 'text-emerald-300' : 'text-amber-200')}>{outcome.text}</p>
      )}
      {others.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1">
          <p className="flex items-baseline gap-2 font-ui text-ui-xs font-semibold text-ink-muted">
            <span>{option ? 'Other places' : 'Places'}</span>
            {sortLabel && <span className="ml-auto font-normal normal-case tracking-normal">sorted by {sortLabel}</span>}
          </p>
          {others.map(candidate => {
            const key = sortLabel ? candidate.compare?.find(row => row.label === sortLabel) ?? null : null;
            const delta = key ? compareDelta(key) : null;
            return (
              <button
                key={candidate.id}
                type="button"
                onClick={() => onPick(candidate)}
                className="flex items-center gap-2 rounded-lg border border-surface-600/60 bg-surface-900/50 px-3 py-2 text-left font-ui transition-colors hover:border-cyan-400/50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ui-sm text-ink-strong">{candidate.title}</span>
                  <span className="block text-ui-2xs text-ink-subtle">{optionTripText(candidate)}</span>
                </span>
                {key && (
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="font-num text-ui-sm text-ink-strong">{formatCompareValue(key.format, key.next)}</span>
                    {delta && <span className={cx('font-num text-ui-2xs', delta.tone === 'good' ? 'text-emerald-300' : delta.tone === 'bad' ? 'text-rose-300' : 'text-ink-subtle')}>{delta.text}</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
