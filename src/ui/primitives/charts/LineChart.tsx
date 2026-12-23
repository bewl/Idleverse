import { useState, type PointerEvent } from 'react';
import { chartScale, placeOn } from '@/ui/primitives/charts/scale';
import { useChartTip } from '@/ui/primitives/charts/chartTip';

interface LineChartProps {
  title: string;
  series: ReadonlyArray<{ label: string; color: string; points: ReadonlyArray<{ at: number; value: number }> }>;
  /** <summary>True to start the scale near the lowest value instead of at zero.</summary> */
  loose?: boolean;
  format: (value: number) => string;
  labelOf: (at: number) => string;
}

const LABELS = 5;

/** <summary>Values over time as lines. Pointing at the chart reads every line at that moment.</summary> */
export function LineChart({ title, series, loose = false, format, labelOf }: LineChartProps) {
  const tip = useChartTip();
  const [cross, setCross] = useState<number | null>(null);
  const all = series.flatMap(line => line.points);
  const from = Math.min(...all.map(point => point.at));
  const to = Math.max(...all.map(point => point.at));
  const length = to - from || 1;
  const values = all.map(point => point.value);
  const scale = chartScale(loose ? Math.min(...values) : Math.min(0, ...values), Math.max(...values));
  const x = (at: number) => ((at - from) / length) * 1000;
  const path = (points: ReadonlyArray<{ at: number; value: number }>) => points.map((point, index) => `${index ? 'L' : 'M'}${x(point.at).toFixed(1)} ${placeOn(scale, point.value).toFixed(2)}`).join('');
  const read = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = from + Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * length;
    const nearest = series.map(line => ({ line, point: line.points.reduce((best, point) => (Math.abs(point.at - at) < Math.abs(best.at - at) ? point : best), line.points[0]) }));
    setCross(((nearest[0].point.at - from) / length) * 100);
    tip.show(event, labelOf(nearest[0].point.at), nearest.map(({ line, point }) => ({ value: format(point.value), label: line.label.toLowerCase(), color: line.color })));
  };
  return (
    <div className="flex flex-col" role="group" aria-label={title}>
      <div className="relative mr-12 h-[190px]" onPointerMove={read} onPointerLeave={() => { setCross(null); tip.hide(); }}>
        {scale.ticks.map(tick => (
          <div key={tick} className="absolute inset-x-0 h-px bg-surface-600" style={{ top: `${placeOn(scale, tick)}%` }}>
            <span className="absolute left-full -top-2 ml-2 whitespace-nowrap font-num text-ui-2xs text-ink-subtle">{format(tick)}</span>
          </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {series.length === 1 && <path d={`${path(series[0].points)}L1000 100L0 100Z`} fill={series[0].color} fillOpacity={0.1} />}
          {series.map(line => <path key={line.label} d={path(line.points)} fill="none" stroke={line.color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {cross !== null && <span className="pointer-events-none absolute inset-y-0 w-px bg-slate-400/70" style={{ left: `${cross}%` }} />}
      </div>
      <div className="mr-12 mt-1.5 flex h-4 justify-between">
        {Array.from({ length: LABELS }, (_, index) => <span key={index} className="whitespace-nowrap font-ui text-ui-2xs text-ink-subtle">{labelOf(from + (index / (LABELS - 1)) * length)}</span>)}
      </div>
    </div>
  );
}
