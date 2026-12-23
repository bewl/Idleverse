import { chartScale, placeOn } from '@/ui/primitives/charts/scale';
import { useChartTip } from '@/ui/primitives/charts/chartTip';
import { cx } from '@/ui/primitives/status';

/** <summary>One coloured part of a column or bar.</summary> */
export interface ChartPart {
  value: number;
  color: string;
  label: string;
}

/** <summary>One column or bar: its name, its parts, and what a click opens.</summary> */
export interface ChartItem {
  label: string;
  /** <summary>The tooltip's heading, when it says more than the label.</summary> */
  head?: string;
  parts: readonly ChartPart[];
  onOpen?: () => void;
}

interface ColumnChartProps {
  title: string;
  items: readonly ChartItem[];
  format: (value: number) => string;
}

const LABELS = 6;

/** <summary>Columns in order, such as amounts over time. Parts stack up from zero, and losses hang below it.</summary> */
export function ColumnChart({ title, items, format }: ColumnChartProps) {
  const tip = useChartTip();
  const up = items.map(item => item.parts.reduce((sum, part) => sum + Math.max(0, part.value), 0));
  const down = items.map(item => item.parts.reduce((sum, part) => sum + Math.min(0, part.value), 0));
  const scale = chartScale(Math.min(0, ...down), Math.max(0, ...up));
  const zero = placeOn(scale, 0);
  const every = Math.max(1, Math.ceil(items.length / LABELS));
  return (
    <div className="flex flex-col" role="group" aria-label={title}>
      <div className="relative mr-12 h-[190px]" onPointerLeave={tip.hide}>
        {scale.ticks.map(tick => (
          <div key={tick} className="absolute inset-x-0 h-px bg-surface-600" style={{ top: `${placeOn(scale, tick)}%` }}>
            <span className="absolute left-full -top-2 ml-2 whitespace-nowrap font-num text-ui-2xs text-ink-subtle">{format(tick)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {items.map((item, index) => {
            let above = zero;
            let below = zero;
            const top = item.parts.reduce((last, part, at) => (part.value > 0 ? at : last), -1);
            const shown = item.parts.filter(part => part.value !== 0);
            const bars = item.parts.map((part, at) => {
              if (part.value === 0) return null;
              const height = Math.abs(placeOn(scale, part.value) - zero);
              const from = part.value > 0 ? above - height : below;
              if (part.value > 0) above -= height; else below += height;
              return <span key={at} className="absolute inset-x-0 mx-auto max-w-[24px]" style={{ top: `${from}%`, height: `max(${height}%, 1px)`, background: part.color, borderRadius: at === top ? '3px 3px 0 0' : part.value < 0 ? '0 0 3px 3px' : 0, borderTop: at !== top && part.value > 0 ? '1px solid #0d1322' : undefined }} />;
            });
            const Tag = item.onOpen ? 'button' : 'div';
            return (
              <Tag
                key={index} {...(item.onOpen ? { type: 'button' as const, onClick: item.onOpen, 'aria-label': `${item.head ?? item.label}, ${shown.map(part => `${format(part.value)} ${part.label}`).join(', ')}` } : {})}
                className={cx('relative h-full min-w-0 flex-1 hover:bg-white/[0.04]', item.onOpen && 'cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400')}
                onPointerMove={event => tip.show(event, item.head ?? item.label, shown.length ? shown.map(part => ({ value: format(part.value), label: part.label, color: part.color })) : [{ value: format(0), label: item.parts.length === 1 ? item.parts[0].label : '' }])}
              >
                <span className="absolute inset-y-0 left-px right-px">{bars}</span>
              </Tag>
            );
          })}
        </div>
      </div>
      <div className="mr-12 mt-1.5 flex h-4 [container:axis/inline-size]">
        {items.map((item, index) => (
          <span key={index} className="relative min-w-0 flex-1">
            {index % every === Math.floor(every / 2) && <span className={cx('absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-ui text-ui-2xs text-ink-subtle', Math.floor(index / every) % 2 === 1 && 'axis-extra')}>{item.label}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
