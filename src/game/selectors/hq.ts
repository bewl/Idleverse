import type { WorthParts } from '@/types/history.types';
import { spareUnits } from '@/game/paths/bound';
import type { FocusId } from '@/game/focus/focus.config';
import type { GameState } from '@/types/game.types';
import { ORE_IDS, RESOURCE_REGISTRY, formatCredits } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { pointsToSpend } from '@/game/tree/build';
import { licenceName } from '@/game/licences/licences.logic';
import { rankManufacturingOptions, rankRefiningOptions } from '@/game/selectors/industry';
import { isSaleStock, selectMarketListings } from '@/game/selectors/market';
import { suggestLicence } from '@/game/selectors/licences';
import { postNetWorth } from '@/game/systems/factions/posts';
import { goodsAbroadValue } from '@/game/systems/market/stationGoods';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getEffectiveSellPriceAtSystem } from '@/game/systems/market/market.logic';

/** <summary>Marks held, plus what everything stocked at HQ would sell for at today's prices, plus what deployed ships, goods aboard trade routes and goods in the refinery and factory queues would sell for, plus half of what the corporation's posts cost, less what it owes on loans.</summary> */
export function computeNetWorth(state: GameState): number {
  const parts = netWorthParts(state);
  return parts.cash + parts.goods + parts.ships + parts.posts - parts.loans;
}

/** <summary>Net worth by what it is held in: cash, goods wherever they are, ships with their modules, posts, and what is owed on loans.</summary> */
export function netWorthParts(state: GameState): WorthParts {
  return {
    cash: state.resources.credits ?? 0,
    goods: stockNetWorth(state) + workInProgressNetWorth(state) + goodsAbroadValue(state) + routeCargoNetWorth(state) + cargoHoldNetWorth(state),
    ships: fleetNetWorth(state),
    posts: postNetWorth(state),
    loans: (state.paths?.loans ?? []).reduce((sum, loan) => sum + loan.owed, 0),
  };
}

function stockNetWorth(state: GameState): number {
  return selectMarketListings(state).reduce((sum, listing) => sum + listing.value, 0);
}

/** <summary>What the goods aboard trade routes are worth at base price, so loading them does not make net worth dip.</summary> */
export function routeCargoNetWorth(state: GameState): number {
  return (state.systems.fleet.tradeRoutes ?? []).reduce((sum, route) => sum + route.inTransit * (state.systems.market.prices[route.resourceId] ?? 0), 0);
}

/** <summary>What the ore aboard fleets and their hauling wings would sell for at HQ, so unloading it leaves net worth unchanged.</summary> */
export function cargoHoldNetWorth(state: GameState): number {
  const priceOf = hqPricer(state);
  let total = 0;
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    for (const hold of [fleet.cargoHold, ...(fleet.wings ?? []).map(wing => wing.cargoHold)]) {
      for (const [resourceId, units] of Object.entries(hold ?? {})) total += priceOf(resourceId) * units;
    }
  }
  return total;
}

/** <summary>What the corporation's ships and the stock at HQ would sell for, which loans are measured against.</summary> */
export function collateralValue(state: GameState): number {
  return stockNetWorth(state) + fleetNetWorth(state);
}

/** <summary>What each good would sell for at HQ now, remembered so asking twice costs nothing; 0 for goods the market does not price.</summary> */
export function hqPricer(state: GameState): (resourceId: string) => number {
  const systemId = state.galaxy.currentSystemId;
  const prices = new Map<string, number>();
  return (resourceId: string): number => {
    let price = prices.get(resourceId);
    if (price === undefined) {
      price = (state.systems.market.prices[resourceId] ?? 0) > 0 ? getEffectiveSellPriceAtSystem(state, resourceId, systemId) : 0;
      prices.set(resourceId, price);
    }
    return price;
  };
}

/** <summary>What the goods taken by queued refinery batches and factory jobs would sell for, priced like stock at HQ, so starting a job leaves net worth unchanged until its output arrives.</summary> */
export function workInProgressNetWorth(state: GameState): number {
  const priceOf = hqPricer(state);
  let total = 0;
  for (const job of state.systems.reprocessing.queue) total += priceOf(job.oreId) * job.amount;
  for (const job of state.systems.manufacturing.queue) {
    const recipe = MANUFACTURING_RECIPES[job.recipeId];
    if (!recipe) continue;
    for (const [resourceId, amount] of Object.entries(recipe.inputs)) total += priceOf(resourceId) * amount * job.quantity;
  }
  return total;
}

/** <summary>What every deployed ship would sell for: its hull plus the modules fitted to it, priced like stock at HQ, so deploying or fitting a ship leaves net worth unchanged.</summary> */
export function fleetNetWorth(state: GameState): number {
  const priceOf = hqPricer(state);
  let total = 0;
  for (const ship of Object.values(state.systems.fleet.ships)) {
    const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
    if (hull) total += priceOf(hull.resourceId);
    for (const slot of ['high', 'mid', 'low'] as const) {
      for (const moduleId of ship.fittedModules[slot]) total += priceOf(moduleId);
    }
  }
  return total;
}

/** <summary>Sale value of the ore stocked at HQ.</summary> */
export function oreStockValue(state: GameState): number {
  const ores = new Set<string>(ORE_IDS);
  return selectMarketListings(state).filter(listing => ores.has(listing.resourceId)).reduce((sum, listing) => sum + listing.value, 0);
}

/** <summary>One of the four HQ cards: where things stand in an area of the game and the obvious next move.</summary> */
export interface HqCard {
  id: 'command' | 'produce' | 'earn' | 'grow';
  title: string;
  line: string;
  cta: string;
  needsYou: boolean;
}

const FOCUS_CARD: Record<FocusId, HqCard['id']> = { mercenary: 'command', explorer: 'command', trader: 'earn', industrialist: 'produce' };

/** <summary>Builds the Command, Produce, Earn and Grow cards from the current state, with the card of the corporation's focus first.</summary> */
export function buildHqCards(state: GameState): HqCard[] {
  const fleets = Object.values(state.systems.fleet.fleets);
  const ships = state.systems.fleet.ships;
  const routeFleets = new Set((state.systems.fleet.tradeRoutes ?? []).filter(route => route.enabled).map(route => route.fleetId));
  const busy = fleets.filter(fleet => fleet.awayUntil || fleet.chartingKey || fleet.fleetOrder || fleet.isScanning || fleet.combatOrder || fleet.freight || routeFleets.has(fleet.id) || fleet.shipIds.some(id => ships[id] && ships[id].activity !== 'idle'));
  const mining = fleets.filter(fleet => fleet.shipIds.some(id => ships[id]?.activity === 'mining')).length;
  const patrolling = fleets.filter(fleet => fleet.combatOrder).length;
  const trading = fleets.filter(fleet => routeFleets.has(fleet.id)).length;
  const surveying = fleets.filter(fleet => fleet.isScanning).length;
  const idleFleets = fleets.length - busy.length;
  const work = [[mining, 'mining'], [patrolling, 'on patrol'], [surveying, 'surveying'], [trading, 'trading'], [idleFleets, 'idle']]
    .filter(([count]) => Number(count) > 0).map(([count, label]) => `, ${count} ${label}`).join('');
  const command: HqCard = {
    id: 'command',
    title: 'Command',
    line: fleets.length === 0
      ? 'No fleets yet. Assemble one from your hangar.'
      : `${fleets.length} fleet${fleets.length === 1 ? '' : 's'}${work}.`,
    cta: idleFleets > 0 ? 'Give orders' : 'Open Command',
    needsYou: idleFleets > 0,
  };

  const refineryOpen = !!state.unlocks['system-reprocessing'];
  const factoryOpen = !!state.unlocks['system-manufacturing'];
  const refineryIdle = refineryOpen && state.systems.reprocessing.queue.length === 0;
  const factoryIdle = factoryOpen && state.systems.manufacturing.queue.length === 0;
  const bestRefine = refineryIdle ? rankRefiningOptions(state)[0] : undefined;
  const produce: HqCard = {
    id: 'produce',
    title: 'Produce',
    line: !refineryOpen && !factoryOpen
      ? 'The Refinery and Factory licences open refining and building.'
      : refineryIdle && factoryIdle
        ? 'The refinery and the factory are both idle.'
        : refineryIdle
          ? 'The refinery is idle.'
          : factoryIdle
            ? 'The factory is idle.'
            : 'The refinery and factory are busy.',
    cta: refineryIdle && bestRefine ? 'Pick a refinery job' : factoryIdle ? 'Pick a build' : !refineryOpen && !factoryOpen ? 'Open Licences' : 'Open Industry',
    needsYou: refineryIdle || factoryIdle,
  };

  const listings = selectMarketListings(state).filter(listing => spareUnits(state, listing.resourceId) > 0 && isSaleStock(state, listing.group));
  const stockValue = listings.reduce((sum, listing) => sum + (listing.value * spareUnits(state, listing.resourceId)) / Math.max(1, listing.stock), 0);
  const bestTip = listings.filter(listing => listing.vsAverage >= 0.05).sort((a, b) => b.vsAverage - a.vsAverage)[0];
  const marketOpen = !!state.unlocks['system-market'];
  const earn: HqCard = {
    id: 'earn',
    title: 'Earn',
    line: !marketOpen
      ? 'The market is closed.'
      : stockValue <= 0
        ? 'Nothing waiting to sell at HQ.'
        : `Goods worth ${formatCredits(stockValue)} are waiting at HQ.${bestTip ? ` One is ${Math.round(bestTip.vsAverage * 100)}% above average.` : ''}`,
    cta: 'Open Market',
    needsYou: false,
  };

  const next = suggestLicence(state);
  const affordable = !!next && next.price <= (state.resources.credits ?? 0);
  const freeSlots = state.systems.manufacturing.researchJobs.length + state.systems.manufacturing.copyJobs.length === 0 && factoryOpen;
  const points = pointsToSpend(state);
  const grow: HqCard = {
    id: 'grow',
    title: 'Grow',
    line: (points > 0 ? `${points} skill ${points === 1 ? 'point' : 'points'} to spend. ` : '') + (next
      ? `Next licence: ${licenceName(next)}, ${formatCredits(next.price)}.${freeSlots ? ' The lab is free.' : ''}`
      : freeSlots ? 'The lab is free.' : points > 0 ? '' : 'Every licence on your plan is held.'),
    cta: points > 0 ? 'Spend points' : affordable ? 'Buy licence' : 'Open Licences',
    needsYou: points > 0 || affordable,
  };

  const cards = [command, produce, earn, grow];
  const first = state.corp.focus && FOCUS_CARD[state.corp.focus];
  return first ? [...cards.filter(card => card.id === first), ...cards.filter(card => card.id !== first)] : cards;
}

/** <summary>A suggested action on returning from a break, with what it will do.</summary> */
export type ReturnPlanItem =
  | { id: 'refine'; text: string; detail: string; defaultOn: true; oreId: string; amount: number }
  | { id: 'build'; text: string; detail: string; defaultOn: true; recipeId: string; quantity: number }
  | { id: 'sell'; text: string; detail: string; defaultOn: false; value: number };

/** <summary>Plain-text duration such as "1h 40m" or "25m", used in plan details and leads.</summary> */
export function shortDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}

/** <summary>What to restart after a break: idle refinery, idle factory, and optionally selling ore.</summary> */
export function buildReturnPlan(state: GameState): ReturnPlanItem[] {
  const plan: ReturnPlanItem[] = [];
  const hasHq = !!state.systems.factions.homeStationId;
  if (hasHq && state.unlocks['system-reprocessing'] && state.systems.reprocessing.queue.length === 0) {
    const best = rankRefiningOptions(state)[0];
    if (best && best.profitPerHour > 0) {
      plan.push({
        id: 'refine',
        text: `Restart the refinery with ${RESOURCE_REGISTRY[best.oreId]?.name ?? best.oreId}`,
        detail: `${shortDuration(best.secondsOfWork)} of work`,
        defaultOn: true,
        oreId: best.oreId,
        amount: best.batches * 100,
      });
    }
  }
  if (hasHq && state.unlocks['system-manufacturing'] && state.systems.manufacturing.queue.length === 0) {
    const best = rankManufacturingOptions(state).find(option => (option.profitPerHour ?? 0) > 0);
    if (best) {
      const quantity = Math.max(1, Math.min(best.maxRuns, Math.floor(3600 / Math.max(1, best.secondsPerRun))));
      plan.push({
        id: 'build',
        text: `Build ${quantity} × ${MANUFACTURING_RECIPES[best.recipeId]?.name ?? best.name}`,
        detail: `${shortDuration(best.secondsPerRun * quantity)} job`,
        defaultOn: true,
        recipeId: best.recipeId,
        quantity,
      });
    }
  }
  if (state.unlocks['system-market']) {
    const value = oreStockValue(state);
    if (value > 0) plan.push({ id: 'sell', text: 'Sell the ore waiting at HQ', detail: `+${formatCredits(value)}`, defaultOn: false, value });
  }
  return plan;
}
