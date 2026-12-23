import { SPACE_NAME } from '@/game/words';
import { useCallback, useState } from 'react';
import { useUiStore } from '@/stores/uiStore';
import { DO_HERE_SORT_LABEL, type DecisionRow, type MarketRow, type SystemDecision } from '@/game/selectors/systemDecision';
import { JOB_SORT_LABEL, worstSecurity } from '@/game/selectors/fleetJobs';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { ActionButton, ArtPicture, CompareTable, GoodArt, SectionLabel, compareDelta, cx, formatCompareValue, formatCountdown, type ArtRef } from '@/ui/primitives';
import { useMapOrders } from '@/ui/scene/galaxy/useMapOrders';

const SECURITY_NAME: Record<string, string> = SPACE_NAME;
const TONE_TEXT = { good: 'text-emerald-300', bad: 'text-rose-300', neutral: 'text-ink-subtle' } as const;


const BUTTON_LABEL: Record<DecisionRow['kind'], string> = {
  mine: 'Move miners',
  trade: 'Start run',
  explore: 'Explore',
  patrol: 'Patrol',
  haul: 'Haul',
  move: 'Send',
};

const KIND_ART: Record<DecisionRow['kind'], ArtRef> = {
  mine: { hull: 'mining-frigate' },
  trade: { place: 'routes' },
  explore: { place: 'explore' },
  patrol: { place: 'combat' },
  haul: { hull: 'hauler' },
  move: { hull: 'frigate' },
};

function rowArt({ kind, order }: DecisionRow): ArtRef {
  const ore = order?.type === 'mine' ? ORE_BELTS[order.beltId]?.outputs[0]?.resourceId : undefined;
  return ore ? { good: ore } : KIND_ART[kind];
}

function statsLine(row: DecisionRow): string {
  const worst = worstSecurity(row.legSecurity);
  const trip = row.hops === 0 ? 'here' : `${row.hops} ${row.hops === 1 ? 'jump' : 'jumps'} · ${formatCountdown(row.travelSeconds)}`;
  return [row.fleetName, trip, worst ? SECURITY_NAME[worst] : null].filter(Boolean).join(' · ');
}

function DoHereRow({ row, onRun, outcome }: { row: DecisionRow; onRun: (row: DecisionRow) => void; outcome: { ok: boolean; text: string } | null }) {
  const navigate = useUiStore(s => s.navigate);
  const [open, setOpen] = useState(false);
  const label = JOB_SORT_LABEL[row.kind];
  const key = label ? row.compare.find(candidate => candidate.label === label) ?? null : null;
  const delta = key ? compareDelta(key) : null;
  const percent = delta?.text.match(/\(([^)]+)\)/)?.[1] ?? null;
  return (
    <li className={cx('flex flex-col gap-1 rounded-xl border px-3 py-2.5', row.locked ? 'border-dashed border-slate-400/15' : 'border-transparent bg-slate-400/[0.055]')}>
      <div className="flex items-center gap-3">
      <ArtPicture art={rowArt(row)} width={52} height={40} className={row.locked ? 'opacity-55' : undefined} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className={cx('min-w-0 truncate font-ui text-ui-sm font-semibold', row.locked ? 'text-ink-muted' : 'text-ink-strong')}>{row.title}</span>
        {key && (
          <span className="flex shrink-0 items-baseline gap-1.5 font-num">
            <span className="text-ui-sm text-ink-strong">{formatCompareValue(key.format, key.next)}</span>
            {percent && delta && <span className={cx('text-ui-2xs', TONE_TEXT[delta.tone])}>{percent}</span>}
          </span>
        )}
      </div>
      <p className="font-ui text-ui-xs text-ink-subtle">{row.locked ? row.reason : statsLine(row)}</p>
      </div>
      </div>
      {row.locked ? (
        <div className="mt-1 flex items-center justify-between gap-3">
          <span className="font-ui text-ui-xs text-amber-200">{row.locked}</span>
          {row.unlock && (
            <ActionButton size="sm" onClick={() => navigate(row.unlock ?? 'fleet')}>
              How to get one
            </ActionButton>
          )}
        </div>
      ) : (
        <>
          {row.cost && <span className="font-ui text-ui-xs text-amber-200">{row.cost}</span>}
          {open && row.compare.length > 0 && <CompareTable rows={row.compare} className="mt-1" />}
          <div className="mt-1 flex items-center justify-between gap-3">
            {row.compare.length > 0 ? (
              <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className="font-ui text-ui-xs text-cyan-300 hover:text-cyan-200">
                {open ? 'Hide comparison' : 'Compare with now'}
              </button>
            ) : <span />}
            <ActionButton tone="solid" size="sm" onClick={() => onRun(row)}>
              {BUTTON_LABEL[row.kind]}
            </ActionButton>
          </div>
        </>
      )}
      {outcome && (
        <p role="status" className={cx('font-ui text-ui-xs', outcome.ok ? 'text-emerald-300' : 'text-amber-200')}>{outcome.text}</p>
      )}
    </li>
  );
}

/** <summary>The system card's "Do here" list: the best things your fleets could do in the system, best first, each with one button, and the locked ones with what unlocks them.</summary> */
export function DoHereList({ decision, onRan }: { decision: SystemDecision; onRan?: () => void }) {
  const runOrder = useMapOrders();
  const [outcome, setOutcome] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const run = useCallback((row: DecisionRow) => {
    if (!row.order) return;
    const result = runOrder(row.order, row.fleetName ?? 'The fleet');
    setOutcome({ id: row.id, ...result });
    onRan?.();
  }, [onRan, runOrder]);
  if (decision.doHere.length === 0) {
    return (
      <>
        <SectionLabel>Do here</SectionLabel>
        <p className="px-4 pb-1 font-ui text-ui-sm text-ink-subtle">
          {decision.charted ? 'Nothing for your fleets here right now. Right-click the star for every order.' : 'Chart this system to see what it offers.'}
        </p>
      </>
    );
  }
  return (
    <>
      <SectionLabel trailing={<span className="font-ui">{`by ${DO_HERE_SORT_LABEL}`}</span>}>Do here</SectionLabel>
      <ul className="flex flex-col gap-2 px-3">
        {decision.doHere.map(row => (
          <DoHereRow key={row.id} row={row} onRun={run} outcome={outcome?.id === row.id ? outcome : null} />
        ))}
      </ul>
    </>
  );
}


function priceText(price: number): string {
  if (price >= 1000) return Math.round(price).toLocaleString();
  return price.toFixed(2);
}

function MarketLine({ row, isHq, onBuy }: { row: MarketRow; isHq: boolean; onBuy?: (resourceId: string) => void }) {
  const change = Math.round((row.price / row.hqPrice - 1) * 100);
  return (
    <tr className="border-t border-surface-700/60">
      <th scope="row" className="py-0.5 pr-2 text-left font-normal text-ink">
        <span className="flex items-center gap-2">
          <GoodArt resourceId={row.resourceId} size={26} />
          <span className="min-w-0 break-words">{row.name}</span>
        </span>
      </th>
      <td className="whitespace-nowrap py-1 pr-2 text-right font-num text-ink-strong">{priceText(row.price)}</td>
      {!isHq && <td className="whitespace-nowrap py-1 pr-2 text-right font-num text-ink-subtle">{priceText(row.hqPrice)}</td>}
      {!isHq && (
        <td className={cx('whitespace-nowrap py-1 pr-2 text-right font-num', change < 0 ? 'text-cyan-300' : change > 0 ? 'text-amber-300' : 'text-ink-subtle')}>
          {change === 0 ? '0%' : `${change > 0 ? '▲ +' : '▼ −'}${Math.abs(change)}%`}
        </td>
      )}
      {onBuy ? (
        <td className="py-1 text-right">
          <button type="button" aria-label={`Buy ${row.name} here`} onClick={() => onBuy(row.resourceId)} className="rounded-md border border-cyan-400/60 bg-cyan-500/15 px-2 py-0.5 font-ui text-ui-2xs font-semibold text-cyan-100 hover:border-cyan-300 hover:bg-cyan-500/25">
            Buy
          </button>
        </td>
      ) : (
        <td className="py-1 text-right font-num text-ink-muted">{row.held > 0 ? formatCompareValue('count', row.held) : '—'}</td>
      )}
    </tr>
  );
}

/** <summary>The system card's "Market here" list: the goods worth noticing, priced against HQ and with a Buy button on each where buying is possible.</summary> */
export function MarketHere({ decision, onBuy }: { decision: SystemDecision; onBuy?: (resourceId: string) => void }) {
  if (decision.market.length === 0) return null;
  return (
    <>
      <SectionLabel trailing={<span className="font-ui">by gap to HQ price</span>}>Market here</SectionLabel>
      <div className="px-4">
        <table className="w-full border-collapse font-ui text-ui-xs">
          <thead>
            <tr className="text-ui-xs text-ink-subtle">
              <th scope="col" className="pb-1 text-left font-semibold">Good</th>
              <th scope="col" className="whitespace-nowrap pb-1 pr-2 text-right font-semibold">Here</th>
              {!decision.isHq && <th scope="col" className="pb-1 pr-2 text-right font-semibold">HQ</th>}
              {!decision.isHq && <th scope="col" className="whitespace-nowrap pb-1 pr-2 text-right font-semibold">vs HQ</th>}
              <th scope="col" className="whitespace-nowrap pb-1 text-right font-semibold">{onBuy ? <span className="sr-only">Buy</span> : 'You hold'}</th>
            </tr>
          </thead>
          <tbody>
            {decision.market.map(row => <MarketLine key={row.resourceId} row={row} isHq={decision.isHq} onBuy={onBuy} />)}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** <summary>Two small boxes on the system card: how many belts the system has and the richest free one, and whether anything hostile is about.</summary> */
export function BeltDangerBoxes({ decision }: { decision: SystemDecision }) {
  const { belts, danger } = decision;
  return (
    <div className="grid grid-cols-2 gap-2 px-3 pt-3">
      <div className="rounded-xl border border-surface-600/60 bg-surface-950/40 px-3 py-2">
        <p className="font-ui text-ui-xs font-semibold text-ink-muted">Belts</p>
        <p className="font-ui text-ui-sm text-ink-strong">
          {belts.count === 0 ? 'None' : `${belts.count} belt${belts.count === 1 ? '' : 's'}`}
        </p>
        <p className="font-ui text-ui-xs text-ink-subtle">
          {belts.bestRichness !== null ? `best free ×${belts.bestRichness.toFixed(2)}` : belts.count > 0 ? 'none free' : 'no ore here'}
        </p>
      </div>
      <div className={cx('rounded-xl border px-3 py-2', danger.groups > 0 ? 'border-rose-400/40 bg-rose-500/10' : 'border-surface-600/60 bg-surface-950/40')}>
        <p className="font-ui text-ui-xs font-semibold text-ink-muted">Danger</p>
        <p className={cx('font-ui text-ui-sm', danger.groups > 0 ? 'text-rose-200' : 'text-ink-strong')}>
          {danger.groups > 0 ? `${danger.groups} hostile group${danger.groups === 1 ? '' : 's'}` : 'Quiet'}
        </p>
        <p className="font-ui text-ui-xs text-ink-subtle">{danger.groups > 0 ? `strongest ${danger.strongest}` : 'no threats'}</p>
      </div>
    </div>
  );
}

