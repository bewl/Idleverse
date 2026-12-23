import { holds } from '@/game/licences/licences.logic';
import { LicenceGate } from '@/ui/features/licences/LicenceGate';
import { routeSlotsLeft } from '@/game/paths/supplyLines';
import { routeSlots } from '@/game/tree/traderRules';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import {
  exportOpportunities,
  importOpportunities,
  opportunityKey,
  settledRunProfit,
  tradeOpportunities,
  tradeRouteIskPerHour,
  tradeRouteStatus,
  type LaneMarket,
  type TradeOpportunity,
} from '@/game/selectors/trade';
import type { PlayerFleet, TradeRouteMode } from '@/types/game.types';
import { marketSize, marketTier, type MarketTier } from '@/game/systems/market/marketStock';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { DetailSection, QuietNote, SelectField } from '@/ui/features/fleets/rosterParts';
import { ActionButton, NumberField, Segmented, StatusDot, Switch, cx, formatCountdown, GoodArt } from '@/ui/primitives';
import { systemById } from '@/game/galaxy/jumpGraph';
import { RouteHealthLine } from '@/ui/features/market/RouteHealthChip';
import { BuyHere } from '@/ui/scene/galaxy/BuyHere';
import { GoodsHere } from '@/ui/scene/galaxy/GoodsHere';
import { TradePane } from '@/ui/scene/galaxy/TradePane';
import type { TradeView } from '@/ui/scene/galaxy/tradeView';
import { buyBlocker } from '@/game/selectors/buyHere';
import { npcFlowOnRun } from '@/game/selectors/npcTrade';
import { NpcRouteCompare } from '@/ui/scene/galaxy/NpcRouteCompare';
import { industryOutputShare } from '@/game/systems/market/market.logic';
import { goodsAt, lotUnits } from '@/game/systems/market/stationGoods';
import { compactNumber } from '@/ui/primitives/compare';
import { ROUTE_STATUS } from '@/ui/utils/routeStatus';

type HqChoice = 'sell' | 'keep';

const TIER_WORD: Record<MarketTier, string> = { outpost: 'an outpost', town: 'a town', hub: 'a hub' };

const HQ_CHOICES: ReadonlyArray<{ value: HqChoice; label: string }> = [
  { value: 'sell', label: 'Sell at HQ' },
  { value: 'keep', label: 'Keep for industry' },
];

function perHour(amount: number): string {
  return `${formatCredits(Math.round(amount))}/h`;
}

function units(amount: number): string {
  return formatResourceAmount(Math.round(amount), 0);
}

function Num({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'good' }) {
  return <span className={cx('font-num', tone === 'good' ? 'text-emerald-300' : 'text-ink-muted')}>{children}</span>;
}

function IndustryNote({ resourceId, systemId, systemName }: { resourceId: string; systemId: string; systemName: string }) {
  const share = useGameStore(s => industryOutputShare(s.state, resourceId, systemId));
  if (Math.abs(share - 1) < 0.03) return null;
  const percent = Math.round(Math.abs(share - 1) * 100);
  return share > 1
    ? <> Deliveries of its inputs have {systemName}’s output up <Num>{percent}%</Num>.</>
    : <> {systemName}’s industry is short of inputs, so its output is down <Num>{percent}%</Num>.</>;
}

function LaneMarketNote({ opportunity, market, amount, fromName, toName, held, seed }: {
  opportunity: TradeOpportunity;
  market: LaneMarket;
  amount: number;
  fromName: string;
  toName: string;
  held: number;
  seed: number;
}) {
  const fromTier = TIER_WORD[marketTier(marketSize(seed, opportunity.fromSystemId))];
  const toTier = TIER_WORD[marketTier(marketSize(seed, opportunity.toSystemId))];
  const flow = (amount * 3600) / Math.max(1, opportunity.roundTripSeconds);
  if (opportunity.mode === 'export') {
    const hours = held / Math.max(1e-9, flow);
    return (
      <p className="font-ui text-ui-xs leading-relaxed text-ink-subtle">
        {toName}, {toTier} market, uses about <Num>{units(market.usesPerHour)}/h</Num>. This route would carry <Num>{units(flow)}/h</Num> of the{' '}
        <Num>{units(held)}</Num> you hold, enough for about <Num>{formatCountdown(hours * 3600)}</Num>.
        <IndustryNote resourceId={opportunity.resourceId} systemId={opportunity.toSystemId} systemName={toName} />
      </p>
    );
  }
  const share = Math.round(((flow + market.takenPerHour) / Math.max(1e-9, market.producesPerHour)) * 100);
  return (
    <p className="font-ui text-ui-xs leading-relaxed text-ink-subtle">
      {fromName}, {fromTier} market, makes about <Num>{units(market.producesPerHour)}/h</Num>
      {market.fixedSellPrice === undefined ? <> and {toName}, {toTier}, uses about <Num>{units(market.usesPerHour)}/h</Num></> : null}. This route would carry{' '}
      <Num>{units(flow)}/h</Num>
      {market.takenPerHour >= 0.5 ? <> on top of the <Num>{units(market.takenPerHour)}/h</Num> your other routes take</> : null}, about{' '}
      <Num>{share}%</Num> of what {fromName} makes.
      <IndustryNote resourceId={opportunity.resourceId} systemId={opportunity.fromSystemId} systemName={fromName} />
    </p>
  );
}

function RunForecast({ opportunity, market, amount, keep }: { opportunity: TradeOpportunity; market: LaneMarket; amount: number; keep: boolean }) {
  const steady = settledRunProfit({ market, roundTripSeconds: opportunity.roundTripSeconds }, amount);
  const holdShare = Math.round((amount / Math.max(1, opportunity.cargoUnits)) * 100);
  const lead = opportunity.mode === 'export'
    ? <>The first run earns about <Num>{formatCredits(Math.round(opportunity.marginPerUnit * amount))}</Num> more than selling at HQ.</>
    : keep
      ? <>The first load costs about <Num>{formatCredits(Math.round(opportunity.marginPerUnit * amount))}</Num> less than buying it at HQ.</>
      : <>The first run earns about <Num>{formatCredits(Math.round(opportunity.marginPerUnit * amount))}</Num>.</>;
  const gain = Math.round((market.gain ?? 0) * 1000) / 10;
  return (
    <p className="font-ui text-ui-xs leading-relaxed text-ink-subtle">
      Fills <Num>{holdShare}%</Num> of the hold. {lead}
      {gain !== 0 ? <> Your bonuses {gain > 0 ? 'add' : 'take'} <Num>{Math.abs(gain)}%</Num> of the profit, already counted.</> : null}
      {steady > 0 ? (
        <> Once the markets settle, each run {keep ? 'saves' : 'earns'} about <Num tone="good">{formatCredits(Math.round(steady))}</Num>, or <Num tone="good">{perHour((steady * 3600) / opportunity.roundTripSeconds)}</Num>.</>
      ) : (
        <span className="text-amber-200"> At this amount the route drains one market or floods the other until it loses money. Carry less.</span>
      )}
    </p>
  );
}

function RunRow({ opportunity, selected, onSelect, blocker, freeFleets, fleetId, onFleetChange, held, systemName, onStart, fixedChoice, seed }: {
  opportunity: TradeOpportunity;
  selected: boolean;
  onSelect: (opportunity: TradeOpportunity | null) => void;
  blocker: string | null;
  freeFleets: PlayerFleet[];
  fleetId: string;
  onFleetChange: (fleetId: string) => void;
  held: number;
  systemName: (id: string) => string;
  onStart: (opportunity: TradeOpportunity, amount: number, mode: TradeRouteMode) => void;
  fixedChoice?: HqChoice;
  seed: number;
}) {
  const [chosen, setHqChoice] = useState<HqChoice>('sell');
  const hqChoice = fixedChoice ?? chosen;
  const [amountChoice, setAmountChoice] = useState<{ choice: HqChoice; amount: number } | null>(null);
  const importRun = hqChoice === 'keep' ? opportunity.importRun : undefined;
  const keep = importRun !== undefined;
  const market = importRun ? importRun.market : opportunity.market;
  const suggested = importRun ? importRun.amount : opportunity.amount;
  const amount = amountChoice?.choice === hqChoice ? amountChoice.amount : suggested;
  const rate = importRun ? importRun.iskPerHour : opportunity.iskPerHour;
  const limit = opportunity.mode === 'export' ? Math.min(opportunity.cargoUnits, held) : opportunity.cargoUnits;
  const mode: TradeRouteMode = opportunity.mode === 'export' ? 'export' : keep ? 'import' : 'trade';

  const npcFlow = useGameStore(s => Math.round(npcFlowOnRun(s.state, opportunity)));
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    <li ref={rowRef} className={cx('rounded-xl border', selected ? 'border-cyan-400/40 bg-cyan-400/[0.05]' : 'border-surface-600/60 bg-surface-900/50')}>
      <button
        type="button"
        aria-expanded={selected}
        onClick={() => onSelect(selected ? null : opportunity)}
        className="flex w-full flex-col gap-1 px-3.5 py-3 text-left font-ui"
      >
        <span className="flex items-center gap-2">
          <GoodArt resourceId={opportunity.resourceId} size={32} />
          <span className="min-w-0 flex-1 truncate text-ui-sm font-semibold text-ink-strong">{resourceName(opportunity.resourceId)}</span>
          <span className="whitespace-nowrap font-num text-ui-sm text-emerald-300">{perHour(rate)}</span>
        </span>
        <span className="text-ui-xs text-ink-muted">
          {fixedChoice === 'keep' ? 'Bring home to' : 'Sell in'} {systemName(opportunity.toSystemId)} · {opportunity.hops} {opportunity.hops === 1 ? 'jump' : 'jumps'} · {formatCountdown(opportunity.roundTripSeconds)} round trip
        </span>
        <span className="text-ui-xs text-ink-subtle">
          {opportunity.mode === 'export' ? 'Worth ' : 'Buy '}<span className="font-num">{formatCredits(opportunity.buyPrice)}</span>{opportunity.mode === 'export' ? ' at HQ' : ''}, {fixedChoice === 'keep' ? 'costs ' : 'sell '}<span className="font-num">{formatCredits(opportunity.sellPrice)}</span>{fixedChoice === 'keep' ? ' at HQ' : ''} · <span className="font-num">{units(suggested)}</span> a run{npcFlow >= 0.5 && <> · NPCs carry <span className="font-num">{compactNumber(npcFlow)}/h</span></>}
        </span>
      </button>
      {selected && (
        <div className="flex flex-col gap-2.5 border-t border-surface-600/50 px-3.5 py-3">
          {blocker ? (
            <p className="font-ui text-ui-xs text-amber-200">{blocker}</p>
          ) : (
            <>
              {opportunity.importRun && !fixedChoice && (
                <Segmented label="What to do with the cargo at HQ" options={HQ_CHOICES} value={hqChoice} onChange={setHqChoice} />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <SelectField
                  label="Fleet for this route"
                  value={fleetId}
                  options={freeFleets.map(fleet => ({ value: fleet.id, label: fleet.name }))}
                  onChange={onFleetChange}
                  className="min-w-0 flex-1"
                />
                <label className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
                  Units a run
                  <NumberField label="Units a run" value={amount} min={1} onCommit={value => setAmountChoice({ choice: hqChoice, amount: Math.min(value, limit) })} />
                </label>
              </div>
              <LaneMarketNote
                opportunity={opportunity}
                market={market}
                amount={amount}
                fromName={systemName(opportunity.fromSystemId)}
                toName={systemName(opportunity.toSystemId)}
                held={held}
                seed={seed}
              />
              <NpcRouteCompare opportunity={opportunity} market={market} amount={amount} keep={keep} />
              <RunForecast opportunity={opportunity} market={market} amount={amount} keep={keep} />
              <div className="sticky -bottom-3 -mx-3.5 -mb-3 rounded-b-xl border-t border-surface-600/60 bg-surface-900 px-3.5 py-2.5">
                <ActionButton tone="solid" className="w-full" onClick={() => onStart(opportunity, amount, mode)}>
                  Start route
                </ActionButton>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * <summary>The Trade tab of the galaxy inspector, split into views that each keep their main button on screen: goods to buy, the corporation's goods there and ways to move them, and trade routes. HQ has no Buy view.</summary>
 * <param name="systemId">The system to buy in.</param>
 * <param name="selectedKey">The run currently previewed on the map, as opportunityKey gives it.</param>
 * <param name="onSelect">Called with a run to preview it on the map, or null to clear the preview.</param>
 * <param name="initialGood">The good the Buy view starts on.</param>
 * <param name="initialView">The view to start on; left out, it is Buy where buying is possible.</param>
 */
export function TradeFromHere({ systemId, selectedKey, onSelect, initialGood, initialView }: {
  systemId: string;
  selectedKey: string | null;
  onSelect: (opportunity: TradeOpportunity | null) => void;
  initialGood?: string;
  initialView?: TradeView;
}) {
  const state = useGameStore(s => s.state);
  const createTradeRoute = useGameStore(s => s.createTradeRoute);
  const toggleTradeRoute = useGameStore(s => s.toggleTradeRoute);
  const systems = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const systemName = (id: string) => systemById(systems, id)?.name ?? id;

  const routes = state.systems.fleet.tradeRoutes ?? [];
  const busyFleets = new Set(routes.map(route => route.fleetId));
  const freeFleets = Object.values(state.systems.fleet.fleets).filter(fleet => !busyFleets.has(fleet.id));
  const [fleetChoice, setFleetChoice] = useState('');
  const fleetId = freeFleets.some(fleet => fleet.id === fleetChoice) ? fleetChoice : freeFleets[0]?.id ?? '';
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  const licensed = holds(state, 'trade-routes');
  const maxRoutes = routeSlots(state);
  const slotsLeft = routeSlotsLeft(state);
  const blocker = !licensed
    ? 'Routes need the Trade routes licence.'
    : slotsLeft < 1
      ? 'Every route slot is in use.'
      : freeFleets.length === 0
        ? 'Every fleet already runs a route.'
        : null;

  const isHq = systemId === state.systems.factions.homeStationSystemId;
  const waiting = Math.floor(lotUnits(goodsAt(state, systemId)));
  const [view, setView] = useState<TradeView>(() => initialView ?? (buyBlocker(state, systemId) === null ? 'buy' : waiting > 0 ? 'goods' : 'routes'));
  const shownView = isHq && view === 'buy' ? 'routes' : view;
  const views: Array<{ value: TradeView; label: string }> = [
    ...(isHq ? [] : [{ value: 'buy' as const, label: 'Buy' }]),
    { value: 'goods', label: waiting > 0 ? `Your goods · ${compactNumber(waiting)}` : 'Your goods' },
    { value: 'routes', label: 'Routes' },
  ];
  const opportunities = tradeOpportunities(state, systemId, fleetId || null, systems);
  const exports = isHq ? exportOpportunities(state, fleetId || null, systems) : [];
  const imports = isHq ? [] : importOpportunities(state, systemId, fleetId || null, systems);
  const visitedCount = Object.keys(state.galaxy.visitedSystems ?? {}).length;

  const start = (opportunity: TradeOpportunity, amount: number, mode: TradeRouteMode) => {
    const fleetName = state.systems.fleet.fleets[fleetId]?.name ?? 'The fleet';
    const good = resourceName(opportunity.resourceId);
    const from = systemName(opportunity.fromSystemId);
    const to = systemName(opportunity.toSystemId);
    const ok = createTradeRoute({
      name: mode === 'import' ? `${good} home from ${from}` : `${good} to ${to}`,
      fleetId,
      fromSystemId: opportunity.fromSystemId,
      toSystemId: opportunity.toSystemId,
      resourceId: opportunity.resourceId,
      amountPerRun: amount,
      mode,
    });
    const plan = mode === 'export'
      ? `${fleetName} will carry your ${good} from HQ and sell it in ${to}.`
      : mode === 'import'
        ? `${fleetName} will buy ${good} in ${from} and keep it at HQ for industry.`
        : `${fleetName} will buy in ${from} and sell in ${to}.`;
    setFeedback(ok
      ? { tone: 'ok', text: `Route started. ${plan}` }
      : { tone: 'warn', text: 'The route could not be started. Check the fleet and your free route slots.' });
    if (ok) onSelect(null);
  };

  const rowProps = {
    onSelect,
    blocker,
    freeFleets,
    fleetId,
    onFleetChange: setFleetChoice,
    systemName,
    onStart: start,
    seed: state.galaxy.seed,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3 pt-3">
        <Segmented label="Trade view" options={views} value={shownView} onChange={setView} className="flex w-full [&>button]:flex-auto [&>button]:whitespace-nowrap [&>button]:!px-2" />
      </div>
      {shownView === 'buy' && <BuyHere systemId={systemId} initialGood={initialGood} onShowGoods={() => setView('goods')} />}
      {shownView === 'goods' && <GoodsHere systemId={systemId} />}
      {shownView === 'routes' && (
        <TradePane>
          {isHq && (
            <DetailSection title="Sell your goods" trailing="vs selling at HQ">
              {exports.length === 0 ? (
                <QuietNote>Nothing you hold at HQ sells for more in the systems you know.</QuietNote>
              ) : (
                <ul className="flex flex-col gap-2">
                  {exports.map(opportunity => {
                    const key = opportunityKey(opportunity);
                    return (
                      <RunRow
                        key={key}
                        {...rowProps}
                        opportunity={opportunity}
                        selected={key === selectedKey}
                        held={Math.floor(state.resources[opportunity.resourceId] ?? 0)}
                      />
                    );
                  })}
                </ul>
              )}
            </DetailSection>
          )}

          {imports.length > 0 && (
            <DetailSection title="Supply HQ" trailing="for your factory jobs">
              <ul className="flex flex-col gap-2">
                {imports.map(opportunity => {
                  const key = opportunityKey(opportunity);
                  return <RunRow key={`import|${key}`} {...rowProps} opportunity={opportunity} selected={key === selectedKey} held={0} fixedChoice="keep" />;
                })}
              </ul>
            </DetailSection>
          )}

          <DetailSection title="Best runs from here" trailing="at today’s prices">
            {visitedCount <= 1 ? (
              <QuietNote>Visit other systems to learn their prices. Runs appear here once you know where a good sells for more.</QuietNote>
            ) : opportunities.length === 0 ? (
              <QuietNote>Nothing bought here sells for more in the systems you know. Try another system, or explore further.</QuietNote>
            ) : (
              <ul className="flex flex-col gap-2">
                {opportunities.map(opportunity => {
                  const key = opportunityKey(opportunity);
                  return <RunRow key={key} {...rowProps} opportunity={opportunity} selected={key === selectedKey} held={0} />;
                })}
              </ul>
            )}
            {feedback && (
              <p className={cx('font-ui text-ui-xs', feedback.tone === 'ok' ? 'text-emerald-300' : 'text-amber-200')}>{feedback.text}</p>
            )}
          </DetailSection>

          <DetailSection title="Your routes" trailing={licensed ? `${maxRoutes - slotsLeft} of ${maxRoutes} slots` : undefined}>
            {routes.length === 0 ? (
              licensed
                ? <QuietNote>No routes yet. Pick a run above to start one.</QuietNote>
                : <LicenceGate id="trade-routes">A route has a fleet buy a good in one system and sell it in another, over and over.</LicenceGate>
            ) : (
              <ul className="flex flex-col gap-2">
                {routes.map(route => {
                  const status = ROUTE_STATUS[tradeRouteStatus(state, route)];
                  const rate = tradeRouteIskPerHour(state, route, systems);
                  const kind = route.mode === 'export' ? 'Selling your goods' : route.mode === 'import' ? 'Supplying HQ' : null;
                  return (
                    <li key={route.id} className="flex flex-col gap-1 rounded-xl border border-surface-600/60 bg-surface-900/50 px-3.5 py-3 font-ui">
                      <div className="flex items-center gap-2">
                        <StatusDot status={status.dot} label={status.text} />
                        <span className="min-w-0 flex-1 truncate text-ui-sm font-semibold text-ink-strong">{route.name}</span>
                        <Switch label={`Run ${route.name}`} checked={route.enabled} onChange={() => toggleTradeRoute(route.id)} />
                      </div>
                      <p className="text-ui-xs text-ink-muted">
                        {status.text} · {kind ? `${kind} · ` : ''}{systemName(route.fromSystemId)} to {systemName(route.toSystemId)}
                      </p>
                      <RouteHealthLine route={route} />
                      <p className="text-ui-xs text-ink-subtle">
                        {rate === null
                          ? 'No run finished yet.'
                          : <>Last run pace <span className={cx('font-num', rate >= 0 ? 'text-emerald-300' : 'text-amber-300')}>{rate >= 0 ? '' : '−'}{perHour(Math.abs(rate))}</span> · <span className="font-num">{route.totalRunsCompleted}</span> runs</>}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </DetailSection>
        </TradePane>
      )}
    </div>
  );
}
