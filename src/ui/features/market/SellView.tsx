import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { isSaleStock, MARKET_GROUPS, selectInboundHauls, selectMarketListings, type MarketGroup, type MarketListing } from '@/game/selectors/market';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { DetailSection, PillChoice, QuietNote, RosterRow, RosterRowButton } from '@/ui/features/fleets/rosterParts';
import { ActionButton, GoodArt, NumberField, PlaceArt, Switch, formatCountdown } from '@/ui/primitives';
import { tradingPostSystems } from '@/game/systems/factions/posts';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { calculateSellValue, newCorpBrokerFee } from '@/game/systems/market/market.logic';

const RECEIPT_SHOWN_MS = 60_000;

function SaleReceiptNote({ resourceId }: { resourceId: string }) {
  const receipt = useUiStore(s => s.lastSale);
  const line = receipt?.lines.find(entry => entry.resourceId === resourceId);
  if (!receipt || !line || Date.now() - receipt.at > RECEIPT_SHOWN_MS) return null;
  const drop = Math.round(-line.priceChange * 100);
  return (
    <p role="status" className="font-ui text-ui-xs text-ink-muted">
      <span className="text-emerald-300">Sold {formatResourceAmount(line.units, 0)} for {formatCredits(line.isk)}.</span>{' '}
      {drop >= 1
        ? `The price here fell ${drop}% from your sale. It climbs back as the station works through the stock.`
        : 'The price here barely moved.'}
    </p>
  );
}

type SellFilter = 'stocked' | MarketGroup | 'all';

const FILTERS: ReadonlyArray<{ value: SellFilter; label: string }> = [
  { value: 'stocked', label: 'In stock' },
  ...MARKET_GROUPS.map(group => ({ value: group.id as SellFilter, label: group.label })),
  { value: 'all', label: 'Everything' },
];

const GOOD_PRICE = 0.05;

function PriceTrend({ vsAverage }: { vsAverage: number }) {
  const percent = Math.round(vsAverage * 100);
  if (Math.abs(percent) < 2) return <span className="text-ink-subtle">average</span>;
  return <span className={percent > 0 ? 'text-emerald-300' : 'text-amber-300'}>{percent > 0 ? '+' : '−'}{Math.abs(percent)}% vs average</span>;
}

function SellDetail({ listing, at }: { listing: MarketListing; at: string | null }) {
  const sell = useGameStore(s => s.sellResource);
  const sellAll = useGameStore(s => s.sellAll);
  const toggleAuto = useGameStore(s => s.toggleAutoSell);
  const setKeep = useGameStore(s => s.setAutoSellThreshold);
  const [quantity, setQuantity] = useState('');
  const amount = Math.min(listing.stock, Math.max(0, Math.floor(Number(quantity) || 0)));
  const quote = useGameStore(s => (amount > 0 ? calculateSellValue(s.state, listing.resourceId, amount, at ?? s.state.galaxy.currentSystemId) : 0));
  const doSell = () => {
    if (amount > 0 && sell(listing.resourceId, amount, at ?? undefined)) setQuantity('');
  };
  return (
    <div className="flex flex-col gap-3 border-t border-surface-600/40 px-3.5 pb-4 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={listing.stock}
          placeholder="Amount"
          aria-label={`Amount of ${resourceName(listing.resourceId)} to sell`}
          value={quantity}
          onChange={event => setQuantity(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') doSell(); }}
          className="h-9 w-28 rounded-lg border border-surface-600 bg-surface-950 px-2.5 font-num text-ui-sm text-ink-strong focus:border-cyan-400 focus:outline-none"
        />
        <ActionButton tone="solid" disabled={amount <= 0} onClick={doSell}>
          Sell{amount > 0 ? ` for ${formatCredits(quote)}` : ''}
        </ActionButton>
        <ActionButton tone="tint" disabled={listing.stock <= 0} onClick={() => (at ? sell(listing.resourceId, listing.stock, at) : sellAll(listing.resourceId))}>Sell all</ActionButton>
      </div>
      <SaleReceiptNote resourceId={listing.resourceId} />
      <div className="flex min-h-[40px] flex-wrap items-center gap-3 font-ui text-ui-sm">
        <span className="min-w-0 flex-1 text-ink">
          Auto-sell
          <span className="block text-ui-xs text-ink-muted">Sells whatever you hold above the amount you keep, as it arrives.</span>
        </span>
        {listing.autoSell && (
          <label className="flex items-center gap-1.5 text-ui-xs text-ink-muted">
            Keep
            <NumberField label={`Amount of ${resourceName(listing.resourceId)} to keep`} value={listing.keep} onCommit={next => setKeep(listing.resourceId, next)} />
          </label>
        )}
        <Switch label={`Auto-sell ${resourceName(listing.resourceId)}`} checked={listing.autoSell} onChange={() => toggleAuto(listing.resourceId)} />
      </div>
      {at && <p className="font-ui text-ui-2xs text-ink-subtle">Auto-sell always sells at HQ.</p>}
    </div>
  );
}

function StockSummary({ listings }: { listings: MarketListing[] }) {
  const sellAll = useGameStore(s => s.sellAll);
  const [confirming, setConfirming] = useState(false);
  const stocked = listings.filter(listing => listing.stock > 0);
  const total = stocked.reduce((sum, listing) => sum + listing.value, 0);
  const forSale = stocked.filter(listing => isSaleStock(useGameStore.getState().state, listing.group));
  const best = [...forSale].sort((left, right) => right.vsAverage - left.vsAverage)[0];
  const worst = [...forSale].sort((left, right) => left.vsAverage - right.vsAverage)[0];

  if (stocked.length === 0) {
    return <QuietNote>Nothing to sell yet. Ore and goods land here when haulers reach HQ.</QuietNote>;
  }

  const sellEverything = () => {
    stocked.forEach(listing => sellAll(listing.resourceId));
    setConfirming(false);
  };

  return (
    <section aria-label="Stock at HQ" className="overflow-hidden rounded-xl border border-cyan-400/40 bg-[#0a1322]">
      <div className="fleet-stage h-[122px]">
        <PlaceArt place="station" width={190} height={112} className="absolute right-4 top-[5px]" />
        <div className="fleet-stage-shade" />
        <div className="absolute inset-x-0 top-0 px-4 pt-3 font-ui">
          <h3 className="font-num text-ui-2xl font-bold text-amber-100">{formatCredits(total)}</h3>
          <p className="mt-0.5 text-ui-sm text-ink-muted"><span className="font-num text-ink">{stocked.length}</span> {stocked.length === 1 ? 'good' : 'goods'} at HQ</p>
          {best && best.vsAverage >= GOOD_PRICE && <p className="mt-0.5 max-w-[58%] truncate text-ui-xs text-ink-muted">Best price: {resourceName(best.resourceId)} <PriceTrend vsAverage={best.vsAverage} /></p>}
          {!(best && best.vsAverage >= GOOD_PRICE) && worst && worst.vsAverage <= -GOOD_PRICE && <p className="mt-0.5 max-w-[58%] truncate text-ui-xs text-ink-muted">Weakest price: {resourceName(worst.resourceId)} <PriceTrend vsAverage={worst.vsAverage} /></p>}
        </div>
      </div>
      <div className="flex flex-col gap-2.5 px-4 pb-4 pt-3">
      {!confirming ? (
        <ActionButton tone="solid" size="lg" className="self-start" onClick={() => setConfirming(true)}>Sell everything</ActionButton>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-400/35 bg-amber-400/[0.05] p-3">
          <p className="font-ui text-ui-xs text-ink">
            Sell all {stocked.length} {stocked.length === 1 ? 'good' : 'goods'} for about {formatCredits(total)}? Minerals and parts your refinery and factory need are sold too.
          </p>
          <div className="flex gap-2">
            <ActionButton size="sm" tone="solid" onClick={sellEverything}>Sell everything</ActionButton>
            <ActionButton size="sm" tone="ghost" onClick={() => setConfirming(false)}>Keep it</ActionButton>
          </div>
        </div>
      )}
      </div>
    </section>
  );
}

function OnTheWay() {
  const state = useGameStore(s => s.state);
  const hauls = selectInboundHauls(state, state.lastUpdatedAt);
  const navigate = useUiStore(s => s.navigate);
  if (hauls.length === 0) return null;
  const cargo = hauls.reduce((sum, haul) => sum + haul.cargo, 0);
  return (
    <DetailSection title="On the way" trailing={`${formatResourceAmount(cargo, 0)} m³`}>
      <ul className="flex flex-col gap-1">
        {hauls.map(haul => (
          <li key={haul.id} className="flex items-center gap-2 font-ui text-ui-sm">
            <span className="min-w-0 flex-1 truncate text-ink">{haul.label}</span>
            <span className="font-num text-ui-xs text-ink-muted">{formatResourceAmount(haul.cargo, 0)} m³</span>
            <span className="w-24 text-right font-num text-ui-xs text-cyan-300">{haul.etaSeconds > 0 ? `in ${formatCountdown(haul.etaSeconds)}` : 'arriving'}</span>
          </li>
        ))}
      </ul>
      <ActionButton size="sm" tone="ghost" className="self-start" onClick={() => navigate('fleet')}>Open Command</ActionButton>
    </DetailSection>
  );
}

/** <summary>The Sell tab of the Market: what is waiting at HQ and what it is worth, each good with its price against average, selling and auto-sell, and hauls on the way.</summary> */
export function SellView() {
  const state = useGameStore(s => s.state);
  const [filter, setFilter] = useState<SellFilter>('stocked');
  const [openId, setOpenId] = useState<string | null>(null);
  const [sellAt, setSellAt] = useState<string>('hq');
  const postSystems = tradingPostSystems(state);
  const at = sellAt !== 'hq' && postSystems.includes(sellAt) ? sellAt : null;
  const listings = selectMarketListings(state, at ?? undefined);
  const placeOptions = [
    { value: 'hq', label: getSystemById(state.galaxy.seed, state.galaxy.currentSystemId).name },
    ...postSystems.filter(id => id !== state.galaxy.currentSystemId).map(id => ({ value: id, label: state.systems.factions.outposts[id]?.name ?? id })),
  ];
  const shown = listings.filter(listing => filter === 'all' ? true : filter === 'stocked' ? listing.stock > 0 || listing.autoSell : listing.group === filter);
  const autoCount = listings.filter(listing => listing.autoSell).length;
  const brokerFee = newCorpBrokerFee(state);

  return (
    <div className="flex flex-col gap-5">
      {brokerFee > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-ui text-ui-xs text-ink-muted">
          <p>New corporations lose {Math.round(brokerFee * 100)}% of every sale to brokers. The Broker seat licence ends the fee.</p>
          <BuyLicenceButton id="broker-seat" named />
        </div>
      )}
      {placeOptions.length > 1 && (
        <DetailSection title="Sell at">
          <PillChoice label="Market to sell at" options={placeOptions} value={at ?? 'hq'} onChange={setSellAt} />
          <p className="font-ui text-ui-xs text-ink-muted">Your Depots and Outposts have markets of their own. Selling there moves their prices, not HQ's.</p>
        </DetailSection>
      )}
      {at ? null : <StockSummary listings={listings} />}
      <OnTheWay />
      <DetailSection title="Goods" trailing={autoCount > 0 ? `auto-sell on for ${autoCount}` : undefined}>
        <PillChoice label="Goods to show" options={FILTERS} value={filter} onChange={setFilter} />
        {shown.length === 0 && <QuietNote>Nothing here yet.</QuietNote>}
        <div className="flex flex-col gap-[7px]">
          {shown.map(listing => {
            const expanded = openId === listing.resourceId;
            return (
              <RosterRow key={listing.resourceId} expanded={expanded}>
                <RosterRowButton expanded={expanded} onToggle={() => setOpenId(openId === listing.resourceId ? null : listing.resourceId)} art={<GoodArt resourceId={listing.resourceId} size={expanded ? 72 : 46} className={listing.stock > 0 || expanded ? undefined : 'opacity-55'} />}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-ui-base font-semibold text-ink-strong">{resourceName(listing.resourceId)}</span>
                      {listing.autoSell && <span className="shrink-0 text-ui-2xs font-semibold text-emerald-300">auto</span>}
                    </span>
                    <span className="truncate text-ui-xs text-ink-muted">
                      <span className="font-num">{formatCredits(listing.unitPrice)}</span> each · <PriceTrend vsAverage={listing.vsAverage} />
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="font-num text-ui-sm text-ink-strong">{formatResourceAmount(listing.stock, 0)}</span>
                    <span className="font-num text-ui-2xs text-ink-subtle">{listing.stock > 0 ? formatCredits(listing.value) : '—'}</span>
                  </span>
                </RosterRowButton>
                {expanded && <SellDetail listing={listing} at={at} />}
              </RosterRow>
            );
          })}
        </div>
      </DetailSection>
    </div>
  );
}
