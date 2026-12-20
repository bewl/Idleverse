import { STATUS_TOKENS, cx, type Status } from '@/ui/primitives/status';

interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  status?: Status;
  label?: string;
  className?: string;
}

/** <summary>Small trend line for a series of samples. Renders nothing with fewer than two samples.</summary> */
export function Sparkline({ values, width = 64, height = 22, status = 'active', label, className }: SparklineProps) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const points = values
    .map((value, index) => `${(index * step).toFixed(1)},${(height - 2 - ((value - min) / span) * (height - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cx('shrink-0', STATUS_TOKENS[status].text, className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
