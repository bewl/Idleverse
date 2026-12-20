import type { ReactNode } from 'react';
import { cx, STATUS_LABELS, STATUS_TOKENS, type Status } from '@/ui/primitives/status';

interface StatusDotProps {
  status: Status;
  label?: string;
  pulse?: boolean;
  className?: string;
}

export function StatusDot({ status, label, pulse = status === 'active', className }: StatusDotProps) {
  const tokens = STATUS_TOKENS[status];
  return (
    <span
      role="img"
      aria-label={label ?? STATUS_LABELS[status]}
      className={cx('relative inline-flex h-2 w-2 shrink-0', className)}
    >
      {pulse && <span className={cx('absolute inset-0 animate-ping rounded-full opacity-60', tokens.dot)} />}
      <span className={cx('relative inline-flex h-2 w-2 rounded-full', tokens.dot)} />
    </span>
  );
}

interface StatusChipProps {
  status: Status;
  children?: ReactNode;
  className?: string;
}

export function StatusChip({ status, children, className }: StatusChipProps) {
  const tokens = STATUS_TOKENS[status];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-ui text-ui-2xs font-semibold uppercase tracking-wide',
        tokens.border,
        tokens.soft,
        tokens.text,
        className,
      )}
    >
      <span aria-hidden="true" className={cx('h-1.5 w-1.5 shrink-0 rounded-full', tokens.dot)} />
      {children ?? STATUS_LABELS[status]}
    </span>
  );
}
