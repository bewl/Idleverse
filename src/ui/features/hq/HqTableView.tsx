import { useMemo, useState } from 'react';
import { HqCard, HqEmpty, HqTextLink } from '@/ui/features/hq/HqCard';
import { isLeft } from '@/ui/features/hq/model/parts';
import type { HqCell, HqTable } from '@/ui/features/hq/model/types';
import { hqArt } from '@/ui/features/hq/hqArt';
import { ArtPicture, cx } from '@/ui/primitives';

function Cell({ cell, pictured }: { cell: HqCell; pictured: boolean }) {
  const style = cell.color ? { color: cell.color } : undefined;
  if (cell.gauge) {
    return (
      <span className="inline-flex items-center gap-2">
        <span className="h-1.5 w-[26px] shrink-0 overflow-hidden rounded-full bg-surface-600 xl:w-12"><span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, cell.gauge.percent))}%`, background: cell.gauge.color }} /></span>
        <span className="min-w-[34px] whitespace-nowrap text-right font-num" style={style}>{cell.text}</span>
      </span>
    );
  }
  if (cell.go) {
    const art = pictured ? hqArt(cell.go) : null;
    const name = <HqTextLink go={cell.go} className="text-ui-sm font-medium">{cell.text}</HqTextLink>;
    return art ? <span className="inline-flex items-center gap-2.5"><ArtPicture art={art} width={38} height={28} className="-my-1" />{name}</span> : name;
  }
  return <span className={cell.words ? cx('font-ui', cell.text.length <= 9 && 'whitespace-nowrap') : 'whitespace-nowrap font-num'} style={style}>{cell.text}</span>;
}

/** <summary>A table that sorts by any column and shows its first rows until the player asks for the rest.</summary> */
export function HqTableView({ table }: { table: HqTable }) {
  const [sort, setSort] = useState<{ column: number; down: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    if (!sort) return table.rows;
    const way = sort.down ? -1 : 1;
    return [...table.rows].sort((a, b) => {
      const x = a[sort.column].sort;
      const y = b[sort.column].sort;
      return way * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }));
    });
  }, [sort, table.rows]);
  const limit = table.limit ?? 20;
  const shown = all ? rows : rows.slice(0, limit);
  const first = table.rows[0];
  return (
    <HqCard title={table.title} go={table.go} aside={table.value ? <span className="font-num text-ui-sm text-ink">{table.value}</span> : undefined}>
      {table.rows.length === 0 ? <HqEmpty>{table.empty}</HqEmpty> : (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full border-collapse text-ui-sm text-ink">
            <thead>
              <tr className="border-b border-surface-600">
                {table.columns.map((column, index) => {
                  const on = sort?.column === index;
                  return (
                    <th key={index} scope="col" aria-sort={on ? (sort.down ? 'descending' : 'ascending') : 'none'} className={cx('px-1.5 pb-2.5 align-bottom xl:px-2.5', isLeft(first?.[index], index) ? 'text-left' : 'text-right')}>
                      <button
                        type="button"
                        className={cx('relative rounded [text-align:inherit] font-ui text-ui-xs font-normal hover:text-ink-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', on ? 'text-ink-strong' : 'text-ink-subtle')}
                        onClick={() => setSort(on ? { column: index, down: !sort.down } : { column: index, down: typeof first?.[index]?.sort === 'number' })}
                      >
                        {column}{on && <span aria-hidden="true" className="absolute bottom-0 left-full">{sort.down ? '↓' : '↑'}</span>}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, at) => (
                <tr key={at} className="border-b border-surface-600/60 last:border-0 hover:bg-[#111a2e]">
                  {row.map((cell, index) => <td key={index} className={cx('px-1.5 py-[9px] xl:px-2.5 xl:py-[11px]', isLeft(cell, index) ? 'text-left' : 'text-right')}><Cell cell={cell} pictured={index === 0} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > limit && (
        <button type="button" className="self-start font-ui text-ui-sm text-cyan-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400" onClick={() => setAll(!all)}>
          {all ? `Show the first ${limit}` : `Show all ${rows.length.toLocaleString('en-US')}`}
        </button>
      )}
    </HqCard>
  );
}
