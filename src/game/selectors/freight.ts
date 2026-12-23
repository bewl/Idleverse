import type { GameState } from '@/types/game.types';
import type { GalaxyState } from '@/types/galaxy.types';
import { generateGalaxy, systemDistance } from '@/game/galaxy/galaxy.gen';
import { unitsToLy } from '@/game/galaxy/route.logic';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';
import { systemById } from '@/game/galaxy/jumpGraph';
import { calculateSellValue, marketTradeValue } from '@/game/systems/market/market.logic';
import { freightBlocker, planFreight, quoteCourier, type CourierQuote, type FreightPlan } from '@/game/systems/market/freight.logic';
import { hangarSystemId, hasMarketStation, lotUnits, type GoodsLots } from '@/game/systems/market/stationGoods';

/** <summary>One fleet as a way to move goods: its plan, or why it cannot go.</summary> */
export interface FleetHaulChoice {
  fleetId: string;
  name: string;
  blocked: string | null;
  plan: FreightPlan | null;
}

/** <summary>The ways to move a set of goods between two systems.</summary> */
export interface HaulChoices {
  courier: CourierQuote | null;
  /** <summary>Every fleet with ships: those that can go first, quickest first, then the rest.</summary> */
  fleets: FleetHaulChoice[];
}

/** <summary>A system goods can be brought to.</summary> */
export interface FreightDestination {
  systemId: string;
  name: string;
  isHq: boolean;
  /** <summary>Straight-line distance from where the goods are, in light-years.</summary> */
  distanceLy: number;
}

/** <summary>What goods would sell for in a system now: at HQ with skill bonuses, elsewhere at the market's own prices.</summary> */
export function saleValueAt(state: GameState, systemId: string, goods: GoodsLots): number {
  const atHq = systemId === hangarSystemId(state);
  if (!atHq && !hasMarketStation(state, systemId)) return 0;
  return Object.entries(goods).reduce((sum, [id, lot]) => {
    const units = Math.floor(lot.units);
    if (units <= 0) return sum;
    return sum + (atHq ? calculateSellValue(state, id, units, systemId) : marketTradeValue(state, id, systemId, units));
  }, 0);
}

/**
 * <summary>Compares every way to move goods: a paid courier, and each of the corporation's fleets.</summary>
 * <param name="goods">Units and cost of each good to move.</param>
 */
export function selectHaulChoices(state: GameState, fromSystemId: string, toSystemId: string, goods: GoodsLots): HaulChoices {
  const cost = Object.values(goods).reduce((sum, lot) => sum + lot.cost, 0);
  const courier = lotUnits(goods) > 0 ? quoteCourier(state, fromSystemId, toSystemId, cost) : null;
  const fleets = Object.values(state.systems.fleet.fleets)
    .filter(fleet => fleet.shipIds.length > 0)
    .map<FleetHaulChoice>(fleet => {
      const blocked = freightBlocker(state, fleet);
      const plan = blocked ? null : planFreight(state, fleet.id, fromSystemId, toSystemId, goods);
      return { fleetId: fleet.id, name: fleet.name, blocked: blocked ?? (plan ? null : 'No route'), plan };
    })
    .sort((a, b) => (a.plan?.seconds ?? Infinity) - (b.plan?.seconds ?? Infinity) || a.name.localeCompare(b.name));
  return { courier, fleets };
}

/**
 * <summary>The systems goods can be brought to from a system: HQ first, then visited markets by distance.</summary>
 * <param name="galaxy">The galaxy's seed and the systems the corporation has visited.</param>
 * <param name="hqSystemId">The system of the corporation's hangar.</param>
 */
export function selectFreightDestinations(galaxy: Pick<GalaxyState, 'seed' | 'visitedSystems'>, hqSystemId: string, fromSystemId: string): FreightDestination[] {
  const systems = generateGalaxy(galaxy.seed);
  const from = systemById(systems, fromSystemId);
  if (!from) return [];
  return systems
    .filter((system, index) => system.id !== fromSystemId
      && (system.id === hqSystemId || (!!galaxy.visitedSystems?.[system.id] && !!getStationInSystem(system, galaxy.seed, index)?.services.includes('market'))))
    .map(system => ({ systemId: system.id, name: system.name, isHq: system.id === hqSystemId, distanceLy: unitsToLy(systemDistance(from, system)) }))
    .sort((a, b) => Number(b.isHq) - Number(a.isHq) || a.distanceLy - b.distanceLy);
}
