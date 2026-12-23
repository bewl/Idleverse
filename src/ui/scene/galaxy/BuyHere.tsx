import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { BUY_AMOUNTS, BUY_HERE_SORT_LABEL, groupBuyRows, maxAffordableUnits, overviewRows, selectBuyHere, type BuyHereRow } from '@/game/selectors/buyHere';
import { selectHaulChoices } from '@/game/selectors/freight';
import { systemNpcTrade } from '@/game/selectors/npcTrade';
import type { MarketGroup } from '@/game/selectors/market';
import { hangarSystemId } from '@/game/systems/market/stationGoods';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { DetailSection, PillChoice, QuietNote } from '@/ui/features/fleets/rosterParts';
import { ActionButton, NumberField, cx, formatCountdown, GoodArt } from '@/ui/primitives';
import { compactNumber } from '@/ui/primitives/compare';
import { HaulCompare, Stat } from '@/ui/scene/galaxy/haulParts';
import { TradePane } from '@/ui/scene/galaxy/TradePane';
import { isk, percent } from '@/ui/scene/galaxy/iskText';

const OVERVIEW_ROWS = 3;

type BuyFilter = MarketGroup | 'all';

function BuyDetail({ systemId, row }: { systemId: string; row: BuyHereRow }) {
  const state = useGameStore(s => s.state);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const choices = useMemo(
    () => selectHaulChoices(state, systemId, hangarSystemId(state), { [row.resourceId]: { units: row.units, cost: row.totalCost } }),
    [row.resourceId, row.totalCost, row.units, state, systemId],
  );
  const convoys = systemNpcTrade(state, systemId).filter(convoy => convoy.good === row.resourceId);
  return (
    <div ref={boxRef} className="flex flex-col rounded-xl border border-cyan-400/30 bg-surface-900/60 px-3 py-2">
      <span className="pb-1 font-ui text-ui-sm font-semibold text-ink-strong">{row.units.toLocaleString()} {row.name}</span>
      <Stat label="Price here" value={isk(row.totalCost)} sub={`${isk(row.unitPrice)} each`} />
      <Stat label="Sells at HQ for" value={isk(row.hqSale)} sub={`${isk(row.hqUnitPrice)} each`} />
      <Stat label="Stock here" value={row.stock.toLocaleString()} />
      {convoys.map(convoy => convoy.next && (
        <Stat
          key={convoy.laneId}
          label={`Next NPC convoy ${convoy.direction === 'out' ? 'to' : 'from'} ${convoy.otherName}`}
          value={`${convoy.direction === 'out' ? '−' : '+'}${Math.round(convoy.next.units).toLocaleString()}`}
          sub={`in ${formatCountdown(Math.max(0, (convoy.next.atMs - state.lastUpdatedAt) / 1000))}`}
        />
      ))}
      <p className="pb-1 pt-2.5 font-ui text-ui-xs text-ink-subtle">Then, to bring it to HQ</p>
      <HaulCompare choices={choices} fleet={choices.fleets.find(fleet => fleet.plan) ?? null} goodsCost={row.totalCost} saleValue={row.hqSale} />
    </div>
  );
}

function GoodRow({ row, selected, open, onPick }: { row: BuyHereRow; selected: boolean; open: boolean; onPick: () => void }) {
  return (
    <tr
      onClick={onPick}
      data-selected={selected || undefined}
      className={cx('cursor-pointer border-t border-surface-700/60', selected ? 'bg-cyan-400/[0.08]' : 'hover:bg-surface-800/60')}
    >
      <th scope="row" className="break-words py-1 pr-2 text-left font-normal text-ink">
        <button type="button" aria-expanded={open} className="flex w-full items-center gap-1.5 text-left">
          <span aria-hidden className={cx('shrink-0 text-ui-2xs text-ink-subtle transition-transform', open && 'rotate-90')}>▸</span>
          <GoodArt resourceId={row.resourceId} size={28} />
          <span className="min-w-0">{row.name}</span>
        </button>
      </th>
      <td className="whitespace-nowrap py-1 pr-2 text-right font-num text-ink-strong">{isk(row.unitPrice)}</td>
      <td className="whitespace-nowrap py-1 pr-2 text-right font-num text-ink-subtle">{isk(row.hqUnitPrice)}</td>
      <td className={cx('whitespace-nowrap py-1 pr-2 text-right font-num', row.gap >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{percent(row.gapShare)}</td>
      <td className={cx('whitespace-nowrap py-1 text-right font-num', row.npcMove > 0 ? 'text-cyan-300' : row.npcMove < 0 ? 'text-amber-300' : 'text-ink-muted')}>
        {row.npcMove !== 0 && <span aria-label={row.npcMove > 0 ? 'An NPC convoy just unloaded' : 'An NPC convoy just loaded'}>{row.npcMove > 0 ? '▲ ' : '▼ '}</span>}
        {compactNumber(row.stock)}
      </td>
    </tr>
  );
}

function PresetButton({ label, active, disabled, onClick }: { label: string; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cx('rounded-md border px-2 py-1 font-num text-ui-2xs disabled:opacity-45', active ? 'border-cyan-400/60 text-cyan-200' : 'border-surface-600 text-ink-subtle hover:text-ink')}
    >
      {label}
    </button>
  );
}

/**
 * <summary>The Trade tab's Buy view: the goods on the system's market by kind, next to what they sell for at HQ, with the amount and the Buy button always on screen. Bought goods wait at the station.</summary>
 * <param name="systemId">The system to buy from.</param>
 * <param name="initialGood">The good to select first, such as the map lens's good.</param>
 * <param name="onShowGoods">Called when the player wants to see the goods just bought.</param>
 */
export function BuyHere({ systemId, initialGood, onShowGoods }: { systemId: string; initialGood?: string; onShowGoods: () => void }) {
  const state = useGameStore(s => s.state);
  const buy = useGameStore(s => s.buyResourceFromSystem);
  const [amounts, setAmounts] = useState<Partial<Record<MarketGroup, number>>>({});
  const [picked, setPicked] = useState<string | null>(initialGood || null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<BuyFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const listRef = useRef<HTMLTableElement>(null);
  const view = useMemo(() => selectBuyHere(state, systemId, amounts), [amounts, state, systemId]);
  const groups = useMemo(() => groupBuyRows(view.rows), [view.rows]);
  const activeFilter = groups.some(group => group.id === filter) ? filter : 'all';
  const shownGroups = activeFilter === 'all' ? groups : groups.filter(group => group.id === activeFilter);
  const inScope = shownGroups.flatMap(group => group.rows);
  const selected = inScope.find(row => row.resourceId === picked) ?? shownGroups[0]?.rows[0] ?? null;
  const selectedId = selected?.resourceId ?? null;

  useEffect(() => {
    if (selectedId) setPicked(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (initialGood) listRef.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' });
  }, [initialGood]);

  if (view.blocked) {
    return (
      <TradePane>
        <QuietNote>{view.blocked}</QuietNote>
      </TradePane>
    );
  }

  const kind = selected?.group ?? 'ores';
  const amount = amounts[kind] ?? BUY_AMOUNTS[kind][0];
  const setAmount = (units: number) => setAmounts(current => ({ ...current, [kind]: units }));
  const higher = shownGroups.reduce((sum, group) => sum + group.higherAtHq, 0);
  const filters: Array<{ value: BuyFilter; label: string }> = [{ value: 'all', label: 'All' }, ...groups.map(group => ({ value: group.id, label: group.label }))];
  const pick = (row: BuyHereRow) => {
    setPicked(row.resourceId);
    setOpenId(row === selected && openId === row.resourceId ? null : row.resourceId);
  };
  const runBuy = (row: BuyHereRow) => {
    const ok = buy(row.resourceId, systemId, row.units);
    setMessage(ok ? { ok, text: `Bought ${row.units.toLocaleString()} ${row.name}. It waits here.` } : { ok, text: 'The purchase did not go through.' });
  };

  const affordable = selected ? maxAffordableUnits(state, selected.resourceId, systemId) : 0;

  const bar = selected && (
    <>
      {message && (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className={cx('font-ui text-ui-xs', message.ok ? 'text-emerald-300' : 'text-amber-200')}>{message.text}</p>
          {message.ok && <ActionButton size="sm" tone="primary" onClick={onShowGoods}>Move it</ActionButton>}
        </div>
      )}
      <div className="flex items-baseline justify-between gap-2 font-ui text-ui-xs">
        <span className="truncate text-ui-sm font-semibold text-ink-strong">{selected.name}</span>
        <span className="shrink-0 text-ink-subtle">Marks on hand <span className={cx('font-num', selected.affordable ? 'text-ink-strong' : 'text-rose-300')}>{formatCredits(view.credits)}</span></span>
      </div>
      <div className="flex items-center gap-1.5">
        <NumberField label="Units to buy" value={amount} min={1} onCommit={setAmount} className="w-20" />
        {BUY_AMOUNTS[kind].map(preset => <PresetButton key={preset} label={compactNumber(preset).replace('.0K', 'K')} active={amount === preset} onClick={() => setAmount(preset)} />)}
        <PresetButton label="Max" active={affordable > 0 && amount === affordable} disabled={affordable <= 0} onClick={() => setAmount(affordable)} />
      </div>
      <ActionButton tone="solid" className="w-full" disabled={!selected.affordable} onClick={() => runBuy(selected)}>
        {selected.affordable
          ? `Buy ${selected.units.toLocaleString()} · ${isk(selected.totalCost)} mk`
          : `Costs ${isk(selected.totalCost)} · short ${isk(selected.totalCost - view.credits)} mk`}
      </ActionButton>
    </>
  );

  return (
    <TradePane
      top={groups.length > 1 && <PillChoice label="Kind of goods" options={filters} value={activeFilter} onChange={setFilter} compact />}
      bar={bar}
    >
      <DetailSection title="For sale here" trailing={`sorted by ${BUY_HERE_SORT_LABEL}`}>
        <p className="font-ui text-ui-2xs text-ink-subtle">
          Sells higher at HQ: <span className={cx('font-num', higher > 0 ? 'text-emerald-300' : 'text-ink-muted')}>{higher}</span> of {inScope.length} goods
        </p>
        {inScope.length === 0 ? (
          <QuietNote>Nothing for sale here right now.</QuietNote>
        ) : (
          <table ref={listRef} className="w-full border-collapse font-ui text-ui-xs">
            <thead>
              <tr className="text-ui-xs text-ink-subtle">
                <th scope="col" className="pb-1 text-left font-semibold">Good</th>
                <th scope="col" className="pb-1 pr-2 text-right font-semibold">Here</th>
                <th scope="col" className="whitespace-nowrap pb-1 pr-2 text-right font-semibold">HQ pays</th>
                <th scope="col" className="pb-1 pr-2 text-right font-semibold">Gap</th>
                <th scope="col" className="pb-1 text-right font-semibold">Stock</th>
              </tr>
            </thead>
            {shownGroups.map(group => {
              const rows = activeFilter === 'all' ? overviewRows(group, OVERVIEW_ROWS, selectedId) : group.rows;
              return (
                <tbody key={group.id}>
                  {activeFilter === 'all' && (
                    <tr>
                      <th scope="rowgroup" colSpan={5} className="pb-1 pt-3 text-left font-normal">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold text-ink-strong">{group.label} <span className="font-num font-normal text-ink-subtle">{group.rows.length}</span></span>
                          {rows.length < group.rows.length && (
                            <button type="button" onClick={() => setFilter(group.id)} className="text-cyan-300 hover:text-cyan-200">
                              Show all {group.rows.length}
                            </button>
                          )}
                        </span>
                      </th>
                    </tr>
                  )}
                  {rows.map(row => {
                    const open = row === selected && openId === row.resourceId;
                    return (
                      <Fragment key={row.resourceId}>
                        <GoodRow row={row} selected={row === selected} open={open} onPick={() => pick(row)} />
                        {open && (
                          <tr>
                            <td colSpan={5} className="pb-2 pt-1"><BuyDetail systemId={systemId} row={row} /></td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        )}
      </DetailSection>
    </TradePane>
  );
}
