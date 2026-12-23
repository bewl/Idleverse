import type { GameState } from '@/types/game.types';
import { availableStock, calculateSellValue, getLocalPrice, getPurchaseQuote } from '@/game/systems/market/market.logic';
import { hangarSystemId, hasMarketStation } from '@/game/systems/market/stationGoods';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { MARKET_GROUPS, marketGroupOf, type MarketGroup } from '@/game/selectors/market';
import { npcMoveNow } from '@/game/selectors/npcTrade';
import { tradeGoodIds } from '@/game/selectors/trade';

/** <summary>One good on a system's market, priced as a purchase that waits there and measured against selling it at HQ. Freight is not included.</summary> */
export interface BuyHereRow {
  resourceId: string;
  name: string;
  /** <summary>The market group the good belongs to.</summary> */
  group: MarketGroup | null;
  /** <summary>Units the row is priced for: the amount asked, capped by the stock here.</summary> */
  units: number;
  /** <summary>The average price of a unit; each unit bought raises the price of the next.</summary> */
  unitPrice: number;
  totalCost: number;
  /** <summary>What the units would sell for at HQ now, after skill bonuses and the price falling as each unit is sold.</summary> */
  hqSale: number;
  hqUnitPrice: number;
  /** <summary>hqSale minus totalCost, before freight.</summary> */
  gap: number;
  /** <summary>gap as a share of totalCost.</summary> */
  gapShare: number;
  stock: number;
  /** <summary>Units an NPC convoy brought (above 0) or took (below 0) in the last few seconds.</summary> */
  npcMove: number;
  affordable: boolean;
}

/** <summary>What the system card's Buy here section shows: the goods for sale, or why nothing can be bought.</summary> */
export interface BuyHere {
  /** <summary>Why buying is not possible here; null when it is.</summary> */
  blocked: string | null;
  rows: BuyHereRow[];
  credits: number;
}

/** <summary>The quick amounts offered when buying each kind of good, smallest first; the first is the starting amount.</summary> */
export const BUY_AMOUNTS: Readonly<Record<MarketGroup, readonly number[]>> = {
  ores: [1_000, 10_000, 50_000],
  minerals: [1_000, 10_000, 50_000],
  parts: [10, 100, 1_000],
  modules: [1, 5, 10],
  datacores: [1, 5, 10],
  hulls: [1, 5, 10],
};

/** <summary>What the Buy here list is sorted by.</summary> */
export const BUY_HERE_SORT_LABEL = 'HQ price vs price here';

/** <summary>The goods for sale in one market group, in the order of the list they came from.</summary> */
export interface BuyHereGroup {
  id: MarketGroup;
  label: string;
  rows: BuyHereRow[];
  /** <summary>How many of the group's goods sell for more at HQ than they cost here.</summary> */
  higherAtHq: number;
}

/** <summary>Splits a system's goods into the market's groups, in market order. Groups with nothing for sale are left out.</summary> */
export function groupBuyRows(rows: BuyHereRow[]): BuyHereGroup[] {
  return MARKET_GROUPS.map(({ id, label }) => {
    const own = rows.filter(row => row.group === id);
    return { id, label, rows: own, higherAtHq: own.filter(row => row.gap > 0).length };
  }).filter(group => group.rows.length > 0);
}

/**
 * <summary>The rows of a group shown in the overview: every good that sells higher at HQ, at least the first few, and always the selected one.</summary>
 * <param name="minimum">How many rows to show when few or none sell higher at HQ.</param>
 * <param name="selectedId">The good that must stay in view.</param>
 */
export function overviewRows(group: BuyHereGroup, minimum: number, selectedId: string | null): BuyHereRow[] {
  const count = Math.max(minimum, group.higherAtHq);
  return group.rows.filter((row, index) => index < count || row.resourceId === selectedId);
}

/** <summary>Why nothing can be bought in a system, or null when its market is open to the corp.</summary> */
export function buyBlocker(state: GameState, systemId: string): string | null {
  if (!state.unlocks['system-market']) return 'Market not unlocked yet';
  if (systemId === hangarSystemId(state)) return 'This is HQ: buy from another system';
  if (!state.galaxy.visitedSystems?.[systemId]) return 'Prices unknown: visit this system first';
  return hasMarketStation(state, systemId) ? null : 'No trade station here';
}

/** <summary>The most units of a good the corporation can pay for in a system now, capped by the stock there; 0 when it cannot afford one.</summary> */
export function maxAffordableUnits(state: GameState, resourceId: string, systemId: string): number {
  const credits = state.resources.credits ?? 0;
  let low = 0;
  let high = Math.floor(availableStock(state, resourceId, systemId));
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const quote = getPurchaseQuote(state, resourceId, systemId, middle);
    if (quote && quote.totalCost <= credits) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * <summary>Prices every trade good on a system's market next to what it would sell for at HQ. Bought goods wait at the station, so no freight is counted.</summary>
 * <param name="systemId">The system to buy from.</param>
 * <param name="amounts">Units to price each row for, by kind of good; kinds left out use their starting amount.</param>
 * <returns>The rows, widest gap to HQ first, or the reason buying is not possible.</returns>
 */
export function selectBuyHere(state: GameState, systemId: string, amounts: Partial<Record<MarketGroup, number>> = {}): BuyHere {
  const credits = Math.floor(state.resources.credits ?? 0);
  const hqSystemId = hangarSystemId(state);
  const blocked = buyBlocker(state, systemId);
  if (blocked) return { blocked, rows: [], credits };

  const rows: BuyHereRow[] = [];
  for (const resourceId of tradeGoodIds(state.systems.market.prices)) {
    const stock = Math.floor(availableStock(state, resourceId, systemId));
    const group = marketGroupOf(resourceId);
    const amount = group ? amounts[group] ?? BUY_AMOUNTS[group][0] : 1;
    const units = Math.min(Math.max(1, Math.floor(amount)), stock);
    if (units <= 0 || getLocalPrice(state, resourceId, hqSystemId) <= 0) continue;
    const quote = getPurchaseQuote(state, resourceId, systemId, units);
    if (!quote) continue;
    const hqSale = calculateSellValue(state, resourceId, units, hqSystemId);
    const gap = hqSale - quote.totalCost;
    rows.push({
      resourceId,
      name: RESOURCE_REGISTRY[resourceId]?.name ?? resourceId,
      group,
      units,
      unitPrice: quote.unitPrice,
      totalCost: quote.totalCost,
      hqSale,
      hqUnitPrice: hqSale / units,
      gap,
      gapShare: gap / quote.totalCost,
      stock,
      npcMove: npcMoveNow(state, systemId, resourceId),
      affordable: credits >= quote.totalCost,
    });
  }
  rows.sort((a, b) => b.gapShare - a.gapShare);
  return { blocked: null, rows, credits };
}
