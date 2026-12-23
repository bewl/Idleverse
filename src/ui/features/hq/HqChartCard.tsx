import { HqCard, HqEmpty } from '@/ui/features/hq/HqCard';
import { useHqGo } from '@/ui/features/hq/hqGo';
import type { HqChart } from '@/ui/features/hq/model/types';
import { BarList, ChartLegend, ColumnChart, LineChart, type ChartItem } from '@/ui/primitives/charts';

/** <summary>A chart of a page in its card: lines, columns over time, or bars when every one needs its name.</summary> */
export function HqChartCard({ chart }: { chart: HqChart }) {
  const open = useHqGo();
  if (chart.type === 'lines') {
    const series = chart.series.filter(line => line.points.length > 1);
    return (
      <HqCard title={chart.title} aside={chart.series.length > 1 ? <ChartLegend items={chart.series} /> : undefined}>
        {series.length ? <LineChart title={chart.title} series={series} loose={chart.loose} format={chart.format} labelOf={chart.labelOf} /> : <HqEmpty>{chart.empty}</HqEmpty>}
      </HqCard>
    );
  }
  const filled = chart.columns.some(column => column.segments.some(part => part.value !== 0));
  const items = chart.columns.map((column): ChartItem => ({ label: column.label, head: column.head, parts: column.segments, onOpen: column.go && (() => open(column.go ?? [])) }));
  const totals = chart.columns.map(column => column.segments.reduce((sum, part) => sum + part.value, 0));
  const whole = chart.columns.some(column => column.segments.length > 1) && totals.every(total => Math.abs(total - totals[0]) <= Math.abs(totals[0]) * 0.02);
  return (
    <HqCard title={chart.title} aside={chart.legend && chart.legend.length > 1 ? <ChartLegend items={chart.legend} /> : undefined}>
      {!filled ? <HqEmpty>{chart.empty}</HqEmpty> : chart.everyLabel ? <BarList title={chart.title} items={items} format={chart.format} whole={whole} /> : <ColumnChart title={chart.title} items={items} format={chart.format} />}
    </HqCard>
  );
}
