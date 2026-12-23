import { useMemo } from 'react';
import { layoutFlow } from '@/ui/primitives/charts/scale';
import { cx } from '@/ui/primitives/status';

/** <summary>One amount flowing in or out.</summary> */
export interface FlowItem {
  id: string;
  label: string;
  value: number;
  color: string;
  onOpen?: () => void;
}

interface FlowChartProps {
  title: string;
  left: readonly FlowItem[];
  right: readonly FlowItem[];
  format: (value: number) => string;
  /** <summary>The item brought forward; the rest fade.</summary> */
  lit: string | null;
  onLight: (id: string | null) => void;
}

/** <summary>What comes in on the left and where it goes on the right, as bands as wide as their amounts.</summary> */
export function FlowChart({ title, left, right, format, lit, onLight }: FlowChartProps) {
  const layout = useMemo(() => layoutFlow(left, right), [left, right]);
  const sides = [
    { items: left, bands: layout.left, outer: 8, inner: 492, edge: { left: 0 }, text: 'left-0 w-[140px]' },
    { items: right, bands: layout.right, outer: 992, inner: 508, edge: { right: 0 }, text: 'right-0 w-[158px]' },
  ];
  const known = lit !== null && [...left, ...right].some(item => item.id === lit);
  return (
    <div className="relative my-auto h-[330px]" role="group" aria-label={title}>
      <div className="absolute inset-y-0 left-[150px] right-[170px]">
        <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {sides.flatMap(({ items, bands, outer, inner }) => bands.map((band, index) => {
            const middle = (outer + inner) / 2;
            const id = items[index].id;
            return <path key={`${outer}-${id}`} fill={items[index].color} fillOpacity={!known ? 0.34 : lit === id ? 0.62 : 0.1} d={`M${outer} ${band.outer}C${middle} ${band.outer} ${middle} ${band.inner} ${inner} ${band.inner}L${inner} ${band.inner + band.height}C${middle} ${band.inner + band.height} ${middle} ${band.outer + band.height} ${outer} ${band.outer + band.height}Z`} />;
          }))}
        </svg>
        {sides.flatMap(({ items, bands, edge, outer }) => bands.map((band, index) => <span key={`${outer}-${items[index].id}`} className="absolute w-1.5 rounded-[3px]" style={{ ...edge, top: `${band.outer}%`, height: `max(${band.height}%, 2px)`, background: items[index].color }} />))}
        <span className="absolute left-1/2 -ml-[3px] w-1.5 rounded-[3px] bg-slate-300" style={{ top: `${50 - layout.tall / 2}%`, height: `${layout.tall}%` }} />
      </div>
      {sides.flatMap(({ items, bands, text, outer }) => bands.map((band, index) => {
        const item = items[index];
        const Tag = item.onOpen ? 'button' : 'div';
        return (
          <Tag
            key={`${outer}-${item.id}`} {...(item.onOpen ? { type: 'button' as const, onClick: item.onOpen } : {})}
            onPointerEnter={() => onLight(item.id)} onPointerLeave={() => onLight(null)} onFocus={() => onLight(item.id)} onBlur={() => onLight(null)}
            className={cx('group absolute -mt-[19px] flex h-[38px] flex-col justify-center text-left transition-opacity', text, item.onOpen && 'cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400')}
            style={{ top: `${band.middle}%`, opacity: known && lit !== item.id ? 0.45 : 1 }}
          >
            <span className={cx('truncate font-ui text-ui-sm text-ink-muted', item.onOpen && 'group-hover:text-cyan-300')}>{item.label}</span>
            <span className="font-num text-ui-base font-semibold text-ink-strong">{format(item.value)}</span>
          </Tag>
        );
      }))}
    </div>
  );
}
