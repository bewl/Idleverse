import type { ReactNode } from 'react';
import { PlaceArt, cx, type PlaceId } from '@/ui/primitives';

/** <summary>A titled block inside an expanded roster row.</summary> */
export function DetailSection({ title, trailing, children }: { title: string; trailing?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <h4 className="font-ui text-ui-sm font-semibold text-ink-muted">{title}</h4>
        {trailing && <span className="ml-auto font-ui text-ui-xs text-ink-subtle">{trailing}</span>}
      </div>
      {children}
    </section>
  );
}

/** <summary>Level boxes, five unless told otherwise, filled up to the level reached, with the level in training outlined.</summary> */
export function LevelBoxes({ level, training, label, of = 5 }: { level: number; training?: number | null; label: string; of?: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${label}: level ${level} of ${of}`}>
      {Array.from({ length: of }, (_, index) => index + 1).map(step => (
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
export function PillChoice<T extends string>({ options, value, onChange, label, disabled = false, compact = false }: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | null;
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={cx('flex flex-wrap', compact ? 'gap-1' : 'gap-1.5')} role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            'min-h-[30px] rounded-full border font-ui text-ui-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40',
            compact ? 'px-2.5' : 'px-3',
            value === option.value ? 'border-cyan-400/45 bg-cyan-400/10 font-semibold text-cyan-100' : 'border-transparent bg-slate-400/[0.07] text-ink hover:bg-slate-400/15',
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
    <div className="flex flex-col gap-0.5 rounded-lg bg-slate-400/[0.055] px-2.5 py-1.5">
      <span className="font-ui text-ui-xs text-ink-subtle">{label}</span>
      <span className={cx('font-num text-ui-sm font-semibold', tone)}>{value}</span>
    </div>
  );
}

/** <summary>The arrow at the end of a roster row, pointing up while the row is open.</summary> */
export function RowChevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={cx('shrink-0 text-ink-subtle transition-transform', open && 'rotate-180')}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * <summary>The clickable summary line of a roster row; it toggles the row open and reports whether it is open.</summary>
 * <param name="art">A picture shown ahead of the text.</param>
 */
export function RosterRowButton({ expanded, onToggle, art, children }: { expanded: boolean; onToggle: () => void; art?: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className={cx('flex w-full items-center gap-3 text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400', art ? 'min-h-[62px] py-1.5 pl-3 pr-3.5' : 'px-3.5 py-3')}
    >
      {art}
      {children}
      <RowChevron open={expanded} />
    </button>
  );
}

/** <summary>The outer frame of one roster row, highlighted while open.</summary> */
export function RosterRow({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  return (
    <article className={cx('overflow-hidden rounded-xl border transition-colors', expanded ? 'border-cyan-400/40 bg-[#0a1322]' : 'border-transparent bg-slate-400/[0.055] hover:bg-slate-400/10')}>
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

/**
 * <summary>A card headed by a picture on a dark stage, with a title and a status line over it and the controls below.</summary>
 * <param name="place">The building or line of work to picture.</param>
 * <param name="art">A picture of its own for the stage, placed by the caller, in place of a building.</param>
 * <param name="tall">Gives the stage the height of an open fleet card, for a fleet in formation.</param>
 * <param name="status">One line under the title, such as what the place is doing now.</param>
 * <param name="tone">The colour of the frame and status line: active while working, pending while it waits for the player.</param>
 */
export function StageCard({ place, art, tall = false, title, status, trailing, tone = 'plain', children }: {
  place?: PlaceId;
  art?: ReactNode;
  tall?: boolean;
  title: string;
  status?: ReactNode;
  trailing?: ReactNode;
  tone?: 'plain' | 'active' | 'pending';
  children?: ReactNode;
}) {
  return (
    <article aria-label={title} className={cx('shrink-0 overflow-hidden rounded-xl border bg-[#0a1322]', tone === 'active' ? 'border-cyan-400/40' : tone === 'pending' ? 'border-amber-400/35' : 'border-surface-600/60')}>
      <div className={cx('fleet-stage w-full', tall ? 'aspect-[506/178] max-h-[240px]' : 'h-[122px]')}>
        {place && <PlaceArt place={place} width={190} height={112} className="absolute right-4 top-[5px]" />}
        {art}
        <div className="fleet-stage-shade" />
        <div className="absolute inset-x-0 top-0 px-4 pt-3 font-ui">
          <h3 className="max-w-[58%] truncate text-ui-xl font-bold text-ink-strong">{title}</h3>
          {status && <p className={cx('mt-0.5 max-w-[58%] text-ui-sm', tone === 'pending' ? 'text-amber-300' : 'text-ink-muted')}>{status}</p>}
          {trailing && <p className="mt-0.5 max-w-[58%] truncate text-ui-xs text-ink-subtle">{trailing}</p>}
        </div>
      </div>
      {children && <div className="flex flex-col gap-3 px-4 pb-4 pt-3">{children}</div>}
    </article>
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
