import type { GameState, TradeRoute } from '@/types/game.types';
import type { GalaxyState, SystemSecurity } from '@/types/galaxy.types';
import type { RouteSecurityFilter } from '@/types/faction.types';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { findRoute, type RouteResult } from '@/game/galaxy/route.logic';
import { FLEET_ORDER_JUMP_RANGE_LY, issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { getCorpHqBonusFromState } from '@/game/systems/factions/faction.logic';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import {
  PRICE_CAP_FACTOR,
  PRICE_FLOOR_FACTOR,
  clampLocalPrice,
  forgetSettledStock,
  marketProfile,
  recordStockTrade,
  roundToCents,
  stockAt,
  stockPriceFactor,
  type MarketProfile,
} from '@/game/systems/market/marketStock';

// ─── Result type ────────────────────────────────────────────────────────────

export interface MarketTickResult {
  /** ISK credits to add from auto-sells. */
  iskGained: number;
  /** Resources sold (quantities consumed from inventory). */
  resourcesSold: Record<string, number>;
  /** Updated lifetime-sold totals. */
  newLifetimeSold: Record<string, number>;
}

export interface RemotePurchaseQuote {
  unitPrice: number;
  baseCost: number;
  deliveryRate: number;
  deliverySurcharge: number;
  totalCost: number;
  route: RouteResult | null;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Effective NPC sell price for one unit of a resource, after all trade skill bonuses.
 * Formula: base × (1 + sell-price-bonus + broker-fee-reduction + sales-tax-reduction)
 * All three trade skills contribute additively to the "total price multiplier."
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
  return roundToCents(base * sellBonusMultiplier(state));
}

function sellBonusMultiplier(state: GameState): number {
  const tradeBonus =
    (state.modifiers['sell-price-bonus']     ?? 0) +
    (state.modifiers['broker-fee-reduction'] ?? 0) +
    (state.modifiers['sales-tax-reduction']  ?? 0);
  const hqSellBonus = getCorpHqBonusFromState(state)?.marketSellPriceBonus ?? 0;
  return 1 + tradeBonus + hqSellBonus;
}

/** <summary>Total ISK gained from selling `amount` units of `resourceId` at a system, after trade skill bonuses. Each unit sold adds to the local stock, so a large sale earns less per unit as it goes.</summary> */
export function calculateSellValue(
  state: GameState,
  resourceId: string,
  amount: number,
  systemId = state.galaxy.currentSystemId,
): number {
  return Math.floor(marketTradeValue(state, resourceId, systemId, amount) * sellBonusMultiplier(state));
}

/** Returns the combined trade modifier multiplier for display (the ×N factor on top of base price). */
export function getTradeBonusMultiplier(state: GameState): number {
  const tradeBonus =
    (state.modifiers['sell-price-bonus']     ?? 0) +
    (state.modifiers['broker-fee-reduction'] ?? 0) +
    (state.modifiers['sales-tax-reduction']  ?? 0);
  return 1 + tradeBonus;
}

// ─── Main tick ───────────────────────────────────────────────────────────────

export function tickMarket(state: GameState, _deltaSeconds: number): MarketTickResult {
  let iskGained = 0;
  const resourcesSold:   Record<string, number> = {};
  const newLifetimeSold: Record<string, number> = { ...(state.systems.market.lifetimeSold ?? {}) };

  const autoSell = state.systems.market.autoSell ?? {};

  for (const [resourceId, settings] of Object.entries(autoSell)) {
    if (!settings.enabled) continue;
    const have      = state.resources[resourceId] ?? 0;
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

const PRICE_WAVES = [
  { cycles: 1.0, weight: 0.5 },
  { cycles: 2.0, weight: 0.3 },
  { cycles: 3.5, weight: 0.2 },
] as const;
const REGIONAL_SWING = 0.14;
const LOCAL_JITTER = 0.03;
const SECURITY_PREMIUM: Record<SystemSecurity, number> = { highsec: 0, lowsec: 0.04, nullsec: 0.1 };

function hashUnit(...parts: Array<string | number>): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ 0x2f, 0xbf58476d) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 15), 0x94d049bb) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 0x100000000;
}

/**
 * <summary>A system's standing price lean for a good: what it pays with normal stock on its shelves. Leans drift smoothly across the galaxy in broad regional waves, so neighbours price a good alike and distant regions differ; a small local jitter keeps neighbours from matching exactly, and riskier space pays a premium. The regional part, getRoleLean, decides whether the system makes or uses the good; the premium only raises what it pays.</summary>
 * <returns>Roughly 0.83 to 1.27; stable for a galaxy seed.</returns>
 */
export function getDemandMultiplier(
  galaxySeed: number,
  systemId:   string,
  resourceId: string,
): number {
  const system = getSystemById(galaxySeed, systemId);
  return getRoleLean(galaxySeed, systemId, resourceId) + SECURITY_PREMIUM[system.security];
}

/**
 * <summary>The regional part of a system's price lean for a good, without the premium riskier space pays. It decides the system's role: below 1 it makes more of the good than it uses, above 1 it uses more than it makes.</summary>
 * <returns>Roughly 0.83 to 1.17; stable for a galaxy seed.</returns>
 */
export function getRoleLean(
  galaxySeed: number,
  systemId:   string,
  resourceId: string,
): number {
  const system = getSystemById(galaxySeed, systemId);
  let field = 0;
  PRICE_WAVES.forEach((wave, index) => {
    const angle = hashUnit(galaxySeed, resourceId, 'angle', index) * Math.PI * 2;
    const phase = hashUnit(galaxySeed, resourceId, 'phase', index) * Math.PI * 2;
    const along = system.x * Math.cos(angle) + system.y * Math.sin(angle);
    field += wave.weight * Math.sin(along * wave.cycles * Math.PI * 2 + phase);
  });
  const jitter = hashUnit(galaxySeed, systemId, resourceId) * 2 - 1;
  return 1 + REGIONAL_SWING * field + LOCAL_JITTER * jitter;
}

/** <summary>A system's market for a good in the current game: what it makes and uses each hour and the stock it holds when left alone.</summary> */
export function getMarketProfile(state: GameState, resourceId: string, systemId: string): MarketProfile {
  const base = state.systems.market.prices[resourceId] ?? 0;
  const lean = base > 0 ? getRoleLean(state.galaxy.seed, systemId, resourceId) : 1;
  return marketProfile(state.galaxy.seed, systemId, resourceId, base, lean);
}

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
 * <returns>Between 0.4 and 1.8; 1 when no input has been traded there.</returns>
 */
export function industryOutputShare(state: GameState, resourceId: string, systemId: string, profile: MarketProfile = getMarketProfile(state, resourceId, systemId)): number {
  const inputs = industryInputs(resourceId);
  if (inputs.length === 0) return 1;
  const recorded = state.galaxy.marketStock?.[systemId];
  if (!recorded || !inputs.some(input => recorded[input.resourceId])) return 1;
  let weighted = 0;
  let weights = 0;
  for (const input of inputs) {
    const weight = input.amount * (state.systems.market.prices[input.resourceId] ?? 0);
    if (weight <= 0) continue;
    const inputProfile = getMarketProfile(state, input.resourceId, systemId);
    const share = inputProfile.normalStock > 0
      ? stockAt(inputProfile, recorded[input.resourceId], state.lastUpdatedAt) / inputProfile.normalStock
      : 1;
    weighted += weight * Math.max(0, Math.min(2, share));
    weights += weight;
  }
  if (weights <= 0) return 1;
  const throughput = profile.producesPerHour + profile.usesPerHour;
  const makesShare = throughput > 0 ? profile.producesPerHour / throughput : 0;
  const share = 1 + INDUSTRY_RESPONSE * makesShare * (weighted / weights - 1);
  return Math.max(INDUSTRY_SHARE_MIN, Math.min(INDUSTRY_SHARE_MAX, share));
}

function marketNow(state: GameState, resourceId: string, systemId: string): { profile: MarketProfile; target: number; units: number } {
  const profile = getMarketProfile(state, resourceId, systemId);
  const target = profile.normalStock * industryOutputShare(state, resourceId, systemId, profile);
  const units = stockAt(profile, state.galaxy.marketStock?.[systemId]?.[resourceId], state.lastUpdatedAt, target);
  return { profile, target, units };
}

/**
 * <summary>What a trade on a system's market is worth at local prices, before skill bonuses. The price moves with every unit as the trade changes the stock, so large trades average a worse price.</summary>
 * <param name="unitsDelta">Units sold into the market; negative when buying from it.</param>
 * <returns>Whole ISK, always positive: the proceeds of a sale or the cost of a purchase.</returns>
 */
export function marketTradeValue(state: GameState, resourceId: string, systemId: string, unitsDelta: number): number {
  const base = state.systems.market.prices[resourceId] ?? 0;
  if (base === 0 || unitsDelta === 0) return 0;
  const lean = getDemandMultiplier(state.galaxy.seed, systemId, resourceId);
  const { profile, units } = marketNow(state, resourceId, systemId);
  const normal = Math.max(1, profile.normalStock);
  const steps = 16;
  let total = 0;
  for (let step = 0; step < steps; step++) {
    const stock = Math.max(0, units + (unitsDelta * (step + 0.5)) / steps);
    const raw = base * lean * stockPriceFactor(stock / normal);
    total += Math.max(base * PRICE_FLOOR_FACTOR, Math.min(base * PRICE_CAP_FACTOR, raw));
  }
  return Math.floor((total / steps) * Math.abs(unitsDelta));
}

/** <summary>Units of a good on a system's market at the state's game time.</summary> */
export function availableStock(state: GameState, resourceId: string, systemId: string): number {
  return marketNow(state, resourceId, systemId).units;
}

/**
 * <summary>Local market price at a system: the standing lean, raised when stock runs short and lowered when it piles up, kept within 60% to 140% of base.</summary>
 * <returns>Whole ISK; 0 for a good with no base price.</returns>
 */
export function getLocalPrice(
  state:      GameState,
  resourceId: string,
  systemId:   string,
): number {
  const base = state.systems.market.prices[resourceId] ?? 0;
  if (base === 0) return 0;
  const lean = getDemandMultiplier(state.galaxy.seed, systemId, resourceId);
  const { profile, units } = marketNow(state, resourceId, systemId);
  return clampLocalPrice(base, base * lean * stockPriceFactor(units / Math.max(1, profile.normalStock)));
}

/**
 * <summary>Records a trade on a system's market at the state's game time: selling adds stock and buying takes it away.</summary>
 * <param name="unitsDelta">Units sold into the market; negative when buying from it.</param>
 */
export function recordMarketTrade(
  state:      GameState,
  resourceId: string,
  systemId:   string,
  unitsDelta: number,
): GalaxyState {
  const { profile, target } = marketNow(state, resourceId, systemId);
  return recordStockTrade(state.galaxy, profile, systemId, resourceId, unitsDelta, state.lastUpdatedAt, target);
}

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

export function getRemotePurchaseQuote(
  state: GameState,
  resourceId: string,
  sellerSystemId: string,
  amount: number,
  securityFilter: RouteSecurityFilter = 'shortest',
): RemotePurchaseQuote | null {
  if (amount <= 0) return null;

  const unitPrice = getLocalPrice(state, resourceId, sellerSystemId);
  if (unitPrice <= 0) return null;

  const baseCost = unitPrice * amount;
  const galaxySystems = generateGalaxy(state.galaxy.seed);
  const route = findRoute(
    galaxySystems,
    sellerSystemId,
    state.galaxy.currentSystemId,
    FLEET_ORDER_JUMP_RANGE_LY,
    securityFilter,
  );
  const { deliveryRate, deliverySurcharge } = calculateDeliverySurcharge(baseCost, route);

  return {
    unitPrice,
    baseCost,
    deliveryRate,
    deliverySurcharge,
    totalCost: baseCost + deliverySurcharge,
    route,
  };
}

/** <summary>Forgets traded markets whose stock has eased back to normal, keeping the save small.</summary> */
export function tickMarketStock(state: GameState): GameState {
  const galaxy = forgetSettledStock(state.galaxy, (systemId, resourceId) => marketNow(state, resourceId, systemId), state.lastUpdatedAt);
  return galaxy === state.galaxy ? state : { ...state, galaxy };
}

// ─── Trade route automation tick ─────────────────────────────────────────────

/**
 * For each enabled trade route, trigger the appropriate phase:
 * - Fleet idle at fromSystem with inTransit=0 → buy cargo (at most what the hold carries and the market has), dispatch to toSystem.
 * - Fleet idle at toSystem with inTransit>0    → sell cargo, dispatch back.
 * - Fleet idle anywhere else                   → fly to the end it needs next.
 * Export routes load the corp's own goods at HQ instead of buying; import routes keep their cargo at HQ instead of selling.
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

  for (let i = 0; i < newRoutes.length; i++) {
    const route = newRoutes[i];
    if (!route.enabled) continue;

    const fleet = s.systems.fleet.fleets[route.fleetId];
    if (!fleet) continue;

    // Don't interrupt an in-flight order or active combat
    if (fleet.fleetOrder || fleet.combatOrder) continue;

    const fleetSystem = fleet.currentSystemId;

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

    if (fleetSystem === route.fromSystemId && route.inTransit === 0 && route.mode === 'export') {
      const units = Math.min(
        route.amountPerRun,
        unitsThatFit(computeFleetCargoCapacity(fleet, s.systems.fleet.ships), route.resourceId),
        Math.floor(s.resources[route.resourceId] ?? 0),
      );
      if (units <= 0) continue;
      const afterOrder = issueFleetGroupOrder(s, route.fleetId, route.toSystemId, 'shortest', false, nowMs);
      if (!afterOrder) continue;
      const valueAtHome = marketTradeValue(s, route.resourceId, route.fromSystemId, units);
      s = afterOrder;
      newRoutes[i] = { ...route, inTransit: units, buyCostForTransit: valueAtHome };
      routesChanged = true;
      continue;
    }

    // ── Buy phase ────────────────────────────────────────────────────────────
    if (fleetSystem === route.fromSystemId && route.inTransit === 0) {
      const buyPricePerUnit = getLocalPrice(s, route.resourceId, route.fromSystemId);
      if (buyPricePerUnit === 0) continue;

      const units = Math.min(
        route.amountPerRun,
        unitsThatFit(computeFleetCargoCapacity(fleet, s.systems.fleet.ships), route.resourceId),
        Math.floor(availableStock(s, route.resourceId, route.fromSystemId)),
      );
      if (units <= 0) continue;

      const totalCost = marketTradeValue(s, route.resourceId, route.fromSystemId, -units);
      if ((s.resources['credits'] ?? 0) < totalCost) continue;

      // Issue fleet movement order first — bail if no route exists
      const afterOrder = issueFleetGroupOrder(s, route.fleetId, route.toSystemId, 'shortest', false, nowMs);
      if (!afterOrder) continue;

      s = {
        ...afterOrder,
        resources: {
          ...afterOrder.resources,
          credits: (afterOrder.resources['credits'] ?? 0) - totalCost,
          [route.resourceId]:
            (afterOrder.resources[route.resourceId] ?? 0) + units,
        },
        galaxy: recordMarketTrade(afterOrder, route.resourceId, route.fromSystemId, -units),
      };

      newRoutes[i] = { ...route, inTransit: units, buyCostForTransit: totalCost };
      routesChanged = true;
      continue;
    }

    if (fleetSystem === route.toSystemId && route.inTransit > 0 && route.mode === 'import') {
      const costAtHome = marketTradeValue(s, route.resourceId, route.toSystemId, -route.inTransit);
      newRoutes[i] = {
        ...route,
        inTransit: 0,
        buyCostForTransit: 0,
        lastRunProfit: costAtHome - route.buyCostForTransit,
        totalRunsCompleted: route.totalRunsCompleted + 1,
      };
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
        const grossRevenue     = marketTradeValue(s, route.resourceId, route.toSystemId, toSell);
        const proportionSold   = toSell / route.inTransit;
        const costBasis        = route.buyCostForTransit * proportionSold;
        const runProfit        = grossRevenue - costBasis;

        s = {
          ...s,
          resources: {
            ...s.resources,
            credits: (s.resources['credits'] ?? 0) + grossRevenue,
            [route.resourceId]: Math.max(0, available - toSell),
          },
          galaxy: recordMarketTrade(s, route.resourceId, route.toSystemId, toSell),
        };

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
      fleet: { ...s.systems.fleet, tradeRoutes: newRoutes },
    },
  };
}
