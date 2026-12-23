import { compareDelta, formatCompareValue, type CompareTone, type CompareValueRow } from '@/ui/primitives/compare';
import { cx } from '@/ui/primitives/status';

const TONE_CLASS: Record<CompareTone, string> = {
  good: 'text-emerald-300',
  bad: 'text-rose-300',
  neutral: 'text-ink-subtle',
};

/** <summary>A baseline comparison table: one row per property, with the value now, the value for the option and the change, colored by whether it is good for the player.</summary> */
export function CompareTable({ rows, nowLabel = 'Now', nextLabel = 'This', className }: {
  rows: CompareValueRow[];
  nowLabel?: string;
  nextLabel?: string;
  className?: string;
}) {
  return (
    <table className={cx('w-full table-fixed border-collapse font-ui text-ui-xs', className)}>
      <colgroup>
        <col className="w-[30%]" />
        <col className="w-[23%]" />
        <col className="w-[23%]" />
        <col className="w-[24%]" />
      </colgroup>
      <thead>
        <tr className="text-left text-ui-xs text-ink-subtle">
          <th className="pb-1 font-semibold" scope="col"><span className="sr-only">Property</span></th>
          <th className="pb-1 font-semibold" scope="col">{nowLabel}</th>
          <th className="pb-1 font-semibold" scope="col">{nextLabel}</th>
          <th className="pb-1 text-right font-semibold" scope="col">Change</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => {
          const delta = compareDelta(row);
          const text = row.format === 'text';
          const nowText = formatCompareValue(row.format, row.now);
          const nextText = formatCompareValue(row.format, row.next);
          return (
            <tr key={row.label} className="border-t border-surface-700/60 align-top">
              <th scope="row" className="py-1 pr-2 text-left font-normal text-ink-muted">{row.label}</th>
              <td className={cx('py-1 pr-2', text ? 'break-words text-ink' : 'truncate font-num text-ink')}>{nowText}</td>
              <td className={cx('py-1 pr-2', text ? 'break-words text-ink-strong' : 'truncate font-num text-ink-strong')}>{nextText}</td>
              <td className={cx('py-1 text-right font-num', delta ? TONE_CLASS[delta.tone] : 'text-ink-subtle')}>{delta?.text ?? ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
