/** <summary>The key to a chart's colours.</summary> */
export function ChartLegend({ items }: { items: ReadonlyArray<{ label: string; color: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map(item => (
        <li key={item.label} className="flex items-center gap-1.5 font-ui text-ui-xs text-ink-muted">
          <span className="h-2 w-3 rounded-[2px]" style={{ background: item.color }} aria-hidden="true" />{item.label}
        </li>
      ))}
    </ul>
  );
}
