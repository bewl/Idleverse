import { clamp01, formatPercent } from '@/ui/primitives/format';
import { cx, STATUS_TOKENS, type Status } from '@/ui/primitives/status';

interface MeterProps {
  value: number;
  status?: Status;
  label: string;
  size?: 'sm' | 'md';
  showValue?: boolean;
  valueText?: string;
  className?: string;
}

export function Meter({ value, status = 'active', label, size = 'sm', showValue = false, valueText, className }: MeterProps) {
  const fraction = clamp01(value);
  const text = valueText ?? formatPercent(fraction);
  return (
    <div className={cx('flex items-center gap-2', className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
        aria-valuetext={text}
        className={cx('relative min-w-0 flex-1 overflow-hidden rounded-full bg-surface-600/70', size === 'sm' ? 'h-1' : 'h-1.5')}
      >
        <div
          className={cx('h-full rounded-full transition-[width] duration-700 ease-linear', STATUS_TOKENS[status].fill)}
          style={{ width: `${fraction * 100}%` }}
        />
      </div>
      {showValue && <span className={cx('shrink-0 whitespace-nowrap text-right font-num text-ui-2xs text-ink-muted', valueText ? 'min-w-10' : 'w-10')}>{text}</span>}
    </div>
  );
}
