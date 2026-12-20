import { cx } from '@/ui/primitives/status';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  mode?: 'tabs' | 'toggle';
  className?: string;
}

export function Segmented<T extends string>({ options, value, onChange, label, mode = 'toggle', className }: SegmentedProps<T>) {
  const isTabs = mode === 'tabs';
  return (
    <div role={isTabs ? 'tablist' : 'group'} aria-label={label} className={cx('shell-segmented', className)}>
      {options.map(option => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role={isTabs ? 'tab' : undefined}
            aria-selected={isTabs ? active : undefined}
            aria-pressed={isTabs ? undefined : active}
            className={cx('shell-segmented-btn', active && 'shell-segmented-btn--active')}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
