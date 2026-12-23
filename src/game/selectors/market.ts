import { aboardUnits } from '@/game/paths/bound';
import { corpFocuses } from '@/game/focus/focus.config';
import type { GameState } from '@/types/game.types';
import { COMPONENT_RESOURCE_IDS, DATACORE_IDS, MINERAL_IDS, MODULE_RESOURCE_IDS, ORE_IDS, SHIP_RESOURCE_IDS } from '@/game/resources/resourceRegistry';
import { getEffectiveSellPriceAtSystem } from '@/game/systems/market/market.logic';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getFleetOrderEtaSeconds, getShipOrderEtaSeconds } from '@/game/systems/fleet/fleet.orders';
import { getWingCargoUsed, getWingDispatchShipIds } from '@/game/systems/fleet/wings.logic';
import { priceVsAverage } from '@/game/selectors/industry';

/** <summary>The groups goods are listed under in the market.</summary> */
export type MarketGroup = 'minerals' | 'ores' | 'parts' | 'modules' | 'datacores' | 'hulls';

/** <summary>Resource ids in each market group, in display order.</summary> */
export const MARKET_GROUPS: ReadonlyArray<{ id: MarketGroup; label: string; ids: readonly string[] }> = [
  { id: 'ores', label: 'Ores', ids: ORE_IDS },
  { id: 'minerals', label: 'Minerals', ids: MINERAL_IDS },
  { id: 'parts', label: 'Parts', ids: COMPONENT_RESOURCE_IDS },
  { id: 'modules', label: 'Modules', ids: MODULE_RESOURCE_IDS },
  { id: 'datacores', label: 'Research cores', ids: DATACORE_IDS },
  { id: 'hulls', label: 'Hulls', ids: SHIP_RESOURCE_IDS },
];

/** <summary>Whether trade routes may carry a market group. Hulls and research cores are bought and sold at a station but never shipped between markets.</summary> */
export function isRouteGroup(group: MarketGroup): boolean {
  return group !== 'hulls' && group !== 'datacores';
}

/** <summary>The market group a good is listed under, or null for goods the market does not list.</summary> */
export function marketGroupOf(resourceId: string): MarketGroup | null {
  return MARKET_GROUPS.find(group => group.ids.includes(resourceId))?.id ?? null;
}

/**
 * <summary>Whether tips may suggest selling a good the corporation holds. Ships in the hangar are there to be flown, so only an industrialist, who builds ships to sell, is told to sell them.</summary>
 * <param name="state">The game state.</param>
 * <param name="group">The good's market group.</param>
 */
export function isSaleStock(state: GameState, group: MarketGroup): boolean {
  return group !== 'hulls' || corpFocuses(state.corp).includes('industrialist');
}

/** <summary>One good as the market shows it: stock, unit price, how that price compares with its average, and auto-sell settings.</summary> */
export interface MarketListing {
  resourceId: string;
  group: MarketGroup;
  stock: number;
  unitPrice: number;
  value: number;
  vsAverage: number;
  autoSell: boolean;
  keep: number;
}

/** <summary>Every good with a market price, in group order.</summary> */
export function selectMarketListings(state: GameState, systemId: string = state.galaxy.currentSystemId): MarketListing[] {
  const seen = new Set<string>();
  const listings: MarketListing[] = [];
  for (const group of MARKET_GROUPS) {
    for (const resourceId of group.ids) {
      if (seen.has(resourceId) || (state.systems.market.prices[resourceId] ?? 0) <= 0) continue;
      seen.add(resourceId);
      const stock = Math.max(0, Math.floor((state.resources[resourceId] ?? 0) - aboardUnits(state, resourceId)));
      const unitPrice = getEffectiveSellPriceAtSystem(state, resourceId, systemId);
      const settings = state.systems.market.autoSell?.[resourceId];
      listings.push({
        resourceId,
        group: group.id,
        stock,
        unitPrice,
        value: unitPrice * stock,
        vsAverage: priceVsAverage(state, resourceId, systemId),
        autoSell: !!settings?.enabled,
        keep: settings?.threshold ?? 0,
      });
    }
  }
  return listings;
}

/** <summary>A hauling run on its way to HQ.</summary> */
export interface InboundHaul {
  id: string;
  label: string;
  cargo: number;
  etaSeconds: number;
}

/** <summary>Hauling wings out on a run and whole fleets hauling home, with cargo and time to arrival.</summary> */
export function selectInboundHauls(state: GameState, nowMs = Date.now()): InboundHaul[] {
  const homeId = state.systems.factions.homeStationSystemId;
  const ships = state.systems.fleet.ships;
  const galaxy = generateGalaxy(state.galaxy.seed);
  const hauls: InboundHaul[] = [];
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    for (const wing of fleet.wings) {
      if (wing.type !== 'hauling' || !wing.isDispatched) continue;
      const etaSeconds = getWingDispatchShipIds(fleet, wing).reduce((longest, id) => {
        const ship = ships[id];
        return ship?.fleetOrder ? Math.max(longest, getShipOrderEtaSeconds(state, ship, ship.fleetOrder, galaxy, nowMs)) : longest;
      }, 0);
      hauls.push({ id: wing.id, label: `${wing.name} · ${fleet.name}`, cargo: getWingCargoUsed(wing), etaSeconds });
    }
    const order = fleet.fleetOrder;
    if (homeId && order && order.destinationSystemId === homeId) {
      const cargo = Object.values(fleet.cargoHold).reduce((sum, amount) => sum + amount, 0);
      if (cargo > 0) hauls.push({ id: fleet.id, label: fleet.name, cargo, etaSeconds: getFleetOrderEtaSeconds(state, fleet, ships, order, galaxy, nowMs) });
    }
  }
  return hauls;
}
