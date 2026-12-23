import type { ChartItem } from '@/ui/primitives/charts/ColumnChart';
import { useChartTip } from '@/ui/primitives/charts/chartTip';
import { cx } from '@/ui/primitives/status';

interface BarListProps {
  title: string;
  items: readonly ChartItem[];
  format: (value: number) => string;
  /** <summary>True when each bar's parts add up to one whole, so no total is written beside it.</summary> */
  whole?: boolean;
}

/** <summary>Named things side by side as horizontal bars, so every name can be read. Values below zero run left of the middle line.</summary> */
export function BarList({ title, items, format, whole = false }: BarListProps) {
  const tip = useChartTip();
  const totals = items.map(item => item.parts.reduce((sum, part) => sum + part.value, 0));
  const high = Math.max(0, ...totals);
  const low = Math.min(0, ...totals);
  const spread = high - low || 1;
  const zero = (-low / spread) * 100;
  return (
    <ul aria-label={title} className="flex flex-col gap-0.5" onPointerLeave={tip.hide}>
      {items.map((item, index) => {
        const total = totals[index];
        const Tag = item.onOpen ? 'button' : 'div';
        return (
          <li key={index}>
            <Tag
              {...(item.onOpen ? { type: 'button' as const, onClick: item.onOpen } : {})}
              className={cx('grid w-full grid-cols-[minmax(84px,42%)_1fr_auto] items-center gap-3 rounded-lg px-2 py-[5px] text-left hover:bg-surface-700', item.onOpen && 'cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400')}
              onPointerMove={event => tip.show(event, item.head ?? item.label, item.parts.map(part => ({ value: format(part.value), label: part.label, color: part.color })))}
            >
              <span className="truncate font-ui text-ui-sm text-ink-muted">{item.label}</span>
              <span className="relative flex h-2.5 min-w-0 gap-0.5">
                {item.parts.length === 1
                  ? <span className="absolute inset-y-0 rounded-[3px]" style={{ left: `${total < 0 ? zero - (-total / spread) * 100 : zero}%`, width: `max(${(Math.abs(total) / spread) * 100}%, 2px)`, background: item.parts[0].color }} />
                  : item.parts.map((part, at) => part.value > 0 && <span key={at} className="h-full rounded-[3px]" style={{ width: `${(part.value / spread) * 100}%`, background: part.color }} />)}
              </span>
              <span className="min-w-[44px] whitespace-nowrap text-right font-num text-ui-xs text-ink">{whole ? format(item.parts[0]?.value ?? 0) : format(total)}</span>
            </Tag>
          </li>
        );
      })}
    </ul>
  );
}
