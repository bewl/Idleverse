import { closedToTrade, priceSpan } from '@/game/paths/charter.rules';
import { sellableUnits } from '@/game/paths/bound';
import { nextLineRun } from '@/game/paths/supplyLines';
import type { GameState, TradeRoute, TradeRouteHealth } from '@/types/game.types';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import type { StarSystem } from '@/types/galaxy.types';
import { systemById } from '@/game/galaxy/jumpGraph';
import { findRoute } from '@/game/galaxy/route.logic';
import { MARKET_GROUPS, isRouteGroup } from '@/game/selectors/market';
import { availableStock, localLean, getLocalPrice, getMarketProfile, industryOutputShare } from '@/game/systems/market/market.logic';
import { npcMarketShift } from '@/game/systems/market/npcTrade';
import { clampLocalPrice, stockPriceFactor } from '@/game/systems/market/marketStock';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import { postStash, postStashRoom, stashPostAt } from '@/game/systems/factions/posts';
import { BASE_SHIP_CARGO_M3 } from '@/game/balance/constants';
import { estimatePathSeconds } from '@/game/systems/fleet/fleet.orders';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { runBonuses } from '@/game/tree/traderRules';
import {
  BASE_FLEET_JUMP_RANGE_LY,
  computeFleetCargoCapacity,
  computeFleetJumpRange,
  getFleetTransitWarpMultiplier,
} from '@/game/systems/fleet/fleet.logic';

/** <summary>A price lean below this marks a system as a cheap place to buy.</summary> */
export const CHEAP_LEAN = 0.92;

/** <summary>A price lean above this marks a system as a good place to sell.</summary> */
export const PRICEY_LEAN = 1.08;

/** <summary>How a fleet travels: its longest single jump and its transit warp multiplier.</summary> */
export interface TravelProfile {
  jumpRangeLY: number;
  warpMultiplier: number;
}

/** <summary>The two markets a run joins: how much the buy system makes and the sell system uses, where their stock settles as a share of normal with local industry and NPC trade counted in, and what your other routes already move through them. A fixed price stands in for an end whose market the route does not touch, such as the corporation's own stock at HQ.</summary> */
export interface LaneMarket {
  basePrice: number;
  buyLean: number;
  sellLean: number;
  producesPerHour: number;
  usesPerHour: number;
  takenPerHour: number;
  addedPerHour: number;
  buyTargetShare: number;
  sellTargetShare: number;
  fixedBuyPrice?: number;
  fixedSellPrice?: number;
  /** <summary>How far prices swing from base where it buys; missing means the usual 40%.</summary> */
  buySpan?: number;
  /** <summary>How far prices swing from base where it sells; missing means the usual 40%.</summary> */
  sellSpan?: number;
  /** <summary>The share skills add to the run's profit, counted in what it sells for.</summary> */
  gain?: number;
}

/** <summary>The same run with its cargo kept at HQ for industry instead of sold there: it leaves HQ's market alone, so it can carry more.</summary> */
export interface ImportRun {
  amount: number;
  flowPerHour: number;
  market: LaneMarket;
  profitPerRun: number;
  iskPerHour: number;
}

/** <summary>One buy-here, sell-there run worth considering. Profit figures are for a route that keeps flying it: its buying thins the buy system's stock and its selling fills the sell system's, so margins settle below today's spread.</summary> */
export interface TradeOpportunity {
  resourceId: string;
  fromSystemId: string;
  toSystemId: string;
  path: string[];
  hops: number;
  buyPrice: number;
  sellPrice: number;
  marginPerUnit: number;
  steadyMarginPerUnit: number;
  amount: number;
  cargoUnits: number;
  market: LaneMarket;
  flowPerHour: number;
  firstRunProfit: number;
  profitPerRun: number;
  roundTripSeconds: number;
  iskPerHour: number;
  mode: 'trade' | 'export';
  importRun?: ImportRun;
}

/** <summary>A trade route drawn on the galaxy map.</summary> */
export interface TradeLane {
  routeId: string;
  path: string[];
  enabled: boolean;
  /** <summary>How the route's next run looked when last judged; missing before its first judgement.</summary> */
  health?: TradeRouteHealth;
}

/** <summary>What a trade route's fleet is doing right now.</summary> */
export type TradeRouteStatus = 'paused' | 'paused-loss' | 'no-fleet' | 'positioning' | 'hauling' | 'returning' | 'sold-out' | 'no-goods' | 'short-on-isk' | 'loading' | 'post-down' | 'storage-empty' | 'storage-full' | 'closed-region' | 'waiting-prices' | 'building';

/** <summary>The stock a market settles at, as a share of normal, with local industry and NPC trade counted in.</summary> */
export function settlingShare(state: GameState, resourceId: string, systemId: string): number {
  const profile = getMarketProfile(state, resourceId, systemId);
  return Math.max(0.1, industryOutputShare(state, resourceId, systemId, profile) + npcMarketShift(state, profile, systemId, resourceId).share);
}

const pathCache = new Map<string, string[] | null>();
const PATH_CACHE_LIMIT = 4000;

/** <summary>The shortest path between two systems at a jump range, remembered between calls; null when there is none.</summary> */
export function cachedPath(seed: number, systems: StarSystem[], fromId: string, toId: string, jumpRangeLY: number): string[] | null {
  const key = `${seed}|${jumpRangeLY}|${fromId}|${toId}`;
  const hit = pathCache.get(key);
  if (hit !== undefined) return hit;
  if (pathCache.size >= PATH_CACHE_LIMIT) pathCache.clear();
  const route = findRoute(systems, fromId, toId, jumpRangeLY);
  const path = route && route.hops > 0 ? route.path : null;
  pathCache.set(key, path);
  return path;
}

/** <summary>Every good that can be traded between systems: anything with a market price except hulls and research cores, in market order.</summary> */
export function tradeGoodIds(prices: Record<string, number>): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const group of MARKET_GROUPS) {
    if (!isRouteGroup(group.id)) continue;
    for (const id of group.ids) {
      if (seen.has(id) || (prices[id] ?? 0) <= 0) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/**
 * <summary>How a system's local price for a good compares with its base price.</summary>
 * <returns>The ratio of local to base price: below 1 is cheap, above 1 is pricey; 1 when the good has no price.</returns>
 */
export function priceLean(state: GameState, resourceId: string, systemId: string): number {
  const base = state.systems.market.prices[resourceId] ?? 0;
  if (base <= 0) return 1;
  return getLocalPrice(state, resourceId, systemId) / base;
}

/** <summary>The price lean of a good in every visited system, keyed by system id. Unvisited systems are left out because their prices are unknown.</summary> */
export function priceLeanBySystem(state: GameState, resourceId: string, systems: StarSystem[]): Record<string, number> {
  const leans: Record<string, number> = {};
  const visited = state.galaxy.visitedSystems ?? {};
  for (const system of systems) {
    if (visited[system.id]) leans[system.id] = priceLean(state, resourceId, system.id);
  }
  return leans;
}

function withGain(market: LaneMarket, buy: number, sell: number): number {
  return market.gain && sell > buy ? sell + (sell - buy) * market.gain : sell;
}

/**
 * <summary>The buy and sell prices a lane settles at while routes keep moving goods through it. Taking goods out keeps the buy system's stock below normal, by the share of its production taken; delivering keeps the sell system's above normal, by the share of its use supplied. The sell price counts in what skills add to the profit.</summary>
 * <param name="flowPerHour">Units per hour the route being judged would carry, on top of what other routes already move.</param>
 */
export function settledPrices(market: LaneMarket, flowPerHour: number): { buy: number; sell: number } {
  const taken = flowPerHour + market.takenPerHour;
  const added = flowPerHour + market.addedPerHour;
  const buyShare = market.buyTargetShare - taken / Math.max(1e-9, market.producesPerHour);
  const sellShare = market.sellTargetShare + added / Math.max(1e-9, market.usesPerHour);
  const buy = market.fixedBuyPrice ?? clampLocalPrice(market.basePrice, market.basePrice * market.buyLean * stockPriceFactor(buyShare), market.buySpan);
  const sell = market.fixedSellPrice ?? clampLocalPrice(market.basePrice, market.basePrice * market.sellLean * stockPriceFactor(sellShare), market.sellSpan);
  return { buy, sell: withGain(market, buy, sell) };
}

/**
 * <summary>The flow per hour that earns the most once both markets settle.</summary>
 * <param name="maxFlowPerHour">The most the route can carry per hour, from its hold, its marks and what the buy system makes.</param>
 * <returns>Units per hour; 0 when no flow makes money.</returns>
 */
export function bestFlowPerHour(market: LaneMarket, maxFlowPerHour: number): number {
  if (maxFlowPerHour <= 0) return 0;
  const earn = (flow: number) => {
    const { buy, sell } = settledPrices(market, flow);
    return flow * (sell - buy);
  };
  const steps = 32;
  let bestIndex = 0;
  let bestEarn = 0;
  for (let i = 1; i <= steps; i++) {
    const value = earn((maxFlowPerHour * i) / steps);
    if (value > bestEarn) { bestEarn = value; bestIndex = i; }
  }
  if (bestEarn <= 0) return 0;
  let low = (maxFlowPerHour * Math.max(0, bestIndex - 1)) / steps;
  let high = (maxFlowPerHour * Math.min(steps, bestIndex + 1)) / steps;
  for (let i = 0; i < 24; i++) {
    const a = low + (high - low) / 3;
    const b = high - (high - low) / 3;
    if (earn(a) < earn(b)) low = a; else high = b;
  }
  return (low + high) / 2;
}

/** <summary>Profit per run once both markets settle, for a chosen amount per run.</summary> */
export function settledRunProfit(opportunity: Pick<TradeOpportunity, 'market' | 'roundTripSeconds'>, amount: number): number {
  const { buy, sell } = settledPrices(opportunity.market, (amount * 3600) / Math.max(1, opportunity.roundTripSeconds));
  return (sell - buy) * amount;
}

/**
 * <summary>Units per hour each market already gives up to or takes from your enabled routes, keyed "system|good". A route about to change counts at its new run.</summary>
 * <param name="exceptFleetId">A fleet whose route is left out, or null.</param>
 */
export function routeFlows(state: GameState, systems: StarSystem[], exceptFleetId: string | null = null): Map<string, { taken: number; added: number }> {
  const flows = new Map<string, { taken: number; added: number }>();
  const bump = (key: string, field: 'taken' | 'added', amount: number) => {
    const entry = flows.get(key) ?? { taken: 0, added: 0 };
    entry[field] += amount;
    flows.set(key, entry);
  };
  for (const current of state.systems.fleet.tradeRoutes ?? []) {
    if (!current.enabled || current.fleetId === exceptFleetId) continue;
    const route = current.nextRun ? { ...current, ...current.nextRun } : current;
    const profile = travelProfile(state, route.fleetId);
    const path = cachedPath(state.galaxy.seed, systems, route.fromSystemId, route.toSystemId, profile.jumpRangeLY);
    if (!path) continue;
    const roundTripSeconds = Math.max(1, 2 * estimatePathSeconds(state, path, profile.warpMultiplier, systems));
    const flow = (route.amountPerRun * 3600) / roundTripSeconds;
    if (route.mode !== 'export' && !route.pickFromPost) bump(`${route.fromSystemId}|${route.resourceId}`, 'taken', flow);
    if (route.mode !== 'import' && !route.dropAtPost) bump(`${route.toSystemId}|${route.resourceId}`, 'added', flow);
  }
  return flows;
}

/** <summary>How a fleet travels; a fleet that does not exist travels at the base jump range with no warp bonus.</summary> */
export function travelProfile(state: GameState, fleetId: string | null): TravelProfile {
  const fleet = fleetId ? state.systems.fleet.fleets[fleetId] : undefined;
  if (!fleet) return { jumpRangeLY: BASE_FLEET_JUMP_RANGE_LY, warpMultiplier: 1 };
  return {
    jumpRangeLY: Math.max(fleet.maxJumpRangeLY, computeFleetJumpRange(state, fleet.shipIds)),
    warpMultiplier: getFleetTransitWarpMultiplier(state, fleet.shipIds, fleet, true),
  };
}

/**
 * <summary>The most profitable runs from one system to the other visited systems, ranked by the marks per hour a route earns once both markets settle. Each run is sized for the flow that earns the most, within what the buy system makes, the hold and the marks on hand, and counts what your other routes already move through the same markets.</summary>
 * <param name="fleetId">The fleet whose range, speed and hold set the runs, or null for one base ship with no bonuses.</param>
 * <param name="limit">How many runs to return.</param>
 * <param name="only">Limits the search to one destination, or to some goods. With a destination, runs that only pay when the cargo is kept at HQ are included too.</param>
 * <returns>Runs that still make money once prices settle, best first; empty when none do.</returns>
 */
export function tradeOpportunities(
  state: GameState,
  fromSystemId: string,
  fleetId: string | null,
  systems: StarSystem[],
  limit = 6,
  only: { toSystemId?: string; goodIds?: ReadonlySet<string> } = {},
): TradeOpportunity[] {
  const visited = state.galaxy.visitedSystems ?? {};
  const target = only.toSystemId ? systemById(systems, only.toSystemId) : undefined;
  const destinations = (only.toSystemId ? target ? [target] : [] : systems).filter(system => system.id !== fromSystemId && visited[system.id]);
  if (destinations.length === 0) return [];

  const profile = travelProfile(state, fleetId);
  const fleet = fleetId ? state.systems.fleet.fleets[fleetId] : undefined;
  const capacity = fleet ? computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state)) : BASE_SHIP_CARGO_M3;
  const credits = state.resources['credits'] ?? 0;
  const prices = state.systems.market.prices;

  const flows = routeFlows(state, systems, fleetId);
  const bonusOf = runBonuses(state, fleetId);
  const seed = state.galaxy.seed;
  const hqSystemId = state.systems.factions.homeStationSystemId;

  const goods = tradeGoodIds(prices)
    .filter(resourceId => !only.goodIds || only.goodIds.has(resourceId))
    .map(resourceId => ({
      resourceId,
      basePrice: prices[resourceId] ?? 0,
      buyPrice: getLocalPrice(state, resourceId, fromSystemId),
      buyLean: localLean(state, fromSystemId, resourceId),
      producesPerHour: getMarketProfile(state, resourceId, fromSystemId).producesPerHour,
      stock: availableStock(state, resourceId, fromSystemId),
      buyTargetShare: settlingShare(state, resourceId, fromSystemId),
      takenPerHour: flows.get(`${fromSystemId}|${resourceId}`)?.taken ?? 0,
      cargoUnits: unitsThatFit(capacity, resourceId),
    }))
    .filter(good => good.buyPrice > 0 && good.cargoUnits > 0 && good.stock >= 1);

  const runs: TradeOpportunity[] = [];
  const best: number[] = [];
  for (const destination of destinations) {
    const path = cachedPath(seed, systems, fromSystemId, destination.id, profile.jumpRangeLY);
    if (!path) continue;
    const roundTripSeconds = Math.max(1, 2 * estimatePathSeconds(state, path, profile.warpMultiplier, systems));
    const perHour = 3600 / roundTripSeconds;
    for (const good of goods) {
      const sellPrice = getLocalPrice(state, good.resourceId, destination.id);
      if (sellPrice <= good.buyPrice) continue;
      const market: LaneMarket = {
        basePrice: good.basePrice,
        buyLean: good.buyLean,
        sellLean: localLean(state, destination.id, good.resourceId),
        buySpan: priceSpan(state, fromSystemId),
        sellSpan: priceSpan(state, destination.id),
        producesPerHour: good.producesPerHour,
        usesPerHour: getMarketProfile(state, good.resourceId, destination.id).usesPerHour,
        takenPerHour: good.takenPerHour,
        addedPerHour: flows.get(`${destination.id}|${good.resourceId}`)?.added ?? 0,
        buyTargetShare: good.buyTargetShare,
        sellTargetShare: settlingShare(state, good.resourceId, destination.id),
        gain: bonusOf({ resourceId: good.resourceId, fromSystemId, toSystemId: destination.id }),
      };
      const maxFlow = Math.min(
        good.producesPerHour * (good.buyTargetShare - 0.05) - good.takenPerHour,
        good.cargoUnits * perHour,
        Math.floor(credits / good.buyPrice) * perHour,
      );
      if (only.toSystemId === undefined && best.length >= limit && destination.id !== hqSystemId) {
        const untouched = settledPrices(market, 0);
        const mostFlow = Math.min(maxFlow + perHour, good.cargoUnits * perHour);
        if (mostFlow * (untouched.sell - untouched.buy) <= best[best.length - 1]) continue;
      }
      const sizeFor = (lane: LaneMarket) => Math.min(good.cargoUnits, Math.floor(good.stock), Math.round(bestFlowPerHour(lane, maxFlow) / perHour));
      let importRun: ImportRun | undefined;
      if (destination.id === hqSystemId) {
        const kept: LaneMarket = { ...market, fixedSellPrice: sellPrice, gain: 0 };
        const keptAmount = sizeFor(kept);
        if (keptAmount > 0) {
          const keptProfit = (sellPrice - settledPrices(kept, keptAmount * perHour).buy) * keptAmount;
          importRun = { amount: keptAmount, flowPerHour: keptAmount * perHour, market: kept, profitPerRun: keptProfit, iskPerHour: keptProfit * perHour };
        }
      }
      const amount = sizeFor(market);
      const flowPerHour = amount * perHour;
      const settled = settledPrices(market, flowPerHour);
      const steady = amount > 0 ? settled.sell - settled.buy : 0;
      if ((amount <= 0 || steady <= 0) && !importRun) continue;
      best.push(steady * amount * perHour);
      best.sort((x, y) => y - x);
      best.length = Math.min(best.length, limit);
      runs.push({
        resourceId: good.resourceId,
        fromSystemId,
        toSystemId: destination.id,
        path,
        hops: path.length - 1,
        buyPrice: good.buyPrice,
        sellPrice,
        marginPerUnit: withGain(market, good.buyPrice, sellPrice) - good.buyPrice,
        steadyMarginPerUnit: steady,
        amount,
        cargoUnits: good.cargoUnits,
        market,
        flowPerHour,
        firstRunProfit: (withGain(market, good.buyPrice, sellPrice) - good.buyPrice) * amount,
        profitPerRun: steady * amount,
        roundTripSeconds,
        iskPerHour: steady * amount * perHour,
        mode: 'trade',
        importRun,
      });
    }
  }

  return runs
    .filter(run => run.iskPerHour > 0 || only.toSystemId !== undefined)
    .sort((a, b) => b.iskPerHour - a.iskPerHour)
    .slice(0, limit);
}

/**
 * <summary>The best places to sell goods the corporation holds at HQ, ranked by the marks per hour a route earns over selling them at HQ, once the sell system's market settles.</summary>
 * <param name="fleetId">The fleet whose range, speed and hold set the runs, or null for one base ship with no bonuses.</param>
 * <returns>Export runs, best first; empty when the corporation has no HQ, holds nothing tradeable, or nothing sells for more elsewhere.</returns>
 */
export function exportOpportunities(state: GameState, fleetId: string | null, systems: StarSystem[], limit = 4): TradeOpportunity[] {
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!hqSystemId) return [];
  const visited = state.galaxy.visitedSystems ?? {};
  const destinations = systems.filter(system => system.id !== hqSystemId && visited[system.id]);
  if (destinations.length === 0) return [];
  const profile = travelProfile(state, fleetId);
  const fleet = fleetId ? state.systems.fleet.fleets[fleetId] : undefined;
  const capacity = fleet ? computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state)) : BASE_SHIP_CARGO_M3;
  const prices = state.systems.market.prices;
  const flows = routeFlows(state, systems, fleetId);
  const bonusOf = runBonuses(state, fleetId);
  const seed = state.galaxy.seed;

  const goods = tradeGoodIds(prices)
    .map(resourceId => ({
      resourceId,
      held: Math.floor(state.resources[resourceId] ?? 0),
      homePrice: getLocalPrice(state, resourceId, hqSystemId),
      cargoUnits: unitsThatFit(capacity, resourceId),
    }))
    .filter(good => good.held >= 1 && good.homePrice > 0 && good.cargoUnits > 0);

  const runs: TradeOpportunity[] = [];
  for (const destination of destinations) {
    const path = cachedPath(seed, systems, hqSystemId, destination.id, profile.jumpRangeLY);
    if (!path) continue;
    const roundTripSeconds = Math.max(1, 2 * estimatePathSeconds(state, path, profile.warpMultiplier, systems));
    const perHour = 3600 / roundTripSeconds;
    for (const good of goods) {
      const sellPrice = getLocalPrice(state, good.resourceId, destination.id);
      if (sellPrice <= good.homePrice) continue;
      const market: LaneMarket = {
        basePrice: prices[good.resourceId] ?? 0,
        buyLean: 1,
        sellLean: localLean(state, destination.id, good.resourceId),
        sellSpan: priceSpan(state, destination.id),
        producesPerHour: 1,
        usesPerHour: getMarketProfile(state, good.resourceId, destination.id).usesPerHour,
        takenPerHour: 0,
        addedPerHour: flows.get(`${destination.id}|${good.resourceId}`)?.added ?? 0,
        buyTargetShare: 1,
        sellTargetShare: settlingShare(state, good.resourceId, destination.id),
        fixedBuyPrice: good.homePrice,
        gain: bonusOf({ resourceId: good.resourceId, fromSystemId: hqSystemId, toSystemId: destination.id }),
      };
      const amount = Math.min(good.cargoUnits, good.held, Math.round(bestFlowPerHour(market, good.cargoUnits * perHour) / perHour));
      if (amount <= 0) continue;
      const settled = settledPrices(market, amount * perHour);
      const steady = settled.sell - good.homePrice;
      if (steady <= 0) continue;
      runs.push({
        resourceId: good.resourceId,
        fromSystemId: hqSystemId,
        toSystemId: destination.id,
        path,
        hops: path.length - 1,
        buyPrice: good.homePrice,
        sellPrice,
        marginPerUnit: withGain(market, good.homePrice, sellPrice) - good.homePrice,
        steadyMarginPerUnit: steady,
        amount,
        cargoUnits: good.cargoUnits,
        market,
        flowPerHour: amount * perHour,
        firstRunProfit: (withGain(market, good.homePrice, sellPrice) - good.homePrice) * amount,
        profitPerRun: steady * amount,
        roundTripSeconds,
        iskPerHour: steady * amount * perHour,
        mode: 'export',
      });
    }
  }

  return runs.sort((a, b) => b.iskPerHour - a.iskPerHour).slice(0, limit);
}

/** <summary>Goods the corporation's queued manufacturing jobs still consume at HQ.</summary> */
export function goodsNeededAtHq(state: GameState): Set<string> {
  const needed = new Set<string>();
  for (const job of state.systems.manufacturing.queue ?? []) {
    const recipe = MANUFACTURING_RECIPES[job.recipeId];
    if (!recipe) continue;
    for (const inputId of Object.keys(recipe.inputs)) needed.add(inputId);
  }
  return needed;
}

/**
 * <summary>The cheapest places to buy what the corporation's queued manufacturing jobs need and bring it home, ranked by the marks per hour a route saves over buying the same goods at HQ once the buy market settles.</summary>
 * <returns>Import runs, best first; empty at HQ itself or when no queued job needs anything.</returns>
 */
export function importOpportunities(state: GameState, fromSystemId: string, fleetId: string | null, systems: StarSystem[], limit = 3): TradeOpportunity[] {
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!hqSystemId || hqSystemId === fromSystemId) return [];
  const goodIds = goodsNeededAtHq(state);
  if (goodIds.size === 0) return [];
  return tradeOpportunities(state, fromSystemId, fleetId, systems, 400, { toSystemId: hqSystemId, goodIds })
    .filter(run => run.importRun)
    .sort((a, b) => (b.importRun?.iskPerHour ?? 0) - (a.importRun?.iskPerHour ?? 0))
    .slice(0, limit);
}

/** <summary>A stable key for one trade run: its kind, its good and where it sells.</summary> */
export function opportunityKey(opportunity: Pick<TradeOpportunity, 'resourceId' | 'toSystemId'> & { mode?: TradeOpportunity['mode'] }): string {
  return `${opportunity.mode ?? 'trade'}|${opportunity.resourceId}|${opportunity.toSystemId}`;
}

/** <summary>The path each trade route flies, for drawing on the map. Routes with no reachable path are left out.</summary> */
export function tradeLanes(state: GameState, systems: StarSystem[]): TradeLane[] {
  const lanes: TradeLane[] = [];
  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    const profile = travelProfile(state, route.fleetId);
    const path = cachedPath(state.galaxy.seed, systems, route.fromSystemId, route.toSystemId, profile.jumpRangeLY);
    if (path) lanes.push({ routeId: route.id, path, enabled: route.enabled, health: route.health });
  }
  return lanes;
}

/** <summary>What a trade route's fleet is doing right now.</summary> */
export function tradeRouteStatus(state: GameState, route: TradeRoute): TradeRouteStatus {
  if (!route.enabled) return route.pausedForLoss ? 'paused-loss' : 'paused';
  const fleet = state.systems.fleet.fleets[route.fleetId];
  if (!fleet) return 'no-fleet';
  if (route.inTransit === 0 && (closedToTrade(state, route.fromSystemId) || closedToTrade(state, route.toSystemId))) return 'closed-region';
  if ((route.pickFromPost && !stashPostAt(state, route.fromSystemId)) || (route.dropAtPost && !stashPostAt(state, route.toSystemId))) return 'post-down';
  if (route.inTransit > 0) {
    const sink = route.dropAtPost && !fleet.fleetOrder && fleet.currentSystemId === route.toSystemId ? stashPostAt(state, route.toSystemId) : null;
    return sink && postStashRoom(sink, route.resourceId) < 1 ? 'storage-full' : 'hauling';
  }
  if (route.recipeId && !fleet.fleetOrder && nextLineRun(state, route, route.plannedAt ?? 0).idle) return route.waitsForPrices ? 'waiting-prices' : 'building';
  if (fleet.fleetOrder) return route.totalRunsCompleted > 0 ? 'returning' : 'positioning';
  if (fleet.currentSystemId !== route.fromSystemId) return 'positioning';
  if (route.pickFromPost) return postStash(stashPostAt(state, route.fromSystemId), route.resourceId).units >= 1 ? 'loading' : 'storage-empty';
  if (route.mode === 'export') return sellableUnits(state, route.resourceId) >= 1 ? 'loading' : 'no-goods';
  const stock = Math.floor(availableStock(state, route.resourceId, route.fromSystemId));
  if (stock < 1) return 'sold-out';
  return (state.resources['credits'] ?? 0) < getLocalPrice(state, route.resourceId, route.fromSystemId) ? 'short-on-isk' : 'loading';
}

/**
 * <summary>A trade route's earnings rate, from its last completed run and its round-trip time.</summary>
 * <returns>marks per hour, or null before the route has completed a run or when it has no reachable path.</returns>
 */
export function tradeRouteIskPerHour(state: GameState, route: TradeRoute, systems: StarSystem[]): number | null {
  if (route.lastRunProfit === null) return null;
  const profile = travelProfile(state, route.fleetId);
  const path = cachedPath(state.galaxy.seed, systems, route.fromSystemId, route.toSystemId, profile.jumpRangeLY);
  if (!path) return null;
  const roundTripSeconds = Math.max(1, 2 * estimatePathSeconds(state, path, profile.warpMultiplier, systems));
  return (route.lastRunProfit * 3600) / roundTripSeconds;
}
