import { cx } from '@/ui/primitives/status';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  /** <summary>The chosen option, or null when none of them applies.</summary> */
  value: T | null;
  onChange: (value: T) => void;
  label: string;
  mode?: 'tabs' | 'toggle';
  /** <summary>Narrower buttons that share the full width, for a row of many tabs.</summary> */
  dense?: boolean;
  className?: string;
}

export function Segmented<T extends string>({ options, value, onChange, label, mode = 'toggle', dense = false, className }: SegmentedProps<T>) {
  const isTabs = mode === 'tabs';
  return (
    <div role={isTabs ? 'tablist' : 'group'} aria-label={label} className={cx('shell-segmented', dense && 'shell-segmented--dense', className)}>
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
