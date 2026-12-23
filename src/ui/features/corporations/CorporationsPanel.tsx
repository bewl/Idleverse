import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { useEffect } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { CORP_FACT_LEVEL, corpIntelLevel, corpPage, corpRows, type CorpPage, type CorpRow } from '@/game/selectors/npcCorps';
import { NPC_CONTACT_NEEDED } from '@/game/systems/corporations/npcCorps';
import {
  NPC_CONTACT_PER_DATA_SITE,
  NPC_CONTACT_PER_FLEET_HOUR,
  NPC_CONTACT_PER_POST_HOUR,
  NPC_CONTACT_PER_RUN,
} from '@/game/systems/corporations/npcCorpLife';
import { DetailSection, LevelBoxes, MiniStat, QuietNote } from '@/ui/features/fleets/rosterParts';
import { EarnTabs } from '@/ui/features/corporations/EarnTabs';
import { CORP_FACT_TEXT, contactText, readingText } from '@/ui/features/corporations/corpText';
import { ActionButton, DockedHeader, Meter, Sparkline, cx, formatCountdown } from '@/ui/primitives';
import { compactNumber } from '@/ui/primitives/compare';

function Locked({ level }: { level: number }) {
  return <span className="whitespace-nowrap text-ink-subtle">Intel {level}</span>;
}

function CorpDot({ color }: { color: string }) {
  return <span aria-hidden="true" className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} />;
}

function CorpLine({ row, onOpen }: { row: CorpRow; onOpen: () => void }) {
  const own = row.kind === 'own';
  const carries = row.goodsSeen.length > 0 ? `carries ${row.goodsSeen.join(', ')}` : null;
  const detail = own ? row.factionName : (row.kind === 'known' ? [row.factionName, row.speciality] : [`Contact ${contactText(row.contact)} of ${NPC_CONTACT_NEEDED}`, carries]).filter(Boolean).join(' · ');
  const name = (
    <span className="flex items-start gap-2">
      <CorpDot color={row.color} />
      <span className="min-w-0">
        <span className={cx('block break-words', own ? 'font-semibold text-cyan-200' : row.kind === 'known' ? 'text-ink-strong' : 'text-ink-muted')}>{row.name}</span>
        <span className="block break-words text-ui-2xs text-ink-subtle">{detail}</span>
      </span>
    </span>
  );
  const cell = 'whitespace-nowrap py-2 pl-2 text-right align-top font-num';
  const waiting = row.kind === 'unidentified' ? <span className="text-ink-subtle">—</span> : null;
  return (
    <tr className={cx('border-t border-surface-700/60', own ? 'bg-cyan-500/5' : 'hover:bg-surface-700/40')}>
      <th scope="row" className="py-2 text-left font-normal">
        {own ? name : <button type="button" onClick={onOpen} className="w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400">{name}</button>}
      </th>
      <td className={cx(cell, 'text-ink')}>{row.routesSeen}</td>
      <td className={cx(cell, 'text-ink')}>{waiting ?? (row.convoys ? readingText(row.convoys, value => Math.round(value).toLocaleString()) : <Locked level={CORP_FACT_LEVEL.convoys} />)}</td>
      <td className={cx(cell, 'text-ink-strong')}>{waiting ?? (row.isk ? readingText(row.isk) : <Locked level={CORP_FACT_LEVEL.isk} />)}</td>
    </tr>
  );
}

function CorpTable({ rows, onOpen }: { rows: CorpRow[]; onOpen: (id: string) => void }) {
  return (
    <table className="w-full border-collapse font-ui text-ui-xs">
      <thead>
        <tr className="align-bottom text-ui-xs text-ink-subtle">
          <th scope="col" className="pb-1 text-left font-semibold">Corporation</th>
          <th scope="col" className="pb-1 pl-2 text-right font-semibold">Routes seen</th>
          <th scope="col" className="pb-1 pl-2 text-right font-semibold">Convoys</th>
          <th scope="col" className="pb-1 pl-2 text-right font-semibold">mk/h ▼</th>
        </tr>
      </thead>
      <tbody>{rows.map(row => <CorpLine key={row.id} row={row} onOpen={() => onOpen(row.id)} />)}</tbody>
    </table>
  );
}

function ContactWays() {
  const ways: Array<[string, string]> = [
    ['A trade run on a market it uses, same good', `+${NPC_CONTACT_PER_RUN}`],
    ['A purchase or sale there by hand, every 10 min', '+1'],
    ['A fleet parked where it loads or unloads', `+${NPC_CONTACT_PER_FLEET_HOUR}/h`],
    ['A working post there', `+${NPC_CONTACT_PER_POST_HOUR}/h`],
    ['An archive looted in space it works', `+${NPC_CONTACT_PER_DATA_SITE}`],
    ['Pushing it out of a route', 'identified'],
  ];
  return (
    <DetailSection title="Ways to make contact" trailing={`${NPC_CONTACT_NEEDED} identifies a corporation`}>
      <table className="w-full border-collapse font-ui text-ui-xs">
        <tbody>
          {ways.map(([label, value]) => (
            <tr key={label} className="border-t border-surface-700/60">
              <th scope="row" className="py-1 pr-2 text-left font-normal text-ink-muted">{label}</th>
              <td className="whitespace-nowrap py-1 text-right font-num text-ink">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DetailSection>
  );
}

function SystemLink({ id, name }: { id: string; name: string }) {
  const navigate = useUiStore(s => s.navigate);
  return (
    <button type="button" className="break-words text-left text-ink hover:text-cyan-200 hover:underline" onClick={() => navigate('starmap', { entityType: 'system', entityId: id })}>
      {name}
    </button>
  );
}

function FactsTable({ page }: { page: CorpPage }) {
  return (
    <DetailSection title="How it trades" trailing="next to the average corporation">
      <table className="w-full border-collapse font-ui text-ui-xs">
        <thead>
          <tr className="text-ui-xs text-ink-subtle">
            <th scope="col" className="pb-1 text-left font-semibold"><span className="sr-only">Habit</span></th>
            <th scope="col" className="pb-1 pl-2 text-right font-semibold">This one</th>
            <th scope="col" className="pb-1 pl-2 text-right font-semibold">Average</th>
          </tr>
        </thead>
        <tbody>
          {page.facts.map(fact => {
            const text = CORP_FACT_TEXT[fact.id as keyof typeof CORP_FACT_TEXT];
            return (
              <tr key={fact.id} className="border-t border-surface-700/60">
                <th scope="row" className="py-1 pr-2 text-left font-normal text-ink-muted">{text.label}</th>
                <td className="whitespace-nowrap py-1 pl-2 text-right font-num text-ink-strong">{fact.reading ? readingText(fact.reading, text.format, text.unit) : <Locked level={fact.needsLevel} />}</td>
                <td className="whitespace-nowrap py-1 pl-2 text-right font-num text-ink-subtle">{text.format(fact.typical)}{text.unit}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DetailSection>
  );
}

function CorpDetail({ page, level, nowMs, onBack }: { page: CorpPage; level: number; nowMs: number; onBack: () => void }) {
  const { row } = page;
  const known = row.kind === 'known';
  const elsewhere = page.routes.filter(route => !route.seen).length;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <ActionButton size="sm" tone="ghost" className="self-start" onClick={onBack}>All corporations</ActionButton>
        <div className="flex items-start gap-2">
          <CorpDot color={row.color} />
          <div className="min-w-0">
            <h2 className="break-words font-ui text-ui-lg font-semibold text-ink-strong">{row.name}</h2>
            <p className="font-ui text-ui-xs text-ink-muted">{[row.factionName, row.speciality ? `trades mostly ${row.speciality.toLowerCase()}` : null].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
      </div>
      {!known && (
        <>
          <DetailSection title="Contact" trailing={`${contactText(row.contact)} of ${NPC_CONTACT_NEEDED}`}>
            <Meter value={row.contact / NPC_CONTACT_NEEDED} label="Contact" />
          </DetailSection>
          <ContactWays />
        </>
      )}
      {known && (
        <div className="grid grid-cols-2 gap-2">
          <MiniStat label="mk/h" value={row.isk ? readingText(row.isk) : <Locked level={CORP_FACT_LEVEL.isk} />} />
          <MiniStat label="Convoys" value={row.convoys ? readingText(row.convoys, value => Math.round(value).toLocaleString()) : <Locked level={CORP_FACT_LEVEL.convoys} />} />
          <MiniStat label="Home" value={row.homeName ?? <Locked level={CORP_FACT_LEVEL.home} />} />
          <MiniStat
            label="Next route"
            value={level < CORP_FACT_LEVEL.next ? <Locked level={CORP_FACT_LEVEL.next} /> : page.next
              ? <span className="font-ui text-ui-xs font-normal">{page.next.route.good}, {page.next.route.seen ? `${page.next.route.fromName} to ${page.next.route.toName}` : `uncharted space in ${page.next.region}`}, in <span className="font-num">{formatCountdown((page.next.atMs - nowMs) / 1000)}</span></span>
              : 'None due'}
          />
        </div>
      )}
      {known && page.history.length > 1 && (
        <DetailSection
          title="mk/h over time"
          trailing={page.dayChange === null ? undefined : <span className="font-num text-ink">{page.dayChange >= 0 ? '▲ +' : '▼ −'}{Math.abs(page.dayChange * 100).toFixed(0)}% in 24h</span>}
        >
          <Sparkline values={page.history.map(sample => sample.isk)} width={480} height={48} className="w-full" label={`Marks per hour over the last ${Math.round((page.history[page.history.length - 1].at - page.history[0].at) / 86_400_000)} days`} />
        </DetailSection>
      )}
      {page.shared.length > 0 && (
        <DetailSection title="Markets you share" trailing="units per hour">
          <table className="w-full border-collapse font-ui text-ui-xs">
            <thead>
              <tr className="text-ui-xs text-ink-subtle">
                <th scope="col" className="pb-1 text-left font-semibold">Your route</th>
                <th scope="col" className="pb-1 pl-2 text-right font-semibold">You</th>
                <th scope="col" className="pb-1 pl-2 text-right font-semibold">They</th>
                <th scope="col" className="pb-1 pl-2 text-right font-semibold">They, full size</th>
              </tr>
            </thead>
            <tbody>
              {page.shared.map(route => (
                <tr key={route.routeId} className="border-t border-surface-700/60">
                  <th scope="row" className="py-1 text-left font-normal text-ink">{route.good}<span className="block text-ui-2xs text-ink-subtle">{route.fromName} to {route.toName}</span></th>
                  <td className="py-1 pl-2 text-right align-top font-num text-cyan-200">{compactNumber(route.yoursPerHour)}</td>
                  <td className="py-1 pl-2 text-right align-top font-num text-ink-strong">{compactNumber(route.theirsPerHour)}</td>
                  <td className="py-1 pl-2 text-right align-top font-num text-ink-subtle">{compactNumber(route.theirsFullPerHour)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DetailSection>
      )}
      {known && <FactsTable page={page} />}
      <DetailSection title={`Routes ${page.routes.length}`} trailing="sorted by marks per hour, charted first">
        <table className="w-full border-collapse font-ui text-ui-xs">
          <thead>
            <tr className="text-ui-xs text-ink-subtle">
              <th scope="col" className="pb-1 text-left font-semibold">Good</th>
              <th scope="col" className="pb-1 pl-2 text-left font-semibold">From, to</th>
              <th scope="col" className="pb-1 pl-2 text-right font-semibold">Units/h</th>
              <th scope="col" className="pb-1 pl-2 text-right font-semibold">mk/h</th>
            </tr>
          </thead>
          <tbody>
            {page.routes.map(route => (
              <tr key={route.laneId} className="border-t border-surface-700/60 align-top">
                <th scope="row" className="py-1 text-left font-normal text-ink">{route.good}</th>
                <td className="py-1 pl-2 text-ink-muted"><SystemLink id={route.fromId} name={route.fromName} /> → <SystemLink id={route.toId} name={route.toName} /></td>
                <td className="whitespace-nowrap py-1 pl-2 text-right font-num text-ink">{compactNumber(route.flowPerHour)}</td>
                <td className="whitespace-nowrap py-1 pl-2 text-right font-num text-ink-strong">{compactNumber(route.iskPerHour)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {page.routes.length === 0 && <QuietNote>No routes touch your charted systems now.</QuietNote>}
        <p className="font-ui text-ui-2xs text-ink-subtle">{elsewhere > 0 ? `${elsewhere} of them run in uncharted space.` : known && level < CORP_FACT_LEVEL.hiddenRoutes ? `Routes in uncharted space show at level ${CORP_FACT_LEVEL.hiddenRoutes}.` : ''}</p>
      </DetailSection>
    </div>
  );
}

/** <summary>The Corporations panel: the player's own corporation next to the ones it has identified and the traders it has only seen, and a page for each of them.</summary> */
export function CorporationsPanel() {
  const state = useGameStore(s => s.state);
  const selected = useUiStore(s => s.panelStates.corporations.selectedCorpId ?? null);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);

  useEffect(() => {
    if (!focusTarget) return;
    setPanelState('corporations', { selectedCorpId: focusTarget.entityId.startsWith('corp-') ? focusTarget.entityId : null });
    clearFocus();
  }, [focusTarget, setPanelState, clearFocus]);

  const level = corpIntelLevel(state);
  const page = selected ? corpPage(state, selected) : null;
  const rows = page ? [] : corpRows(state);
  const known = rows.filter(row => row.kind === 'known').length;
  const unidentified = rows.filter(row => row.kind === 'unidentified').length;
  const open = (id: string | null) => setPanelState('corporations', { selectedCorpId: id });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader title="Corporations" summary={page ? page.row.factionName : `${known} identified · ${unidentified} unidentified seen`} />
      <EarnTabs active="corporations" />
      <div className="flex shrink-0 items-center gap-3 bg-slate-400/[0.055] px-5 py-2 font-ui text-ui-xs text-ink-muted">
        <span>Corporation intel</span>
        <LevelBoxes level={level} label="Corporation intel" />
        <span className="ml-auto"><BuyLicenceButton id="corporation-intel" /></span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-3">
        {page ? <CorpDetail page={page} level={level} nowMs={state.lastUpdatedAt} onBack={() => open(null)} /> : (
          <div className="flex flex-col gap-5">
            <CorpTable rows={rows} onOpen={open} />
            {unidentified > 0 && <ContactWays />}
          </div>
        )}
      </div>
    </div>
  );
}
