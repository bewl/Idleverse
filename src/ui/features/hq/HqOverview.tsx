import { useMemo, useState, type ReactNode } from 'react';
import type { TimeWindow } from '@/game/history/window';
import { HqCard, HqEmpty } from '@/ui/features/hq/HqCard';
import { HqMapView } from '@/ui/features/hq/HqMapView';
import { DayLabels, TimeBars } from '@/ui/features/hq/HqStripCard';
import { useHqGo } from '@/ui/features/hq/hqGo';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, plain } from '@/ui/features/hq/model/format';
import { overviewOf, type HqOverviewData, type MoneyPart } from '@/ui/features/hq/model/overview';
import { HQ_COLOR, type HqPath } from '@/ui/features/hq/model/types';
import { hqArt } from '@/ui/features/hq/hqArt';
import { ArtPicture, Sparkline, cx } from '@/ui/primitives';
import { ChartLegend, chartScale, FlowChart, placeOn, StepChart, StretchPicker, useChartTip, type FlowItem, type Stretch } from '@/ui/primitives/charts';

const LINK = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400';

function RowArt({ go }: { go: HqPath }) {
  const art = hqArt(go);
  return art && <ArtPicture art={art} width={62} height={46} />;
}

function Figure({ value, note }: { value: string; note: string }) {
  return <span className="flex flex-col items-end"><span className="font-num text-ui-lg font-semibold text-ink-strong">{value}</span><span className="font-ui text-ui-xs text-ink-subtle">{note}</span></span>;
}

function WorthCard({ env, data, picked, onPick }: { env: HqEnv; data: HqOverviewData; picked: TimeWindow; onPick: (stretch: Stretch) => void }) {
  const open = useHqGo();
  const tip = useChartTip();
  const { worth, week } = data;
  const values = week.line.map(point => point.value);
  const scale = chartScale(Math.min(...values), Math.max(...values), 3);
  const share = (at: number) => ((at - week.window.from) / (week.window.to - week.window.from)) * 100;
  const path = week.line.map((point, index) => `${index ? 'L' : 'M'}${(share(point.at) * 10).toFixed(1)} ${placeOn(scale, point.value).toFixed(2)}`).join('');
  const near = (at: number) => week.line.reduce((best, point) => (Math.abs(point.at - at) < Math.abs(best.at - at) ? point : best), week.line[0]);
  return (
    <HqCard className="px-6 py-5">
      <div className="hq-worth grid gap-x-8 gap-y-6">
        <div className="flex flex-col">
          <span className="font-ui text-ui-sm text-ink-subtle">{worth.label}</span>
          <span className="font-ui text-[48px] font-semibold leading-[56px] text-ink-strong">{worth.value}</span>
          <span className={cx('font-ui text-ui-base', worth.good ? 'text-emerald-300' : 'text-red-300')}>{worth.change}</span>
          <dl className="mt-5 flex flex-col gap-2">
            {worth.facts.map(fact => (
              <div key={fact.label} className="flex items-baseline justify-between gap-3">
                <dt className="font-ui text-ui-sm text-ink-subtle">{fact.go ? <button type="button" className={cx('hover:text-cyan-300', LINK)} onClick={() => open(fact.go ?? [])}>{fact.label} ›</button> : fact.label}</dt>
                <dd className="font-num text-ui-sm text-ink-strong">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="mr-12 flex justify-between gap-4 font-ui text-ui-xs text-ink-subtle"><span>Net worth, last 7 days</span><span>Drag across the chart to pick any stretch</span></div>
          <div className="relative mr-12">
            <StretchPicker
              label="Net worth and income over the last week" whole={week.window} picked={picked} onPick={onPick} height={240}
              tipAt={at => {
                const bar = week.bars.find(entry => at < entry.to) ?? week.bars[week.bars.length - 1];
                return { head: clock(at, env.now), lines: [{ value: plain(near(at).value), label: 'net worth', color: HQ_COLOR.active }, ...(bar ? [{ value: plain(bar.segments[0].value), label: 'income in this bar', color: HQ_COLOR.plain }] : [])] };
              }}
            >
              <div className="absolute inset-x-0 top-0 h-[150px]">
                {scale.ticks.map(tick => <div key={tick} className="absolute inset-x-0 h-px bg-surface-600/70" style={{ top: `${placeOn(scale, tick)}%` }}><span className="absolute left-full -top-2 ml-2 whitespace-nowrap font-num text-ui-2xs text-ink-subtle">{plain(tick)}</span></div>)}
                <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                  <path d={week.line.length > 1 ? `${path}L1000 100L0 100Z` : ''} fill={HQ_COLOR.active} fillOpacity={0.1} />
                  <path d={path} fill="none" stroke={HQ_COLOR.active} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </svg>
              </div>
              <span className="absolute left-1.5 top-[160px] font-ui text-ui-xs text-ink-subtle">{week.barLabel}</span>
              <TimeBars columns={week.bars} className="absolute inset-x-0 bottom-0 flex h-[55px] items-end gap-0.5" />
            </StretchPicker>
            {week.events.map(event => (
              <button
                key={event.id} type="button" aria-label={event.title} className={cx('absolute -ml-2.5 -mt-2.5 flex h-5 w-5 items-center justify-center', LINK)}
                style={{ left: `${share(event.at)}%`, top: `${placeOn(scale, near(event.at).value) * 1.5}px` }}
                onPointerMove={at => tip.show(at, clock(event.at, env.now), [{ value: '', label: event.title, color: event.color }, ...(event.detail ? [{ value: '', label: event.detail }] : [])])} onPointerLeave={tip.hide}
                onClick={() => { tip.hide(); open(event.go ?? ['log']); }}
              >
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-surface-800" style={{ background: event.color }} />
              </button>
            ))}
          </div>
          <DayLabels window={week.window} className="relative mr-12 h-4" />
        </div>
      </div>
    </HqCard>
  );
}

function RowButton({ go, className, children }: { go?: HqPath; className: string; children: ReactNode }) {
  const open = useHqGo();
  return go ? <button type="button" className={cx('-mx-2 rounded-lg px-2 text-left hover:bg-surface-700', LINK, className)} onClick={() => open(go)}>{children}</button> : <div className={className}>{children}</div>;
}

/** <summary>The Overview: a snapshot of the whole corporation, with every card leading to its section.</summary> */
export function HqOverview({ env, picked, onPick }: { env: HqEnv; picked: TimeWindow; onPick: (stretch: Stretch) => void }) {
  const open = useHqGo();
  const tip = useChartTip();
  const [lit, setLit] = useState<string | null>(null);
  const data = useMemo(() => overviewOf(env), [env]);
  const flow = useMemo(() => {
    const items = (parts: MoneyPart[]): FlowItem[] => parts.map(part => ({ ...part, onOpen: part.go && (() => open(part.go ?? [])) }));
    return { income: items(data.flow.income), costs: items(data.flow.costs) };
  }, [data, open]);
  return (
    <div className="hq-page flex min-w-0 flex-col gap-4">
      <WorthCard env={env} data={data} picked={picked} onPick={onPick} />

      <div className="hq-main-side grid gap-4">
        <HqCard title="Where your marks come from and go" go={['money']} aside={<span className="font-num text-ui-sm text-ink-muted">{data.flow.text}</span>}>
          {flow.income.length ? <FlowChart title="Marks in and out" left={flow.income} right={flow.costs} format={plain} lit={lit} onLight={setLit} /> : <HqEmpty>Nothing came in or went out in this period.</HqEmpty>}
        </HqCard>
        <HqCard title="What happened" go={['log']}>
          {data.events.length === 0 && <HqEmpty>Nothing worth noting in this period.</HqEmpty>}
          <div className="flex flex-col gap-1">
            {data.events.map(event => (
              <RowButton key={event.id} go={event.go} className="grid grid-cols-[8px_minmax(0,1fr)_auto] items-start gap-x-3 py-2">
                <span className="mt-1.5 h-2 w-2 rounded-full" style={{ background: event.color }} aria-hidden="true" />
                <span className="flex min-w-0 flex-col"><span className="font-ui text-ui-sm text-ink-strong">{event.title}</span><span className="font-ui text-ui-xs text-ink-subtle">{event.detail}</span></span>
                <span className="whitespace-nowrap font-num text-ui-xs text-ink-subtle">{event.when}</span>
              </RowButton>
            ))}
          </div>
          {data.moreEvents > 0 && <button type="button" className={cx('self-start font-ui text-ui-sm text-cyan-200 hover:underline', LINK)} onClick={() => open(['log'])}>{data.moreEvents} more in the log</button>}
        </HqCard>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(380px,100%),1fr))] gap-4">
        <HqCard title="Money" go={['money']} aside={<Figure value={data.steps.value} note="kept after costs" />}>
          {data.steps.parts.length ? <StepChart title="From income to what was kept" steps={data.steps.parts} lit={lit} onLight={setLit} /> : <HqEmpty>Nothing came in or went out in this period.</HqEmpty>}
        </HqCard>

        <HqCard title="Fleets" go={['fleets']} aside={<Figure value={data.fleets.value} note="of fleet time at work" />}>
          {data.fleets.rows.length === 0 && <HqEmpty>Your fleets show here once you have one.</HqEmpty>}
          <div className="flex flex-1 flex-col justify-center gap-1" onPointerLeave={tip.hide}>
            {data.fleets.rows.map(row => (
              <RowButton key={row.id} go={row.go} className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)_72px] items-center gap-3 py-1.5">
                <span className="truncate font-ui text-ui-sm text-ink-strong">{row.name}</span>
                <span className="flex h-3.5 gap-0.5" onPointerMove={event => tip.show(event, row.now, row.parts.map(part => ({ value: part.text, label: part.label, color: part.color })))}>
                  {row.parts.length === 0 && <span className="h-full w-full rounded-[3px] bg-surface-600" />}
                  {row.parts.filter(part => part.share > 0.002).map(part => <span key={part.label} className="h-full rounded-[3px]" style={{ width: `${part.share * 100}%`, background: part.color }} />)}
                </span>
                <span className="text-right font-num text-ui-xs text-ink">{row.earned}</span>
              </RowButton>
            ))}
          </div>
          <div className="flex flex-wrap justify-between gap-2"><ChartLegend items={data.fleets.key} />{data.fleets.more > 0 && <span className="font-ui text-ui-xs text-ink-subtle">{data.fleets.more} more</span>}</div>
        </HqCard>

        <HqCard title="Trade" go={['trade']} aside={<Figure value={data.trade.value} note="by route, last 14 runs" />}>
          {data.trade.rows.length === 0 && <HqEmpty>Your trade routes show here with what each one earns.</HqEmpty>}
          <div className="flex flex-1 flex-col justify-center gap-2">
            {data.trade.rows.map(row => (
              <RowButton key={row.id} go={row.go} className="grid grid-cols-[minmax(0,1fr)_96px_78px] items-center gap-3 py-2">
                <span className="flex min-w-0 flex-col gap-1.5"><span className="truncate font-ui text-ui-sm text-ink-strong">{row.name}</span><span className="h-2 rounded-[3px]" style={{ width: `max(${row.share * 100}%, 2px)`, background: HQ_COLOR.trade }} /></span>
                <span className="text-ink-subtle"><Sparkline values={row.runs} width={96} height={28} status="idle" label="Profit of the last runs" /></span>
                <span className="flex flex-col items-end font-num"><span className="text-ui-sm text-ink-strong">{row.rate}</span>{row.change && <span className={cx('text-ui-2xs', row.good ? 'text-emerald-300' : 'text-red-300')}>{row.change}</span>}</span>
              </RowButton>
            ))}
          </div>
          {data.trade.more > 0 && <span className="font-ui text-ui-xs text-ink-subtle">{data.trade.more} more</span>}
        </HqCard>

        <HqCard title="Industry" go={['industry']} aside={<Figure value={data.industry.value} note="worth of goods made" />}>
          <div className="flex flex-1 flex-col justify-center gap-3">
            {data.industry.rows.map(row => (
              <RowButton key={row.id} go={row.go} className="flex items-center gap-3 py-1">
                <RowArt go={row.go} />
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="flex items-baseline justify-between gap-3"><span className="shrink-0 font-ui text-ui-sm text-ink-strong">{row.name}</span><span className="min-w-0 truncate font-ui text-ui-xs text-ink">{row.working}</span></span>
                <span className="h-2 w-full overflow-hidden rounded-full bg-surface-600"><span className="block h-full rounded-full" style={{ width: `${(row.busy ?? 0) * 100}%`, background: HQ_COLOR.active }} /></span>
                <span className="font-ui text-ui-xs text-ink-subtle">{row.note}</span>
                </span>
              </RowButton>
            ))}
          </div>
          {data.industry.made && <span className="font-ui text-ui-xs text-ink-subtle">Most made: {data.industry.made}</span>}
        </HqCard>

        <HqCard title="Territory" go={['territory']} aside={<Figure value={data.territory.value} note="regions reached" />}>
          <HqMapView map={data.territory.map} small />
        </HqCard>

        <HqCard title="Progress" go={['progress']} aside={<Figure value={data.progress.value} note={data.progress.note} />}>
          <div className="flex flex-1 flex-col justify-center gap-1.5">
            {data.progress.rows.map(row => (
              <RowButton key={row.id} go={row.go} className="flex items-center gap-3 py-1">
                <RowArt go={row.go} />
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="font-ui text-ui-sm text-ink-strong">{row.name} <span className="text-ink-subtle">rank {row.rank}</span></span>
                <span className="flex gap-[3px]">{row.cells.map((share, index) => <span key={index} className="h-2 flex-1 overflow-hidden rounded-[3px] bg-surface-600"><span className="block h-full" style={{ width: `${share * 100}%`, background: HQ_COLOR.active }} /></span>)}</span>
                <span className="font-ui text-ui-xs text-ink-subtle">{row.goal}</span>
                </span>
              </RowButton>
            ))}
          </div>
        </HqCard>
      </div>

      <div className="hq-main-side grid gap-4">
        <HqCard title="Everything on record">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-7 gap-y-6">
            {data.index.map(group => (
              <div key={group.title} className="flex flex-col">
                <h3 className="mb-1 border-b border-surface-600 pb-2 font-ui text-ui-sm text-ink-subtle">{group.title}</h3>
                {group.rows.map(row => <RowButton key={row.label} go={row.go} className="flex min-h-[34px] items-center justify-between gap-3"><span className="font-ui text-ui-sm text-ink-strong">{row.label}</span><span className="font-num text-ui-sm text-ink-muted">{row.value}</span></RowButton>)}
              </div>
            ))}
          </div>
        </HqCard>
        <HqCard title="Coming up" go={['coming']}>
          {data.coming.length === 0 && <HqEmpty>Nothing is on its way.</HqEmpty>}
          <div className="flex flex-col gap-1">
            {data.coming.map(entry => (
              <RowButton key={entry.id} go={entry.go} className="grid grid-cols-[58px_minmax(0,1fr)] gap-x-3 py-2">
                <span className="font-num text-ui-xs leading-[18px] text-ink">{entry.left}</span>
                <span className="flex min-w-0 flex-col"><span className="font-ui text-ui-sm text-ink-strong">{entry.what}</span><span className="font-ui text-ui-xs text-ink-subtle">{entry.happens}</span></span>
              </RowButton>
            ))}
          </div>
        </HqCard>
      </div>
    </div>
  );
}
