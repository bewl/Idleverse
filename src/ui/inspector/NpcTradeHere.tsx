import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { NPC_TRADE_SORT_LABEL, systemNpcTrade, type NpcTradeRow } from '@/game/selectors/npcTrade';
import { npcTrendText } from '@/ui/features/market/npcText';
import { SectionLabel, cx, formatCountdown } from '@/ui/primitives';
import { compactNumber } from '@/ui/primitives/compare';

function NpcLine({ row, nowMs }: { row: NpcTradeRow; nowMs: number }) {
  const out = row.direction === 'out';
  const openCorp = useUiStore(s => s.navigate);
  const detail = [
    `${out ? 'to' : 'from'} ${row.otherName}, ${Math.round(row.distanceLy)} LY`,
    `${Math.round(row.marketShare * 100)}% of ${out ? 'output' : 'use'} here`,
    row.kind === 'relief' ? 'relief' : null,
  ].filter(Boolean).join(' · ');
  return (
    <tbody>
      <tr className="border-t border-surface-700/60">
        <th scope="row" className="break-words pr-2 pt-1 text-left font-normal text-ink">{row.name}</th>
        <td className="whitespace-nowrap pr-2 pt-1 text-right font-num text-ink-strong">{compactNumber(row.flowPerHour)}</td>
        <td className="whitespace-nowrap pr-2 pt-1 text-right font-num text-ink-muted">{compactNumber(row.iskPerHour)}</td>
        <td className={cx('whitespace-nowrap pt-1 text-right font-num', !row.next ? 'text-ink-subtle' : out ? 'text-amber-300' : 'text-cyan-300')}>
          {row.next ? `${out ? '▼ −' : '▲ +'}${compactNumber(Math.max(1, Math.round(row.next.units)))}` : '—'}
        </td>
      </tr>
      <tr className="text-ui-2xs text-ink-subtle">
        <td colSpan={3} className="break-words pb-1 pr-2 align-top">
          <button type="button" className="text-ink-muted hover:text-cyan-200 hover:underline" onClick={() => openCorp('corporations', { entityType: 'panel', entityId: row.corp.id })}>
            <span aria-hidden="true" className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ backgroundColor: row.corp.color }} />{row.corp.label}
          </button> · {detail} · <span className={row.trend === 'out' || row.trend === 'held' ? 'text-emerald-300' : undefined}>{npcTrendText(row.trend, row.trendUntilMs, nowMs).replace(/^./, first => first.toLowerCase())}</span>
        </td>
        <td className="whitespace-nowrap pb-1 text-right align-top font-num">{row.next ? `in ${formatCountdown(Math.max(0, (row.next.atMs - nowMs) / 1000))}` : ''}</td>
      </tr>
    </tbody>
  );
}

/** <summary>The system card's "NPC trade here" table: the NPC routes that load or unload in the system, who flies them, what each carries an hour, what it is doing, and when its next convoy changes the stock.</summary> */
export function NpcTradeHere({ systemId }: { systemId: string }) {
  const state = useGameStore(s => s.state);
  if (systemId !== state.galaxy.currentSystemId && !state.galaxy.visitedSystems?.[systemId]) return null;
  const rows = systemNpcTrade(state, systemId);
  return (
    <>
      <SectionLabel trailing={rows.length > 1 ? `sorted by ${NPC_TRADE_SORT_LABEL}` : undefined}>NPC trade here</SectionLabel>
      <div className="px-4">
        {rows.length === 0 ? (
          <p className="font-ui text-ui-xs text-ink-subtle">No NPC routes load or unload here now.</p>
        ) : (
          <table className="w-full border-collapse font-ui text-ui-xs">
            <thead>
              <tr className="text-ui-xs text-ink-subtle">
                <th scope="col" className="pb-1 text-left font-semibold">Good</th>
                <th scope="col" className="whitespace-nowrap pb-1 pr-2 text-right font-semibold">Units/h</th>
                <th scope="col" className="whitespace-nowrap pb-1 pr-2 text-right font-semibold">mk/h</th>
                <th scope="col" className="whitespace-nowrap pb-1 text-right font-semibold">Next convoy</th>
              </tr>
            </thead>
            {rows.map(row => <NpcLine key={row.laneId} row={row} nowMs={state.lastUpdatedAt} />)}
          </table>
        )}
      </div>
    </>
  );
}
