import { Meter } from '@/ui/primitives/Meter';
import { formatCountdown, timerProgress } from '@/ui/primitives/format';
import { cx, type Status } from '@/ui/primitives/status';
import { useNow } from '@/ui/primitives/useNow';

interface TimerProps {
  endsAt: number;
  durationSeconds: number;
  label: string;
  status?: Status;
  showMeter?: boolean;
  className?: string;
}

export function Timer({ endsAt, durationSeconds, label, status = 'active', showMeter = true, className }: TimerProps) {
  const now = useNow();
  const { remaining, fraction } = timerProgress(endsAt, durationSeconds, now);
  const done = remaining <= 0;
  const countdown = formatCountdown(remaining);

  return (
    <div className={cx('flex min-w-0 items-center gap-2', className)}>
      {showMeter && <Meter value={fraction} status={done ? 'done' : status} label={`${label} progress`} className="flex-1" />}
      <time
        dateTime={`PT${Math.ceil(remaining)}S`}
        aria-label={`${label}: ${done ? 'complete' : `${countdown} remaining`}`}
        className={cx('shrink-0 font-num text-ui-xs tabular-nums', done ? 'text-emerald-300' : 'text-ink')}
      >
        {countdown}
      </time>
    </div>
  );
}
