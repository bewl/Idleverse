import { holds } from '@/game/licences/licences.logic';
import { noteIsk, noteRun, payIsk } from '@/game/history/ledger';
import type { RunRecord } from '@/types/history.types';
import { countDesignSales } from '@/game/paths/designs';
import { creditPartners } from '@/game/paths/partners';
import { closedToTrade, eventRegions, poolSystem, priceSpan } from '@/game/paths/charter.rules';
import { treeValue } from '@/game/tree/effects';
import { runExtra } from '@/game/tree/traderRules';
import { sellableUnits, spareUnits } from '@/game/paths/bound';
import { escortPay } from '@/game/paths/pairs';
import { nextLineRun } from '@/game/paths/supplyLines';
import { contractById, handOver, unitsLeft } from '@/game/paths/contract.rules';
import type { GameState, TradeRoute, TradeRouteHealth } from '@/types/game.types';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import type { GalaxyState } from '@/types/galaxy.types';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import type { RouteResult } from '@/game/galaxy/route.logic';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { getCorpHqBonusFromState } from '@/game/systems/factions/faction.logic';
import { moveStash, postStash, postStashRoom, stashPostAt } from '@/game/systems/factions/posts';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { fleetSecurityRating, resolveLadenAmbushes } from '@/game/systems/combat/combat.logic';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { buyShare, sellShare } from '@/game/tree/industrialistRules';
import { NEW_CORP_BROKER_FEE } from '@/game/balance/constants';
import {
  clampLocalPrice,
  forgetSettledStock,
  recordStockTrade,
  roundToCents,
  stockAt,
  stockPriceFactor,
  type MarketProfile,
} from '@/game/systems/market/marketStock';
import { getMarketProfile, localLean } from '@/game/systems/market/marketLean';
import { npcMarketShift } from '@/game/systems/market/npcTrade';
import { activeMarketEvents, marketEventIntensity, marketEventReach, marketEventStockFactor, relievesEvent, type MarketEvent } from '@/game/systems/market/marketEvents';

export { getDemandMultiplier, getMarketProfile, getRoleLean, localLean } from '@/game/systems/market/marketLean';

// ─── Result type ────────────────────────────────────────────────────────────

export interface MarketTickResult {
  /** marks credits to add from auto-sells. */
  iskGained: number;
  /** Resources sold (quantities consumed from inventory). */
  resourcesSold: Record<string, number>;
  /** Updated lifetime-sold totals. */
  newLifetimeSold: Record<string, number>;
}

/** <summary>What buying goods at a station costs, before any freight.</summary> */
export interface PurchaseQuote {
  /** <summary>The average price of a unit: each unit bought drains the stock and raises the price of the next.</summary> */
  unitPrice: number;
  totalCost: number;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Effective NPC sell price for one unit of a resource, after all bonuses to sale prices.
 * Formula: base × (1 + sell-price-bonus + broker-fee-reduction + sales-tax-reduction)
 * Those bonuses add up to one price multiplier.
 */
export function getEffectiveSellPrice(state: GameState, resourceId: string): number {
  return getEffectiveSellPriceAtSystem(state, resourceId, state.galaxy.currentSystemId);
}

export function getEffectiveSellPriceAtSystem(
  state: GameState,
  resourceId: string,
  systemId: string,
): number {
  const base = getLocalPrice(state, resourceId, systemId);
  if (base === 0) return 0;
  return roundToCents(base * sellBonusMultiplier(state) * sellShare(state, resourceId));
}

/** <summary>The broker fee the corporation pays on sales: a share of every sale until it has a broker seat, then nothing.</summary> */
export function newCorpBrokerFee(state: GameState): number {
  return holds(state, 'broker-seat') ? 0 : NEW_CORP_BROKER_FEE;
}

function sellBonusMultiplier(state: GameState): number {
  const tradeBonus =
    (state.modifiers['sell-price-bonus']     ?? 0) +
    (state.modifiers['broker-fee-reduction'] ?? 0) +
    (state.modifiers['sales-tax-reduction']  ?? 0) +
    treeValue(state, 'fence');
  const hqSellBonus = getCorpHqBonusFromState(state)?.marketSellPriceBonus ?? 0;
  return 1 + tradeBonus + hqSellBonus - newCorpBrokerFee(state);
}

/** <summary>Total marks gained from selling `amount` units of `resourceId` at a system, after bonuses to sale prices. Each unit sold adds to the local stock, so a large sale earns less per unit as it goes.</summary> */
export function calculateSellValue(
  state: GameState,
  resourceId: string,
  amount: number,
  systemId = state.galaxy.currentSystemId,
): number {
  return Math.floor(marketTradeValue(state, resourceId, systemId, amount) * sellBonusMultiplier(state) * sellShare(state, resourceId, amount));
}

/** Returns the combined trade modifier multiplier for display (the ×N factor on top of base price). */
export function getTradeBonusMultiplier(state: GameState): number {
  const tradeBonus =
    (state.modifiers['sell-price-bonus']     ?? 0) +
    (state.modifiers['broker-fee-reduction'] ?? 0) +
    (state.modifiers['sales-tax-reduction']  ?? 0) +
    treeValue(state, 'fence');
  return 1 + tradeBonus - newCorpBrokerFee(state);
}

// ─── Main tick ───────────────────────────────────────────────────────────────

export function tickMarket(state: GameState, _deltaSeconds: number): MarketTickResult {
  let iskGained = 0;
  const resourcesSold:   Record<string, number> = {};
  const newLifetimeSold: Record<string, number> = { ...(state.systems.market.lifetimeSold ?? {}) };

  const autoSell = state.systems.market.autoSell ?? {};

  for (const [resourceId, settings] of Object.entries(autoSell)) {
    if (!settings.enabled) continue;
    const have      = spareUnits(state, resourceId);
    const threshold = settings.threshold ?? 0;
    const surplus   = have - threshold;
    if (surplus <= 0) continue;

    const amountToSell = Math.floor(surplus);
    const iskFromThis  = calculateSellValue(state, resourceId, amountToSell);
    if (iskFromThis === 0) continue;

    iskGained += iskFromThis;
    resourcesSold[resourceId] = (resourcesSold[resourceId] ?? 0) + amountToSell;
    newLifetimeSold[resourceId] = (newLifetimeSold[resourceId] ?? 0) + iskFromThis;
  }

  return { iskGained, resourcesSold, newLifetimeSold };
}

// ─── Dynamic local market pricing ────────────────────────────────────────────

/** <summary>How strongly a system's output of a good answers to the stock of its inputs there, scaled by how much of the good the system makes.</summary> */
export const INDUSTRY_RESPONSE = 3;
const INDUSTRY_SHARE_MIN = 0.4;
const INDUSTRY_SHARE_MAX = 1.8;

let inputTable: Record<string, ReadonlyArray<{ resourceId: string; amount: number }>> | null = null;

/** <summary>What local industry needs to make one unit of a good: recipe inputs for parts and modules, the ores that refine into a mineral. Goods nobody makes from inputs, such as ores, have none.</summary> */
export function industryInputs(resourceId: string): ReadonlyArray<{ resourceId: string; amount: number }> {
  if (!inputTable) {
    const table: Record<string, Array<{ resourceId: string; amount: number }>> = {};
    for (const recipe of Object.values(MANUFACTURING_RECIPES)) {
      if (recipe.isTech2) continue;
      const outputs = Object.entries(recipe.outputs);
      if (outputs.length !== 1 || table[outputs[0][0]]) continue;
      const [outputId, made] = outputs[0];
      table[outputId] = Object.entries(recipe.inputs).map(([inputId, amount]) => ({ resourceId: inputId, amount: amount / Math.max(1, made) }));
    }
    for (const [oreId, yields] of Object.entries(ORE_YIELD_TABLE)) {
      for (const [mineralId, amount] of Object.entries(yields)) {
        if (amount <= 0) continue;
        (table[mineralId] ??= []).push({ resourceId: oreId, amount });
      }
    }
    inputTable = table;
  }
  return inputTable[resourceId] ?? [];
}

/**
 * <summary>How a system's industry is running for a good, as a share of normal: above 1 when its inputs are stocked above normal there, below 1 when they run short. Only systems that make the good react, in proportion to how much they make. Its stock settles at its normal stock times this share, so a well-supplied system sells its output cheaper.</summary>
 * <returns>Between 0.4 and 1.8; 1 when no input has been traded there and no market event touches its inputs.</returns>
 */
export function industryOutputShare(state: GameState, resourceId: string, systemId: string, profile: MarketProfile = getMarketProfile(state, resourceId, systemId)): number {
  const inputs = industryInputs(resourceId);
  if (inputs.length === 0) return 1;
  const recorded = state.galaxy.marketStock?.[systemId];
  const eventFactors = inputs.map(input => marketEventFactor(state, input.resourceId, systemId));
  const traded = !!recorded && inputs.some(input => recorded[input.resourceId]);
  if (!traded && eventFactors.every(factor => factor === 1)) return 1;
  let weighted = 0;
  let weights = 0;
  inputs.forEach((input, index) => {
    const weight = input.amount * (state.systems.market.prices[input.resourceId] ?? 0);
    if (weight <= 0) return;
    const inputProfile = getMarketProfile(state, input.resourceId, systemId);
    const share = inputProfile.normalStock > 0
      ? stockAt(inputProfile, recorded?.[input.resourceId], state.lastUpdatedAt, inputProfile.normalStock * eventFactors[index]) / inputProfile.normalStock
      : 1;
    weighted += weight * Math.max(0, Math.min(2, share));
    weights += weight;
  });
  if (weights <= 0) return 1;
  const throughput = profile.producesPerHour + profile.usesPerHour;
  const makesShare = throughput > 0 ? profile.producesPerHour / throughput : 0;
  const share = 1 + INDUSTRY_RESPONSE * makesShare * (weighted / weights - 1);
  return Math.max(INDUSTRY_SHARE_MIN, Math.min(INDUSTRY_SHARE_MAX, share));
}

/**
 * <summary>What the market events under way multiply a system's settling stock of a good by, at the state's game time.</summary>
 * <returns>1 when no event touches the good there.</returns>
 */
export function marketEventFactor(state: GameState, resourceId: string, systemId: string): number {
  const events = activeMarketEvents(state.galaxy.seed, state.lastUpdatedAt, state.corp.foundedAt, eventRegions(state));
  if (events.length === 0) return 1;
  const system = getSystemById(state.galaxy.seed, systemId);
  return marketEventStockFactor(events, system.x, system.y, resourceId, state.lastUpdatedAt, state.galaxy.eventRelief);
}

/** <summary>The share of an event's gap at its centre, at full strength, the player's trades must cover to relieve it. A hub's big markets need far more units than an outpost's.</summary> */
export const MARKET_EVENT_RELIEF_SHARE = 0.6;

/** <summary>How much a trade at the very edge of an event counts towards relieving it, against one at its centre.</summary> */
export const MARKET_EVENT_RELIEF_EDGE_WEIGHT = 0.35;

/**
 * <summary>What it takes to relieve an event: units of its goods weighted by where they are traded, and what they are worth at base prices. Sized from the normal stock at the event's centre, so hubs need a lot and outposts little.</summary>
 * <returns>At least one unit needed.</returns>
 */
export function marketEventReliefNeeded(state: GameState, event: MarketEvent): { needed: number; neededValue: number } {
  let needed = 0;
  let neededValue = 0;
  const gap = Math.min(1, Math.abs(event.strength - 1));
  for (const good of event.goods) {
    const base = state.systems.market.prices[good] ?? 0;
    if (base <= 0) continue;
    const units = getMarketProfile(state, good, event.centerSystemId).normalStock * gap * MARKET_EVENT_RELIEF_SHARE;
    needed += units;
    neededValue += units * base;
  }
  return { needed: Math.max(1, Math.round(needed * (1 - treeValue(state, 'relief')))), neededValue: Math.round(neededValue) };
}

/**
 * <summary>How much one trade counts towards relieving an event: none when it goes the wrong way or misses the event, otherwise its units weighted from full at the centre down to the edge weight.</summary>
 * <returns>Weighted units, 0 or more.</returns>
 */
export function marketEventReliefUnits(event: MarketEvent, resourceId: string, x: number, y: number, unitsDelta: number): number {
  if (!event.goods.includes(resourceId) || !relievesEvent(event.kind, unitsDelta)) return 0;
  const reach = marketEventReach(event, x, y);
  if (reach <= 0) return 0;
  return Math.abs(unitsDelta) * (MARKET_EVENT_RELIEF_EDGE_WEIGHT + (1 - MARKET_EVENT_RELIEF_EDGE_WEIGHT) * reach);
}

function accrueEventRelief(state: GameState, galaxy: GalaxyState, resourceId: string, systemId: string, unitsDelta: number): GalaxyState {
  const nowMs = state.lastUpdatedAt;
  const events = activeMarketEvents(state.galaxy.seed, nowMs, state.corp.foundedAt, eventRegions(state));
  if (events.length === 0) return galaxy;
  const system = getSystemById(state.galaxy.seed, systemId);
  let reliefs = galaxy.eventRelief ?? {};
  let changed = false;
  for (const event of events) {
    const weighted = marketEventReliefUnits(event, resourceId, system.x, system.y, unitsDelta);
    if (weighted <= 0) continue;
    const current = reliefs[event.id];
    if (current && current.relievedAt !== null) continue;
    if (marketEventIntensity(event, nowMs, current) <= 0) continue;
    const record = current ?? { units: 0, ...marketEventReliefNeeded(state, event), endMs: event.endMs, relievedAt: null, credited: false };
    const units = record.units + weighted;
    reliefs = { ...reliefs, [event.id]: { ...record, units, relievedAt: units >= record.needed ? nowMs : null } };
    changed = true;
  }
  return changed ? { ...galaxy, eventRelief: reliefs } : galaxy;
}

/** <summary>NPC traders never drain a market below this share of its normal stock.</summary> */
const NPC_STOCK_FLOOR = 0.1;

function marketNow(state: GameState, resourceId: string, placeId: string): { profile: MarketProfile; target: number; units: number } {
  const systemId = poolSystem(state, placeId);
  const profile = getMarketProfile(state, resourceId, systemId);
  const npc = npcMarketShift(state, profile, systemId, resourceId);
  const own = industryOutputShare(state, resourceId, systemId, profile) * marketEventFactor(state, resourceId, systemId);
  const target = profile.normalStock * Math.max(Math.min(own, NPC_STOCK_FLOOR), own + npc.share);
  const units = stockAt(profile, state.galaxy.marketStock?.[systemId]?.[resourceId], state.lastUpdatedAt, target);
  return { profile, target, units: Math.max(0, units + npc.ripple) };
}

/**
 * <summary>What a trade on a system's market is worth at local prices, before skill bonuses. The price moves with every unit as the trade changes the stock, so large trades average a worse price.</summary>
 * <param name="unitsDelta">Units sold into the market; negative when buying from it.</param>
 * <returns>Whole marks, always positive: the proceeds of a sale or the cost of a purchase.</returns>
 */
export function marketTradeValue(state: GameState, resourceId: string, systemId: string, unitsDelta: number): number {
  const base = state.systems.market.prices[resourceId] ?? 0;
  if (base === 0 || unitsDelta === 0) return 0;
  const lean = localLean(state, systemId, resourceId);
  const span = priceSpan(state, systemId);
  const { profile, units } = marketNow(state, resourceId, systemId);
  const normal = Math.max(1, profile.normalStock);
  const steps = 16;
  let total = 0;
  for (let step = 0; step < steps; step++) {
    const stock = Math.max(0, units + (unitsDelta * (step + 0.5)) / steps);
    const raw = base * lean * stockPriceFactor(stock / normal);
    total += Math.max(base * (1 - span), Math.min(base * (1 + span), raw));
  }
  return Math.floor((total / steps) * Math.abs(unitsDelta));
}

/** <summary>A system's stock of a good against where it would settle if left alone: above 1 when trades have filled it, below 1 when they have drained it.</summary> */
export function stockAgainstSettled(state: GameState, resourceId: string, systemId: string): number {
  const { target, units } = marketNow(state, resourceId, systemId);
  return target > 0 ? units / target : 1;
}

/** <summary>Units of a good on a system's market at the state's game time.</summary> */
export function availableStock(state: GameState, resourceId: string, systemId: string): number {
  return marketNow(state, resourceId, systemId).units;
}

/**
 * <summary>Local market price at a system: the standing lean, raised when stock runs short and lowered when it piles up, kept within 60% to 140% of base, or 40% to 160% where a charter widens it.</summary>
 * <returns>Whole marks; 0 for a good with no base price.</returns>
 */
export function getLocalPrice(
  state:      GameState,
  resourceId: string,
  systemId:   string,
): number {
  const base = state.systems.market.prices[resourceId] ?? 0;
  if (base === 0) return 0;
  const lean = localLean(state, systemId, resourceId);
  const { profile, units } = marketNow(state, resourceId, systemId);
  return clampLocalPrice(base, base * lean * stockPriceFactor(units / Math.max(1, profile.normalStock)), priceSpan(state, systemId));
}

/**
 * <summary>Records a trade on a system's market at the state's game time: selling adds stock and buying takes it away. A trade that eases a market event counts towards relieving it.</summary>
 * <param name="unitsDelta">Units sold into the market; negative when buying from it.</param>
 */
export function recordMarketTrade(
  state:      GameState,
  resourceId: string,
  systemId:   string,
  unitsDelta: number,
): GalaxyState {
  const { profile, target } = marketNow(state, resourceId, systemId);
  const galaxy = recordStockTrade(state.galaxy, profile, poolSystem(state, systemId), resourceId, unitsDelta, state.lastUpdatedAt, target);
  return accrueEventRelief(state, galaxy, resourceId, systemId, unitsDelta);
}

/** <summary>What a courier charges for goods over a route: a share of what they cost that grows with the distance and with each Dim space and Dark space jump, from 4% up to 125%.</summary> */
export function calculateDeliverySurcharge(basePurchaseCost: number, route: RouteResult | null): {
  deliveryRate: number;
  deliverySurcharge: number;
} {
  if (!route || route.hops === 0) {
    return { deliveryRate: 0, deliverySurcharge: 0 };
  }

  const lowsecHops = route.legSecurity.filter(security => security === 'lowsec').length;
  const nullsecHops = route.legSecurity.filter(security => security === 'nullsec').length;
  const deliveryRate = Math.max(
    0.04,
    Math.min(1.25, 0.04 + route.totalLy * 0.003 + lowsecHops * 0.025 + nullsecHops * 0.06),
  );

  return {
    deliveryRate,
    deliverySurcharge: Math.round(basePurchaseCost * deliveryRate),
  };
}

/**
 * <summary>Prices a purchase at a system's market. The goods stay at that station; moving them is paid or flown separately.</summary>
 * <returns>The quote, or null when the good has no price there or nothing is asked for.</returns>
 */
export function getPurchaseQuote(state: GameState, resourceId: string, sellerSystemId: string, amount: number): PurchaseQuote | null {
  if (amount <= 0 || getLocalPrice(state, resourceId, sellerSystemId) <= 0) return null;
  const totalCost = Math.max(1, Math.floor(marketTradeValue(state, resourceId, sellerSystemId, -amount) * buyShare(state, resourceId)));
  return { unitPrice: totalCost / amount, totalCost };
}

/** <summary>Forgets traded markets whose stock has eased back to normal, keeping the save small.</summary> */
export function tickMarketStock(state: GameState): GameState {
  const galaxy = forgetSettledStock(state.galaxy, (systemId, resourceId) => marketNow(state, resourceId, systemId), state.lastUpdatedAt);
  return galaxy === state.galaxy ? state : { ...state, galaxy };
}

/** <summary>A run margin below this share of its cost counts as thin.</summary> */
export const ROUTE_THIN_MARGIN = 0.05;

/** <summary>How long a route paused for loss must look healthy before it restarts by itself.</summary> */
export const ROUTE_RESUME_HEALTHY_MS = 30 * 60_000;

/** <summary>How long a route paused for loss must look healthy before it restarts by itself, with the corporation's skills.</summary> */
export function routeResumeMs(state: GameState): number {
  return ROUTE_RESUME_HEALTHY_MS * (1 - treeValue(state, 'restart'));
}

/** <summary>What a trade route's next run would earn at current prices.</summary> */
export interface RouteRunForecast {
  units: number;
  /** <summary>What the cargo costs: bought at the source, for an export the price it would fetch at HQ, or for a load from post storage what the stored goods cost.</summary> */
  cost: number;
  /** <summary>What the cargo brings in: sold at the destination, for an import what buying it at HQ would cost, or for an unload into post storage the same as its cost.</summary> */
  revenue: number;
  profit: number;
  margin: number;
  health: TradeRouteHealth;
}

/**
 * <summary>What a trade route's next run would earn if it loaded now: as much as the order, the fleet's hold, the supply and any post storage room allow, priced at both ends as the trade would move them. A run that unloads into post storage only moves stock, so it breaks even; the run that later loads it is judged against what the stored goods cost.</summary>
 * <returns>The forecast, or null when there is nothing to load or nowhere to unload.</returns>
 */
export function forecastRouteRun(state: GameState, route: TradeRoute): RouteRunForecast | null {
  const good = route.resourceId;
  const fleet = state.systems.fleet.fleets[route.fleetId];
  const capacity = fleet ? unitsThatFit(computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state)), good) : route.amountPerRun;
  const source = route.pickFromPost ? stashPostAt(state, route.fromSystemId) : null;
  const sink = route.dropAtPost ? stashPostAt(state, route.toSystemId) : null;
  if ((route.pickFromPost && !source) || (route.dropAtPost && !sink)) return null;
  if (closedToTrade(state, route.fromSystemId) || closedToTrade(state, route.toSystemId)) return null;
  const supply = source
    ? Math.floor(postStash(source, good).units)
    : route.mode === 'export'
      ? Math.floor(sellableUnits(state, good))
      : Math.floor(availableStock(state, good, route.fromSystemId));
  const room = sink ? postStashRoom(sink, good) : Infinity;
  const units = Math.min(route.amountPerRun, capacity, supply, room);
  if (units <= 0) return null;
  const stored = source ? postStash(source, good) : null;
  const cost = stored
    ? stored.cost * (units / stored.units)
    : route.mode === 'export'
      ? marketTradeValue(state, good, route.fromSystemId, units)
      : marketTradeValue(state, good, route.fromSystemId, -units);
  const contract = contractById(state, route.contractId);
  const withRunExtra = (paid: number) => paid + runExtra(state, route, paid, cost);
  const revenue = sink
    ? cost
    : route.mode === 'import'
      ? marketTradeValue(state, good, route.toSystemId, -units)
      : contract
        ? units * (contract.unitPrice ?? 0)
        : withRunExtra(marketTradeValue(state, good, route.toSystemId, units));
  const profit = revenue - cost;
  const margin = cost > 0 ? profit / cost : 0;
  const health: TradeRouteHealth = profit < 0 ? 'losing' : margin < ROUTE_THIN_MARGIN ? 'thin' : 'healthy';
  return { units, cost, revenue, profit, margin, health };
}

function reviewPausedRoute(state: GameState, route: TradeRoute, nowMs: number): TradeRoute {
  const forecast = forecastRouteRun(state, route);
  const health = forecast?.health ?? route.health;
  if (forecast?.health !== 'healthy') {
    return route.healthySince == null && health === route.health ? route : { ...route, health, healthySince: null };
  }
  const healthySince = route.healthySince ?? nowMs;
  if (nowMs - healthySince >= routeResumeMs(state)) {
    return { ...route, enabled: true, pausedForLoss: false, healthySince: null, health };
  }
  return route.healthySince === healthySince && route.health === health ? route : { ...route, health, healthySince };
}

function ladenPathOf(state: GameState, fleetId: string): string[] | null {
  return state.systems.fleet.fleets[fleetId]?.fleetOrder?.route ?? null;
}

// ─── Trade route automation tick ─────────────────────────────────────────────

/**
 * <summary>The most units of a good the bank can pay for at once, up to a limit.</summary>
 * <param name="state">The game state.</param>
 * <param name="resourceId">The good.</param>
 * <param name="systemId">The market it is bought at.</param>
 * <param name="limit">The most units wanted.</param>
 */
export function affordableUnits(state: GameState, resourceId: string, systemId: string, limit: number): number {
  const credits = state.resources['credits'] ?? 0;
  const costOf = (units: number) => marketTradeValue(state, resourceId, systemId, -units);
  if (limit <= 0 || costOf(limit) <= credits) return Math.max(0, limit);
  let low = 0;
  let high = limit;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (costOf(middle) <= credits) low = middle;
    else high = middle;
  }
  return low;
}

function withNextRun(route: TradeRoute, nowMs: number): TradeRoute {
  const { nextRun, ...rest } = route;
  if (!nextRun) return route;
  const sameRun = nextRun.resourceId === route.resourceId && nextRun.toSystemId === route.toSystemId && (nextRun.fromSystemId ?? route.fromSystemId) === route.fromSystemId;
  return { ...rest, ...nextRun, legs: undefined, legIndex: undefined, changedAt: nowMs, ...(sameRun ? {} : { lastRunProfit: null, health: undefined, healthySince: null }) };
}

/** <summary>A route with several stops moved on to its next run; any other route unchanged. Runs only turn over once the cargo is sold.</summary> */
export function withNextLeg(route: TradeRoute): TradeRoute {
  if (!route.legs || route.legs.length < 2) return route;
  const legIndex = ((route.legIndex ?? 0) + 1) % route.legs.length;
  return { ...route, ...route.legs[legIndex], legIndex, health: undefined };
}

function finishedRun(route: TradeRoute, fleet: string, endedAt: number, units: number, cost: number, income: number | null, unitsLost: number): Omit<RunRecord, 'id'> {
  return {
    routeId: route.id, route: route.name, fleetId: route.fleetId, fleet, resourceId: route.resourceId, fromSystemId: route.fromSystemId, toSystemId: route.toSystemId,
    units: Math.round(units), cost: Math.round(cost), income: income === null ? null : Math.round(income), startedAt: route.runStartedAt ?? endedAt, endedAt, unitsLost: Math.round(unitsLost),
    mode: route.dropAtPost ? 'store' : route.mode ?? 'trade',
  };
}

/**
 * For each enabled trade route, trigger the appropriate phase:
 * - Fleet idle at fromSystem with inTransit=0 → buy cargo (at most what the hold carries and the market has), dispatch to toSystem.
 * - Fleet idle at toSystem with inTransit>0    → sell cargo, dispatch back.
 * - Fleet idle anywhere else                   → fly to the end it needs next.
 * Export routes load the corporation's own goods at HQ instead of buying; import routes keep their cargo at HQ instead of selling.
 * A route can instead load from or unload into the storage of a corporation Depot or Outpost at either end, so goods can travel in hops flown by different fleets.
 * Such a route waits while that post is damaged, its storage is empty when loading, or full when unloading.
 * Before loading, each route judges its next run at current prices. A run that would lose money pauses the route unless its auto-pause is off,
 * and a route paused that way restarts by itself once its run has looked healthy for half an hour.
 *
 * A loaded fleet keeps the path it flies, and when it arrives pirate ambushes along that path are settled: its security wing fights,
 * and an unguarded fleet, or one whose security wing loses, gives up part of the cargo. The run's profit counts the lost cargo's cost.
 * A route with several stops flies its runs in turn; a run that would lose money is skipped, and the route pauses only when none is worth flying.
 * A supply line skips runs that have nothing to do. No route starts a run into a region under the Open war law.
 * Skills add a share of the profit to runs that sell on a market, and pay back part of what cargo taken by pirates had cost.
 * A route that delivers to a supply contract is paid the contract's price, sells anything beyond it at the market, and ends with the contract.
 *
 * Called once per game tick (after fleet order advancement); new legs depart at nowMs, the end of the tick.
 */
export function tickTradeRoutes(state: GameState, nowMs: number = state.lastUpdatedAt): GameState {
  const routes = state.systems.fleet.tradeRoutes ?? [];
  if (routes.length === 0) return state;

  let s = state;
  const newRoutes = [...routes] as TradeRoute[];
  let routesChanged = false;
  let moved = false;

  const ended = new Set<string>();

  for (let i = 0; i < newRoutes.length; i++) {
    let route = newRoutes[i];
    if (route.contractId && route.inTransit === 0) {
      const contract = contractById(s, route.contractId);
      if (!contract || unitsLeft(contract) <= 0) {
        ended.add(route.id);
        routesChanged = true;
        continue;
      }
    }
    if (route.nextRun && route.inTransit === 0) {
      route = withNextRun(route, nowMs);
      newRoutes[i] = route;
      routesChanged = true;
    }
    if (!route.enabled) {
      if (route.pausedForLoss) {
        const reviewed = reviewPausedRoute(s, route, nowMs);
        if (reviewed !== route) { newRoutes[i] = reviewed; routesChanged = true; }
      }
      continue;
    }

    const fleet = s.systems.fleet.fleets[route.fleetId];
    if (!fleet) continue;
    const tags = { fleetId: route.fleetId, routeId: route.id };
    let unitsLost = 0;

    if (fleet.fleetOrder || fleet.combatOrder || fleet.freight || fleet.awayUntil) continue;

    const fleetSystem = fleet.currentSystemId;
    const line = nextLineRun(s, route, nowMs);
    if (line.route !== route) { route = line.route; newRoutes[i] = route; routesChanged = true; }
    if (line.idle) continue;
    if (route.inTransit === 0 && (closedToTrade(s, route.fromSystemId) || closedToTrade(s, route.toSystemId))) continue;

    if (fleetSystem === route.toSystemId && route.inTransit > 0 && route.ladenPath?.length) {
      const ambush = resolveLadenAmbushes(
        s,
        route.fleetId,
        route.ladenPath,
        { resourceId: route.resourceId, units: route.inTransit, unitCost: route.buyCostForTransit / route.inTransit },
        `${route.id}|${route.totalRunsCompleted}`,
        nowMs,
      );
      s = ambush.state;
      const convoyPay = ambush.unitsLost > 0 ? 0 : escortPay(s, fleetSecurityRating(s, route.fleetId), route.ladenPath.length - 1);
      route = { ...route, ladenPath: null, ...(convoyPay > 0 ? { escortEarned: (route.escortEarned ?? 0) + convoyPay } : {}) };
      if (convoyPay > 0) s = payIsk(s, 'trade', convoyPay, tags);
      if (ambush.reports.length > 0) route.lastAmbush = ambush.reports[ambush.reports.length - 1];
      if (ambush.unitsLost > 0) {
        unitsLost = ambush.unitsLost;
        s = { ...s, resources: { ...s.resources, [route.resourceId]: Math.max(0, (s.resources[route.resourceId] ?? 0) - ambush.unitsLost) } };
        const valueLost = ambush.reports.reduce((sum, report) => sum + report.valueLost, 0);
        route.pirateLossTotal = (route.pirateLossTotal ?? 0) + valueLost;
        route.inTransit -= ambush.unitsLost;
        const paidBack = Math.round(valueLost * treeValue(s, 'insured'));
        if (paidBack > 0) {
          s = payIsk(s, 'trade', paidBack, tags);
          route.buyCostForTransit = Math.max(0, route.buyCostForTransit - paidBack);
        }
        if (route.inTransit <= 0) {
          s = noteRun(s, finishedRun(route, fleet.name, nowMs, 0, route.buyCostForTransit, 0, unitsLost));
          route = { ...route, inTransit: 0, lastRunProfit: -route.buyCostForTransit, buyCostForTransit: 0, totalRunsCompleted: route.totalRunsCompleted + 1 };
        }
      }
      newRoutes[i] = route;
      routesChanged = true;
    }

    if (route.inTransit === 0 && fleetSystem !== route.fromSystemId) {
      const afterMove = issueFleetGroupOrder(s, route.fleetId, route.fromSystemId, 'shortest', false, nowMs);
      if (afterMove) { s = afterMove; moved = true; }
      continue;
    }

    if (route.inTransit > 0 && fleetSystem !== route.toSystemId) {
      const afterMove = issueFleetGroupOrder(s, route.fleetId, route.toSystemId, 'shortest', false, nowMs);
      if (afterMove) { s = afterMove; moved = true; }
      continue;
    }

    if (fleetSystem === route.fromSystemId && route.inTransit === 0) {
      const forecast = forecastRouteRun(s, route);
      if (route.legs && route.legs.length > 1 && route.autoPause !== false && (!forecast || forecast.health === 'losing') && route.legs.some((leg, index) => index !== (route.legIndex ?? 0) && forecastRouteRun(s, { ...route, ...leg })?.health === 'healthy')) {
        newRoutes[i] = withNextLeg(route);
        routesChanged = true;
        continue;
      }
      if (forecast && forecast.health === 'losing' && route.autoPause !== false) {
        newRoutes[i] = { ...route, enabled: false, pausedForLoss: true, healthySince: null, health: 'losing' };
        routesChanged = true;
        continue;
      }
      if (forecast && forecast.health !== route.health) {
        route = { ...route, health: forecast.health };
        newRoutes[i] = route;
        routesChanged = true;
      }
    }

    if (fleetSystem === route.fromSystemId && route.inTransit === 0 && route.pickFromPost) {
      const post = stashPostAt(s, route.fromSystemId);
      if (!post) continue;
      const units = Math.min(
        route.amountPerRun,
        unitsThatFit(computeFleetCargoCapacity(fleet, s.systems.fleet.ships, cargoSkillsOf(s)), route.resourceId),
        Math.floor(postStash(post, route.resourceId).units),
      );
      if (units <= 0) continue;
      const afterOrder = issueFleetGroupOrder(s, route.fleetId, route.toSystemId, 'shortest', false, nowMs);
      if (!afterOrder) continue;
      const taken = moveStash(afterOrder, route.fromSystemId, route.resourceId, -units);
      s = { ...taken.state, resources: { ...taken.state.resources, [route.resourceId]: (taken.state.resources[route.resourceId] ?? 0) + units } };
      newRoutes[i] = { ...route, inTransit: units, buyCostForTransit: taken.cost, runStartedAt: nowMs, ladenPath: ladenPathOf(afterOrder, route.fleetId) };
      routesChanged = true;
      continue;
    }

    if (fleetSystem === route.fromSystemId && route.inTransit === 0 && route.mode === 'export') {
      const units = Math.min(
        route.amountPerRun,
        unitsThatFit(computeFleetCargoCapacity(fleet, s.systems.fleet.ships, cargoSkillsOf(s)), route.resourceId),
        Math.floor(sellableUnits(s, route.resourceId)),
      );
      if (units <= 0) continue;
      const afterOrder = issueFleetGroupOrder(s, route.fleetId, route.toSystemId, 'shortest', false, nowMs);
      if (!afterOrder) continue;
      const valueAtHome = marketTradeValue(s, route.resourceId, route.fromSystemId, units);
      s = afterOrder;
      newRoutes[i] = { ...route, inTransit: units, buyCostForTransit: valueAtHome, runStartedAt: nowMs, ladenPath: ladenPathOf(afterOrder, route.fleetId) };
      routesChanged = true;
      continue;
    }

    // ── Buy phase ────────────────────────────────────────────────────────────
    if (fleetSystem === route.fromSystemId && route.inTransit === 0) {
      const buyPricePerUnit = getLocalPrice(s, route.resourceId, route.fromSystemId);
      if (buyPricePerUnit === 0) continue;

      const units = affordableUnits(s, route.resourceId, route.fromSystemId, Math.min(
        route.amountPerRun,
        unitsThatFit(computeFleetCargoCapacity(fleet, s.systems.fleet.ships, cargoSkillsOf(s)), route.resourceId),
        Math.floor(availableStock(s, route.resourceId, route.fromSystemId)),
      ));
      if (units <= 0) continue;

      const totalCost = marketTradeValue(s, route.resourceId, route.fromSystemId, -units);

      // Issue fleet movement order first — bail if no route exists
      const afterOrder = issueFleetGroupOrder(s, route.fleetId, route.toSystemId, 'shortest', false, nowMs);
      if (!afterOrder) continue;

      s = {
        ...noteIsk(afterOrder, 'cargo', -totalCost, { ...tags, systemId: route.fromSystemId }),
        resources: {
          ...afterOrder.resources,
          credits: (afterOrder.resources['credits'] ?? 0) - totalCost,
          [route.resourceId]:
            (afterOrder.resources[route.resourceId] ?? 0) + units,
        },
        galaxy: recordMarketTrade(afterOrder, route.resourceId, route.fromSystemId, -units),
      };

      newRoutes[i] = { ...route, inTransit: units, buyCostForTransit: totalCost, runStartedAt: nowMs, ladenPath: ladenPathOf(afterOrder, route.fleetId) };
      routesChanged = true;
      continue;
    }

    if (fleetSystem === route.toSystemId && route.inTransit > 0 && route.dropAtPost) {
      const post = stashPostAt(s, route.toSystemId);
      if (!post) continue;
      const available = Math.min(route.inTransit, Math.floor(s.resources[route.resourceId] ?? 0));
      const units = Math.min(available, postStashRoom(post, route.resourceId));
      if (available > 0 && units <= 0) continue;
      const cost = available > 0 ? route.buyCostForTransit * (units / route.inTransit) : 0;
      const stored = moveStash(s, route.toSystemId, route.resourceId, units, cost);
      s = { ...stored.state, resources: { ...stored.state.resources, [route.resourceId]: Math.max(0, (stored.state.resources[route.resourceId] ?? 0) - units) } };
      const left = available - units;
      if (left > 0) {
        newRoutes[i] = { ...route, inTransit: left, buyCostForTransit: route.buyCostForTransit - cost };
        routesChanged = true;
        continue;
      }
      if (units > 0) s = noteRun(s, finishedRun(route, fleet.name, nowMs, units, cost, null, unitsLost));
      newRoutes[i] = { ...route, inTransit: 0, buyCostForTransit: 0, totalRunsCompleted: route.totalRunsCompleted + (units > 0 ? 1 : 0) };
      routesChanged = true;
      const afterReturn = issueFleetGroupOrder(s, route.fleetId, route.fromSystemId, 'shortest', false, nowMs);
      if (afterReturn) s = afterReturn;
      continue;
    }

    if (fleetSystem === route.toSystemId && route.inTransit > 0 && route.mode === 'import') {
      const costAtHome = marketTradeValue(s, route.resourceId, route.toSystemId, -route.inTransit);
      s = noteRun(s, finishedRun(route, fleet.name, nowMs, route.inTransit, route.buyCostForTransit, costAtHome, unitsLost));
      newRoutes[i] = {
        ...route,
        inTransit: 0,
        buyCostForTransit: 0,
        lastRunProfit: costAtHome - route.buyCostForTransit,
        totalRunsCompleted: route.totalRunsCompleted + 1,
      };
      route = withNextLeg(newRoutes[i]);
      newRoutes[i] = route;
      routesChanged = true;
      const afterReturn = issueFleetGroupOrder(s, route.fleetId, route.fromSystemId, 'shortest', false, nowMs);
      if (afterReturn) s = afterReturn;
      continue;
    }

    // ── Sell phase ───────────────────────────────────────────────────────────
    if (fleetSystem === route.toSystemId && route.inTransit > 0) {
      const available = s.resources[route.resourceId] ?? 0;
      const toSell    = Math.min(route.inTransit, available);

      // Cargo may have been auto-sold while in transit — send fleet back anyway
      if (toSell > 0) {
        const contract         = contractById(s, route.contractId);
        const handed           = contract ? handOver(s, contract, toSell, tags) : null;
        const forMarket        = toSell - (handed?.units ?? 0);
        const proportionSold   = toSell / route.inTransit;
        const costBasis        = route.buyCostForTransit * proportionSold;
        const paidForGoods     = forMarket > 0 ? marketTradeValue(s, route.resourceId, route.toSystemId, forMarket) : 0;
        const marketRevenue    = paidForGoods + (contract ? 0 : runExtra(s, route, paidForGoods, costBasis));
        const grossRevenue     = (handed?.pay ?? 0) + marketRevenue;
        const runProfit        = grossRevenue - costBasis;

        if (handed) s = handed.state;
        s = noteRun(s, finishedRun(route, fleet.name, nowMs, toSell, costBasis, grossRevenue, unitsLost));
        s = noteIsk(s, 'trade', marketRevenue, { ...tags, systemId: route.toSystemId, resourceId: route.resourceId });
        s = {
          ...s,
          resources: {
            ...s.resources,
            credits: (s.resources['credits'] ?? 0) + marketRevenue,
            [route.resourceId]: Math.max(0, available - toSell),
          },
          galaxy: forMarket > 0 ? recordMarketTrade(s, route.resourceId, route.toSystemId, forMarket) : s.galaxy,
        };
        s = countDesignSales(creditPartners(s, route.resourceId, route.toSystemId, forMarket), route.resourceId, forMarket);
        if (contract && handed) route = { ...route, amountPerRun: Math.max(1, unitsLeft(contract) - handed.units) };

        newRoutes[i] = {
          ...route,
          inTransit: 0,
          buyCostForTransit: 0,
          lastRunProfit: runProfit,
          totalRunsCompleted: route.totalRunsCompleted + 1,
        };
      } else {
        newRoutes[i] = { ...route, inTransit: 0, buyCostForTransit: 0 };
      }

      newRoutes[i] = withNextLeg(newRoutes[i]);
      route = newRoutes[i];
      routesChanged = true;

      // Dispatch back to fromSystem
      const afterReturn = issueFleetGroupOrder(s, route.fleetId, route.fromSystemId, 'shortest', false, nowMs);
      if (afterReturn) s = afterReturn;
    }
  }

  if (!routesChanged && !moved) return state;

  return {
    ...s,
    systems: {
      ...s.systems,
      fleet: { ...s.systems.fleet, tradeRoutes: ended.size > 0 ? newRoutes.filter(route => !ended.has(route.id)) : newRoutes },
    },
  };
}
