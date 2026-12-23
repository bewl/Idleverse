import { HqCard, HqTextLink } from '@/ui/features/hq/HqCard';
import { HqChartCard } from '@/ui/features/hq/HqChartCard';
import { HqMapView } from '@/ui/features/hq/HqMapView';
import { HqNowCard } from '@/ui/features/hq/HqNowCard';
import { HqTableView } from '@/ui/features/hq/HqTableView';
import { HqWingBoard } from '@/ui/features/hq/HqWingBoard';
import { followLink, useHqGo } from '@/ui/features/hq/hqGo';
import { isLeft } from '@/ui/features/hq/model/parts';
import type { HqChoices, HqPage, HqTile } from '@/ui/features/hq/model/types';
import { cx } from '@/ui/primitives';

function Tile({ tile }: { tile: HqTile }) {
  const open = useHqGo();
  const { go } = tile;
  const Tag = go ? 'button' : 'div';
  return (
    <Tag {...(go ? { type: 'button' as const, onClick: () => open(go) } : {})} className={cx('flex min-w-0 flex-col items-start gap-0.5 rounded-2xl border border-slate-400/10 bg-[#0a1322] px-[18px] py-4 text-left', go && 'group hover:border-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400')}>
      <span className="font-ui text-ui-sm text-ink-subtle">{tile.label}{go && <span className="group-hover:text-cyan-300">&nbsp;›</span>}</span>
      <span className={cx('max-w-full break-words font-ui font-semibold text-ink-strong', tile.value.length > 18 ? 'text-ui-lg' : tile.value.length > 10 ? 'text-[20px] leading-8' : 'text-[24px] leading-8')}>{tile.value}</span>
      {tile.note && <span className="font-ui text-ui-xs text-ink-subtle" style={tile.noteColor ? { color: tile.noteColor } : undefined}>{tile.note}</span>}
    </Tag>
  );
}

interface HqPageViewProps {
  page: HqPage;
  onChoose: (choice: Partial<HqChoices>) => void;
}

/** <summary>Draws any section page of HQ from its data.</summary> */
export function HqPageView({ page, onChoose }: HqPageViewProps) {
  const open = useHqGo();
  return (
    <div className="hq-page flex min-w-0 flex-col gap-4">
      {(page.sub || page.links?.length) && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 font-ui text-ui-base text-ink-muted">
          <p>{page.sub}</p>
          <span className="flex flex-wrap gap-x-6 gap-y-1">{page.links?.map(link => <button key={link.label} type="button" className="font-ui text-ui-sm text-cyan-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400" onClick={() => followLink(link, open)}>{link.label}</button>)}</span>
        </div>
      )}
      {page.now && <HqNowCard now={page.now} />}
      {page.tiles && page.tiles.length > 0 && <div className="hq-tiles" data-count={Math.min(7, page.tiles.length)}>{page.tiles.map(tile => <Tile key={tile.label} tile={tile} />)}</div>}
      {page.first?.map(table => <HqTableView key={table.id} table={table} />)}
      {page.wings && <HqWingBoard items={page.wings.items} empty={page.wings.empty} />}
      {page.map && <HqCard><HqMapView map={page.map} /></HqCard>}
      {page.charts && page.charts.length > 0 && <div className="hq-pair grid items-start gap-4">{page.charts.map(chart => <HqChartCard key={chart.id} chart={chart} />)}</div>}
      {page.choices?.map(choice => (
        <div key={choice.id} role="group" aria-label={choice.label} className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-ui text-ui-sm text-ink-subtle">{choice.label}</span>
          {choice.options.map(option => (
            <button key={option} type="button" aria-pressed={option === choice.value} onClick={() => onChoose({ [choice.id]: option })} className={cx('h-8 rounded-lg border px-3 font-ui text-ui-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', option === choice.value ? 'border-surface-600 bg-surface-600 text-ink-strong' : 'border-surface-600 text-ink-muted hover:bg-surface-700')}>{option}</button>
          ))}
        </div>
      ))}
      {page.tables?.map(table => <HqTableView key={table.id} table={table} />)}
      {page.report && (
        <article className="flex flex-col gap-4">
          <p className="font-ui text-ui-lg leading-7 text-ink">{page.report.lead}</p>
          {page.report.parts.map(part => (
            <HqCard key={part.title} title={part.title} go={part.go}>
              <p className="max-w-[80ch] font-ui text-ui-base leading-6 text-ink-muted">{part.text}</p>
              {part.table && part.table.rows.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-ui text-ui-sm text-ink">
                    <thead><tr className="border-b border-surface-600">{part.table.columns.map((column, index) => <th key={index} scope="col" className={cx('px-1.5 pb-2 text-ui-xs font-normal text-ink-subtle', isLeft(part.table?.rows[0]?.[index], index) ? 'text-left' : 'text-right')}>{column}</th>)}</tr></thead>
                    <tbody>{part.table.rows.slice(0, part.table.limit ?? 8).map((row, at) => <tr key={at} className="border-b border-surface-600/60 last:border-0">{row.map((cell, index) => <td key={index} className={cx('px-1.5 py-2', isLeft(cell, index) ? 'text-left' : 'text-right font-num')} style={cell.color ? { color: cell.color } : undefined}>{cell.go ? <HqTextLink go={cell.go} className="text-ui-sm">{cell.text}</HqTextLink> : cell.text}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              )}
            </HqCard>
          ))}
        </article>
      )}
    </div>
  );
}
