import type { ReactNode } from 'react';
import { cx } from '@/ui/primitives';

/** <summary>A titled block inside an expanded roster row.</summary> */
export function DetailSection({ title, trailing, children }: { title: string; trailing?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <h4 className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">{title}</h4>
        {trailing && <span className="ml-auto font-ui text-ui-2xs text-ink-subtle">{trailing}</span>}
      </div>
      {children}
    </section>
  );
}

/** <summary>Five level boxes, filled up to the trained level, with the level in training outlined.</summary> */
export function LevelBoxes({ level, training, label }: { level: number; training?: number | null; label: string }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${label}: level ${level} of 5`}>
      {[1, 2, 3, 4, 5].map(step => (
        <span
          key={step}
          className={cx(
            'h-2.5 w-2.5 rounded-[2px] border',
            step <= level ? 'border-cyan-300/70 bg-cyan-300/80' : step === training ? 'border-cyan-300/70 bg-transparent' : 'border-surface-600 bg-surface-800',
          )}
        />
      ))}
    </span>
  );
}

/** <summary>A row of small pill toggles for picking one option, used where a full segmented control is too heavy.</summary> */
export function PillChoice<T extends string>({ options, value, onChange, label, disabled = false }: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | null;
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            'min-h-[30px] rounded-full border px-3 font-ui text-ui-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40',
            value === option.value ? 'border-cyan-400/45 bg-cyan-400/10 font-semibold text-cyan-100' : 'border-surface-600 text-ink hover:border-slate-500',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** <summary>A small labelled figure for an expanded roster row.</summary> */
export function MiniStat({ label, value, tone = 'text-ink-strong' }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-surface-600/50 bg-surface-900/50 px-2.5 py-1.5">
      <span className="font-ui text-ui-2xs uppercase tracking-wider text-ink-subtle">{label}</span>
      <span className={cx('font-num text-ui-sm font-semibold', tone)}>{value}</span>
    </div>
  );
}

/** <summary>The clickable summary line of a roster row; it toggles the row open and reports whether it is open.</summary> */
export function RosterRowButton({ expanded, onToggle, children }: { expanded: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className="flex w-full items-center gap-3 px-3.5 py-3 text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400"
    >
      {children}
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={cx('shrink-0 text-ink-subtle transition-transform', expanded && 'rotate-180')}>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}

/** <summary>The outer frame of one roster row, highlighted while open.</summary> */
export function RosterRow({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  return (
    <article className={cx('overflow-hidden rounded-xl border transition-colors', expanded ? 'border-cyan-400/30 bg-surface-900/70' : 'border-surface-600/60 bg-surface-900/45 hover:border-slate-500/60')}>
      {children}
    </article>
  );
}

/** <summary>A compact native dropdown styled to match the panel, with an optional empty choice.</summary> */
export function SelectField({ label, value, options, onChange, emptyLabel, disabled = false, className }: {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
  emptyLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value)}
      className={cx(
        'min-h-[32px] rounded-lg border border-surface-600 bg-surface-800 px-2.5 font-ui text-ui-xs text-ink-strong transition-colors hover:border-slate-500 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
      {options.map(option => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}

/** <summary>A quiet bordered note for empty states and explanations inside setup views.</summary> */
export function QuietNote({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'warn' }) {
  return (
    <p className={cx('rounded-xl border border-dashed px-3.5 py-3 font-ui text-ui-xs leading-relaxed', tone === 'warn' ? 'border-amber-400/40 text-amber-200' : 'border-surface-600 text-ink-muted')}>
      {children}
    </p>
  );
}
