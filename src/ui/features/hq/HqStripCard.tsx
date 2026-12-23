import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, dayName, plain, span } from '@/ui/features/hq/model/format';
import type { HqStrip } from '@/ui/features/hq/model/nav';
import type { TimeWindow } from '@/game/history/window';
import { HqCard } from '@/ui/features/hq/HqCard';
import { StretchPicker, type Stretch } from '@/ui/primitives/charts';

interface TimeBarsProps {
  columns: HqStrip['columns'];
  /** <summary>The height of the highest bar, as a share of the room.</summary> */
  className?: string;
}

/** <summary>Plain bars of one amount over time, filling the room they are given.</summary> */
export function TimeBars({ columns, className }: TimeBarsProps) {
  const totals = columns.map(column => column.segments.reduce((sum, part) => sum + part.value, 0));
  const high = Math.max(1e-9, ...totals.map(Math.abs));
  return (
    <div className={className ?? 'absolute inset-0 flex items-end gap-0.5'}>
      {columns.map((column, index) => <span key={index} className="min-w-0 flex-1 rounded-t-[3px]" style={{ height: `${totals[index] === 0 ? 0 : Math.max(3, (Math.abs(totals[index]) / high) * 100)}%`, background: column.segments[0]?.color, opacity: 0.8 }} />)}
    </div>
  );
}

/** <summary>The names of the days under a chart of the last week.</summary> */
export function DayLabels({ window, className }: { window: TimeWindow; className?: string }) {
  const days: number[] = [];
  const noon = new Date(window.from);
  noon.setHours(12, 0, 0, 0);
  for (let at = noon.getTime(); at <= window.to; at += 24 * 3_600_000) if (at >= window.from) days.push(at);
  return <div className={className ?? 'relative h-4'}>{days.map(at => <span key={at} className="absolute -translate-x-1/2 font-ui text-ui-2xs text-ink-subtle" style={{ left: `${((at - window.from) / (window.to - window.from)) * 100}%` }}>{dayName(at)}</span>)}</div>;
}

interface HqStripCardProps {
  env: HqEnv;
  strip: HqStrip;
  picked: TimeWindow;
  onPick: (stretch: Stretch) => void;
}

/** <summary>The last week of the amount a page is about. Dragging across it picks the period the page shows.</summary> */
export function HqStripCard({ env, strip, picked, onPick }: HqStripCardProps) {
  const size = strip.columns.length ? strip.columns[0].to - strip.columns[0].from : 0;
  return (
    <HqCard>
      <div className="hq-strip grid items-center gap-x-8 gap-y-4">
        <div className="flex flex-col">
          <span className="font-ui text-ui-sm text-ink-subtle">{strip.label}</span>
          <span className="font-ui text-ui-2xl font-semibold text-ink-strong">{strip.total}</span>
          <span className="font-ui text-ui-xs text-ink-subtle">in {span(env.window.to - env.window.from)}</span>
        </div>
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="flex justify-between gap-4 font-ui text-ui-xs text-ink-subtle"><span>Every {span(size)}</span><span>Drag to pick any stretch</span></div>
          <StretchPicker
            label={`${strip.label} over the last week`} whole={env.week} picked={picked} onPick={onPick} height={56}
            tipAt={at => { const column = strip.columns.find(entry => at < entry.to) ?? strip.columns[strip.columns.length - 1]; return { head: clock(at, env.now), lines: column ? [{ value: plain(column.segments[0].value), label: strip.label.toLowerCase(), color: column.segments[0].color }] : [] }; }}
          >
            <TimeBars columns={strip.columns} />
          </StretchPicker>
          <DayLabels window={env.week} />
        </div>
      </div>
    </HqCard>
  );
}
