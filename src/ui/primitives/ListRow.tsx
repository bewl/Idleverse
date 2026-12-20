import type { ReactNode } from 'react';
import { StatusDot } from '@/ui/primitives/StatusDot';
import { cx, type Status } from '@/ui/primitives/status';

interface ListRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  status?: Status;
  leading?: ReactNode;
  value?: ReactNode;
  detail?: ReactNode;
  selected?: boolean;
  onSelect?: () => void;
  className?: string;
}

export function ListRow({ title, subtitle, status, leading, value, detail, selected = false, onSelect, className }: ListRowProps) {
  const content = (
    <>
      {status && <StatusDot status={status} />}
      {leading && <span className="inline-flex shrink-0 text-ink-subtle">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-ui text-ui-sm font-medium text-ink-strong">{title}</span>
        {subtitle && <span className="block truncate font-ui text-ui-xs text-ink-subtle">{subtitle}</span>}
        {detail && <span className="mt-1.5 block">{detail}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-right font-num text-ui-sm text-ink">{value}</span>}
    </>
  );

  const base = cx(
    'flex w-full items-center gap-3 border-l-2 px-4 py-2 text-left',
    selected ? 'border-cyan-400 bg-cyan-500/10' : 'border-transparent',
    className,
  );

  if (!onSelect) return <div className={base}>{content}</div>;

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cx(base, 'min-h-[44px] transition-colors hover:bg-surface-700/60 focus-visible:bg-surface-700/60 focus-visible:outline-none')}
    >
      {content}
    </button>
  );
}

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  meta?: ReactNode;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
  className?: string;
}

const STAT_TONES: Record<NonNullable<StatProps['tone']>, string> = {
  default: 'text-ink-strong',
  positive: 'text-emerald-300',
  negative: 'text-red-300',
  warning: 'text-amber-300',
};

export function Stat({ label, value, meta, tone = 'default', className }: StatProps) {
  return (
    <div className={cx('min-w-0', className)}>
      <dt className="truncate font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">{label}</dt>
      <dd className={cx('truncate font-num text-ui-lg font-semibold tabular-nums', STAT_TONES[tone])}>{value}</dd>
      {meta && <dd className="truncate font-ui text-ui-xs text-ink-subtle">{meta}</dd>}
    </div>
  );
}
