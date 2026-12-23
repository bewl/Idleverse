import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { npcMarketShift } from '@/game/systems/market/npcTrade';
import { getMarketProfile, marketEventFactor, stockAgainstSettled } from '@/game/systems/market/market.logic';
import type { GameState, TradeRoute, TradeRouteHealth } from '@/types/game.types';

/** <summary>How far an event must move a market's settling stock, either way, to be named as a route's trouble.</summary> */
export const ROUTE_CAUSE_EVENT_SHIFT = 0.05;

/** <summary>How far the player's own trades must push a market's stock from where it would settle to be named as a route's trouble.</summary> */
export const ROUTE_CAUSE_STOCK_SHIFT = 0.15;

/** <summary>How far NPC traders must move a market's settling stock, as a share of normal, to be named as a route's trouble.</summary> */
export const ROUTE_CAUSE_NPC_SHIFT = 0.03;

/** <summary>What a route health reads as, for labels and chips.</summary> */
export const ROUTE_HEALTH_LABEL: Record<TradeRouteHealth, string> = {
  healthy: 'Healthy',
  thin: 'Thin margin',
  losing: 'Losing',
};

/**
 * <summary>The likeliest reason a route's run stopped paying, in one sentence: a market event at either end, the player's own trades flooding the destination or draining the source, the destination paying less than goods taken from post storage cost, NPC traders working the same markets, or the two prices simply drifting together.</summary>
 */
export function routeLossCause(state: GameState, route: TradeRoute): string {
  const good = RESOURCE_REGISTRY[route.resourceId]?.name ?? route.resourceId;
  const from = getSystemById(state.galaxy.seed, route.fromSystemId).name;
  const to = getSystemById(state.galaxy.seed, route.toSystemId).name;
  const sells = route.mode !== 'import';
  if (marketEventFactor(state, route.resourceId, route.toSystemId) > 1 + ROUTE_CAUSE_EVENT_SHIFT) {
    return sells
      ? `A ${good} glut near ${to} is pulling the sell price down.`
      : `A ${good} glut near ${to} made it cheap at home, so the trip saves little.`;
  }
  if (route.pickFromPost) {
    if (stockAgainstSettled(state, route.resourceId, route.toSystemId) > 1 + ROUTE_CAUSE_STOCK_SHIFT) return `Your own deliveries have flooded ${to} with ${good}.`;
    return `${to} pays less for ${good} than the stock in ${from}'s storage cost. It stays stored until prices recover.`;
  }
  if (marketEventFactor(state, route.resourceId, route.fromSystemId) < 1 - ROUTE_CAUSE_EVENT_SHIFT) {
    return `A ${good} shortage near ${from} has pushed the buy price up.`;
  }
  if (stockAgainstSettled(state, route.resourceId, route.toSystemId) > 1 + ROUTE_CAUSE_STOCK_SHIFT) {
    return sells
      ? `Your own deliveries have flooded ${to} with ${good}.`
      : `${to} already holds plenty of ${good}, so buying it there is cheap.`;
  }
  if (stockAgainstSettled(state, route.resourceId, route.fromSystemId) < 1 - ROUTE_CAUSE_STOCK_SHIFT) {
    return `Your own purchases have drained the ${good} at ${from}.`;
  }
  const npcAt = (systemId: string) => npcMarketShift(state, getMarketProfile(state, route.resourceId, systemId), systemId, route.resourceId);
  const sold = npcAt(route.toSystemId);
  if (sells && sold.share > ROUTE_CAUSE_NPC_SHIFT) return `NPC convoys bring ${Math.round(sold.addedPerHour).toLocaleString()} ${good} an hour to ${to}, which lowers the sell price.`;
  const bought = npcAt(route.fromSystemId);
  if (bought.share < -ROUTE_CAUSE_NPC_SHIFT) return `NPC convoys take ${Math.round(bought.takenPerHour).toLocaleString()} ${good} an hour from ${from}, which raises the buy price.`;
  return `${good} prices at ${from} and ${to} have drifted together.`;
}
