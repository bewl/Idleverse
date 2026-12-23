import { meets } from '@/game/licences/licences.logic';
import type { GameState, RouteLeg, TradeRoute } from '@/types/game.types';
import { MANUFACTURING_RECIPES, RECIPE_ORDER } from '@/game/systems/manufacturing/manufacturing.config';
import { runSecondsIn } from '@/game/systems/manufacturing/manufacturing.logic';
import { availableStock, marketTradeValue } from '@/game/systems/market/market.logic';
import { hasMarketStation } from '@/game/systems/market/stationGoods';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { fleetSecurityRating, pathPirateRisk } from '@/game/systems/combat/combat.logic';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { cachedPath, travelProfile } from '@/game/selectors/trade';
import { fleetOnContract } from '@/game/paths/contracts';
import { pairOpen } from '@/game/paths/pairs';
import { treeValue } from '@/game/tree/effects';
import { withLineFor } from '@/game/tree/industrialistRules';
import { baseSystemId, hopsFrom } from '@/game/paths/places';
import { routeSlots, runBonuses } from '@/game/tree/traderRules';

/** <summary>How far a supply line buys and sells, in jumps from HQ.</summary> */
export const LINE_REACH_JUMPS = 5;

/** <summary>The most cargo a supply line expects to lose to pirates on one trip, as a share; markets behind worse paths are left out.</summary> */
export const LINE_MAX_LOSS = 0.02;

/** <summary>Factory hours one round of a supply line fills at most.</summary> */
export const LINE_FACTORY_HOURS = 3;

/** <summary>Minutes between a supply line's looks at the markets.</summary> */
export const LINE_CHECK_MINUTES = 30;

/** <summary>The least a round must earn, as a share of what its inputs cost.</summary> */
export const LINE_MIN_MARGIN = 0.05;

/** <summary>How much of a round's inputs must be in stock to build it, so goods HQ uses itself, such as fuel, don't hold it up.</summary> */
export const LINE_FULL_SHARE = 0.5;

/** <summary>The most of the bank one round spends on inputs, as a share.</summary> */
export const LINE_CASH_SHARE = 0.5;

const MARKET_SHARE = 0.25;

/** <summary>One supply line on offer: what it buys where, what it builds, where it sells, and what a round earns.</summary> */
export interface SupplyLinePlan {
  recipeId: string;
  /** <summary>Batches of the recipe built each round.</summary> */
  runs: number;
  legs: RouteLeg[];
  cost: number;
  revenue: number;
  profit: number;
  factoryHours: number;
}

function marketsInReach(state: GameState): string[] {
  const home = baseSystemId(state);
  const near: string[] = [];
  for (const [id, hops] of hopsFrom(state.galaxy.seed, home)) {
    if (hops > LINE_REACH_JUMPS + treeValue(state, 'lineReach')) break;
    if (id !== home && state.galaxy.visitedSystems?.[id] && hasMarketStation(state, id)) near.push(id);
  }
  return near;
}

function lossOnTheWay(state: GameState, fleetId: string): (systemId: string) => number {
  const home = baseSystemId(state);
  const { jumpRangeLY } = travelProfile(state, fleetId);
  const rating = fleetSecurityRating(state, fleetId);
  const known = new Map<string, number>();
  return systemId => {
    let loss = known.get(systemId);
    if (loss === undefined) {
      const path = cachedPath(state.galaxy.seed, generateGalaxy(state.galaxy.seed), home, systemId, jumpRangeLY);
      known.set(systemId, loss = path ? Math.min(0.9, pathPirateRisk(state, path, rating, state.lastUpdatedAt).lossShare) : 0.9);
    }
    return loss;
  };
}

/** <summary>What a supply line for a recipe would buy, build and sell with a fleet, at today's prices and with the cargo pirates are expected to take on the way counted; null when no charted market sells its inputs or buys its goods.</summary> */
export function planSupplyLine(state: GameState, fleetId: string, recipeId: string, markets: readonly string[] = marketsInReach(state)): SupplyLinePlan | null {
  const recipe = MANUFACTURING_RECIPES[recipeId];
  const fleet = state.systems.fleet.fleets[fleetId];
  const home = state.systems.factions.homeStationSystemId;
  if (!recipe || recipe.isTech2 || !fleet || !home || markets.length === 0) return null;
  if (!meets(state, recipe.requiredLicence)) return null;
  const [[good, made]] = Object.entries(recipe.outputs);
  if ((state.systems.market.prices[good] ?? 0) <= 0) return null;
  const hold = computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state));
  const longest = LINE_FACTORY_HOURS + treeValue(state, 'lineHours');
  const hours = runSecondsIn(withLineFor(state, recipeId), recipeId, longest * 3600) / 3600;
  let runs = Math.max(1, Math.floor(longest / hours));
  runs = Math.min(runs, Math.floor(unitsThatFit(hold, good) / made));
  for (const [input, amount] of Object.entries(recipe.inputs)) runs = Math.min(runs, Math.floor(unitsThatFit(hold, input) / amount));
  const risk = lossOnTheWay(state, fleetId);
  const buys = Object.entries(recipe.inputs).map(([input, amount]) => {
    const best = markets
      .map(id => ({ id, stock: availableStock(state, input, id) * MARKET_SHARE, price: marketTradeValue(state, input, id, -Math.max(1, amount)) }))
      .filter(entry => entry.stock >= amount && entry.price > 0)
      .sort((a, b) => a.price - b.price)
      .find(entry => risk(entry.id) <= LINE_MAX_LOSS);
    return best ? { input, amount, ...best, loss: risk(best.id) } : null;
  });
  if (buys.some(buy => buy === null)) return null;
  for (const buy of buys) runs = Math.min(runs, Math.floor(buy!.stock / buy!.amount));
  const costOf = (batches: number) => buys.reduce((sum, buy) => sum + marketTradeValue(state, buy!.input, buy!.id, -batches * buy!.amount) / (1 - buy!.loss), 0);
  while (runs > 1 && costOf(runs) > (state.resources.credits ?? 0) * LINE_CASH_SHARE) runs = Math.floor(runs * 0.8);
  if (runs < 1) return null;
  const sale = markets.map(id => ({ id, revenue: marketTradeValue(state, good, id, runs * made) }))
    .sort((a, b) => b.revenue - a.revenue)
    .find(entry => risk(entry.id) <= LINE_MAX_LOSS);
  if (!sale) return null;
  const gain = Math.max(0, sale.revenue - marketTradeValue(state, good, home, runs * made)) * runBonuses(state, fleetId)({ resourceId: good, fromSystemId: home, toSystemId: sale.id });
  const revenue = (sale.revenue + gain) * (1 - risk(sale.id));
  const cost = costOf(runs);
  const legs: RouteLeg[] = [
    ...buys.map(buy => ({ mode: 'import' as const, fromSystemId: buy!.id, toSystemId: home, resourceId: buy!.input, amountPerRun: runs * buy!.amount })),
    { mode: 'export' as const, fromSystemId: home, toSystemId: sale.id, resourceId: good, amountPerRun: runs * made },
  ];
  return { recipeId, runs, legs, cost, revenue, profit: revenue - cost, factoryHours: runs * hours };
}

/** <summary>The supply lines a fleet could run that earn something, most marks for each factory hour first.</summary> */
export function supplyLinePlans(state: GameState, fleetId: string): SupplyLinePlan[] {
  if (!pairOpen(state, 'supply-line')) return [];
  const markets = marketsInReach(state);
  return RECIPE_ORDER
    .map(id => planSupplyLine(state, fleetId, id, markets))
    .filter((plan): plan is SupplyLinePlan => plan !== null && plan.profit >= plan.cost * LINE_MIN_MARGIN)
    .sort((a, b) => b.profit / Math.max(0.5, b.factoryHours) - a.profit / Math.max(0.5, a.factoryHours));
}

/** <summary>How many more trade routes the Trade routes licence and the skill tree allow. Contract deliveries don't count.</summary> */
export function routeSlotsLeft(state: GameState): number {
  return routeSlots(state) - (state.systems.fleet.tradeRoutes ?? []).filter(route => !route.contractId).length;
}

/** <summary>What keeps a fleet from running a supply line, in plain words, or null when it can.</summary> */
export function supplyLineBlocker(state: GameState, fleetId: string): string | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!pairOpen(state, 'supply-line')) return 'Needs rank 3 as Trader and Industrialist';
  if (!fleet || fleet.shipIds.length === 0) return 'No ships';
  if (routeSlotsLeft(state) < 1) return 'Every trade route is in use';
  if (fleet.awayUntil) return 'On an expedition';
  if (fleet.freight) return 'Carrying freight';
  if (fleet.combatOrder) return 'In combat';
  if (fleetOnContract(state, fleetId)) return 'On a contract';
  return (state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId) ? 'Flying a trade route' : null;
}

/** <summary>Starts a supply line: one route that buys the inputs, brings them to HQ, and sells what the factory makes from them.</summary> */
export function startSupplyLine(state: GameState, fleetId: string, recipeId: string): GameState | null {
  const plan = supplyLineBlocker(state, fleetId) ? null : planSupplyLine(state, fleetId, recipeId);
  if (!plan) return null;
  const good = Object.keys(MANUFACTURING_RECIPES[recipeId].outputs)[0];
  const route: TradeRoute = {
    id: `line-${fleetId}-${state.lastUpdatedAt}`, name: `${RESOURCE_REGISTRY[good]?.name ?? good} line`, fleetId, enabled: true,
    ...plan.legs[0], inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0,
    legs: plan.legs, legIndex: 0, recipeId, plannedAt: state.lastUpdatedAt, autoPause: false,
  };
  const { fleet } = state.systems;
  return { ...state, systems: { ...state.systems, fleet: { ...fleet, tradeRoutes: [...(fleet.tradeRoutes ?? []), route] } } };
}

/** <summary>Keeps the factory busy for supply lines: whenever a line's goods are neither queued nor waiting and most of its inputs are in stock, a batch is queued.</summary> */
export function feedSupplyLines(state: GameState): GameState {
  let s = state;
  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    if (!route.recipeId || !route.enabled || !route.legs) continue;
    const recipe = MANUFACTURING_RECIPES[route.recipeId];
    const sale = route.legs[route.legs.length - 1];
    if (!recipe || s.systems.manufacturing.queue.some(job => job.recipeId === route.recipeId) || (s.resources[sale.resourceId] ?? 0) >= sale.amountPerRun) continue;
    const wanted = Math.max(1, Math.round(sale.amountPerRun / recipe.outputs[sale.resourceId]));
    const landed = route.inTransit > 0 ? { ...s, resources: { ...s.resources, [route.resourceId]: (s.resources[route.resourceId] ?? 0) - route.inTransit } } : s;
    const batches = Math.min(wanted, ...Object.entries(recipe.inputs).map(([id, amount]) => Math.floor((landed.resources[id] ?? 0) / amount)));
    if (batches < Math.max(1, wanted * LINE_FULL_SHARE)) continue;
    const resources = { ...s.resources };
    for (const [id, amount] of Object.entries(recipe.inputs)) resources[id] = (resources[id] ?? 0) - amount * batches;
    s = { ...s, resources, systems: { ...s.systems, manufacturing: { ...s.systems.manufacturing, queue: [...s.systems.manufacturing.queue, { recipeId: route.recipeId, progress: 0, quantity: batches }] } } };
  }
  return s;
}

/** <summary>Moves an empty supply line on to its next run with work: finished goods to sell first, then inputs HQ is short of. It works one round at a time, so its own goods never weigh on the next round's price. Every half hour it looks for the best markets again, and it buys nothing while a round would earn too little.</summary>
 * <returns>The route on its next run, and whether it has nothing to do for now.</returns>
 */
export function nextLineRun(state: GameState, route: TradeRoute, nowMs: number): { route: TradeRoute; idle: boolean } {
  if (!route.recipeId || !route.legs || route.inTransit > 0) return { route, idle: false };
  let line = route;
  if (nowMs - (route.plannedAt ?? 0) >= LINE_CHECK_MINUTES * 60_000) {
    const plan = planSupplyLine(state, route.fleetId, route.recipeId);
    line = { ...route, plannedAt: nowMs, waitsForPrices: !plan || plan.profit < plan.cost * LINE_MIN_MARGIN };
    if (plan) line = { ...line, legs: plan.legs, ...plan.legs[(route.legIndex ?? 0) % plan.legs.length] };
  }
  const legs = line.legs!;
  const stock = (leg: RouteLeg) => state.resources[leg.resourceId] ?? 0;
  const building = state.systems.manufacturing.queue.some(job => job.recipeId === route.recipeId);
  const toSell = stock(legs[legs.length - 1]) >= 1;
  const hasWork = (leg: RouteLeg) => !building && (leg.mode === 'export' ? toSell : !toSell && !line.waitsForPrices && stock(leg) < leg.amountPerRun * LINE_FULL_SHARE);
  for (let i = 0; i < legs.length; i++) {
    const legIndex = ((line.legIndex ?? 0) + i) % legs.length;
    const leg = legs[legIndex];
    if (!hasWork(leg)) continue;
    const amountPerRun = leg.mode === 'export' ? Math.max(leg.amountPerRun, Math.floor(stock(leg))) : leg.amountPerRun;
    return { route: i === 0 && line.amountPerRun === amountPerRun ? line : { ...line, ...leg, amountPerRun, legIndex, health: undefined }, idle: false };
  }
  return { route: line, idle: true };
}
