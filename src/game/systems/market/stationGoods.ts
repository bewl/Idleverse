import type { GameState } from '@/types/game.types';
import type { PostStash } from '@/types/faction.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';

/** <summary>Goods by resource id: how many units and what they cost, freight included.</summary> */
export type GoodsLots = Record<string, PostStash>;

const LEAST_UNITS = 1e-6;

/** <summary>The system whose hangar holds the corporation's goods: HQ, or where the corporation is when it has no HQ.</summary> */
export function hangarSystemId(state: GameState): string {
  return state.systems.factions.homeStationSystemId ?? state.galaxy.currentSystemId;
}

/** <summary>Whether a system has a station that trades goods.</summary> */
export function hasMarketStation(state: GameState, systemId: string): boolean {
  const systems = generateGalaxy(state.galaxy.seed);
  const index = systems.findIndex(system => system.id === systemId);
  if (index < 0) return false;
  return !!getStationInSystem(systems[index], state.galaxy.seed, index)?.services.includes('market');
}

/** <summary>The corporation's goods waiting at a system's station, away from HQ.</summary> */
export function goodsAt(state: GameState, systemId: string): GoodsLots {
  return state.systems.market.stationGoods?.[systemId] ?? {};
}

/** <summary>The units in a set of lots, all goods together.</summary> */
export function lotUnits(lots: GoodsLots): number {
  return Object.values(lots).reduce((sum, lot) => sum + lot.units, 0);
}

/** <summary>What a set of lots cost, all goods together.</summary> */
export function lotCost(lots: GoodsLots): number {
  return Object.values(lots).reduce((sum, lot) => sum + lot.cost, 0);
}

/** <summary>Adds lots together, good by good.</summary> */
export function addLots(base: GoodsLots, extra: GoodsLots): GoodsLots {
  const next = { ...base };
  for (const [id, lot] of Object.entries(extra)) {
    if (lot.units <= LEAST_UNITS) continue;
    const held = next[id] ?? { units: 0, cost: 0 };
    next[id] = { units: held.units + lot.units, cost: held.cost + lot.cost };
  }
  return next;
}

/**
 * <summary>Takes units out of a set of lots; each good gives up its share of its cost.</summary>
 * <param name="want">Units wanted of each good; more than is held takes all of it.</param>
 * <returns>What was taken and what is left.</returns>
 */
export function splitLots(lots: GoodsLots, want: Record<string, number>): { taken: GoodsLots; left: GoodsLots } {
  const taken: GoodsLots = {};
  const left: GoodsLots = {};
  for (const [id, lot] of Object.entries(lots)) {
    const units = Math.max(0, Math.min(lot.units, want[id] ?? 0));
    const cost = lot.units > 0 ? lot.cost * (units / lot.units) : 0;
    if (units > LEAST_UNITS) taken[id] = { units, cost };
    if (lot.units - units > LEAST_UNITS) left[id] = { units: lot.units - units, cost: lot.cost - cost };
  }
  return { taken, left };
}

/** <summary>Replaces the corporation's goods waiting at a system's station.</summary> */
export function withGoodsAt(state: GameState, systemId: string, lots: GoodsLots): GameState {
  const stationGoods = { ...(state.systems.market.stationGoods ?? {}) };
  if (Object.keys(lots).length === 0) delete stationGoods[systemId];
  else stationGoods[systemId] = lots;
  return { ...state, systems: { ...state.systems, market: { ...state.systems.market, stationGoods } } };
}

/** <summary>Puts goods down in a system: into the hangar at HQ, or anywhere else into the station, where they wait.</summary> */
export function depositGoods(state: GameState, systemId: string, lots: GoodsLots): GameState {
  if (Object.keys(lots).length === 0) return state;
  if (systemId !== hangarSystemId(state)) return withGoodsAt(state, systemId, addLots(goodsAt(state, systemId), lots));
  const resources = { ...state.resources };
  for (const [id, lot] of Object.entries(lots)) resources[id] = (resources[id] ?? 0) + lot.units;
  return { ...state, resources };
}

/** <summary>Unloads whatever collected goods a fleet carries where it is and ends its freight run, for fleets about to be disbanded or merged.</summary> */
export function releaseFreight(state: GameState, fleetId: string): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet?.freight) return state;
  const cleared: GameState = {
    ...state,
    systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: { ...fleet, freight: null } } } },
  };
  return depositGoods(cleared, fleet.currentSystemId, fleet.freight.cargo);
}

/** <summary>The base value of every good the corporation owns outside HQ: waiting at stations, with couriers and aboard fleets.</summary> */
export function goodsAbroadValue(state: GameState): number {
  const prices = state.systems.market.prices;
  const lots = [
    ...Object.values(state.systems.market.stationGoods ?? {}),
    ...(state.systems.market.shipments ?? []).map(shipment => shipment.goods),
    ...Object.values(state.systems.fleet.fleets).flatMap(fleet => (fleet.freight ? [fleet.freight.cargo] : [])),
  ];
  return lots.reduce((sum, set) => sum + Object.entries(set).reduce((part, [id, lot]) => part + lot.units * (prices[id] ?? 0), 0), 0);
}
