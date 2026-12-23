import { payIsk } from '@/game/history/ledger';
import { treeValue } from '@/game/tree/effects';
import { countDesignSales } from '@/game/paths/designs';
import type { CourierShipment, FleetFreight, GameState, PlayerFleet } from '@/types/game.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { findRoute, type RouteResult } from '@/game/galaxy/route.logic';
import { unitVolumeM3, unitsThatFit } from '@/game/resources/cargoVolume';
import { recordRaid } from '@/game/systems/combat/piracy.logic';
import { resolveHoldAmbushes, securityWingShips } from '@/game/systems/combat/combat.logic';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { FLEET_ORDER_JUMP_RANGE_LY, estimatePathSeconds, issueFleetGroupOrder, previewFleetRoute } from '@/game/systems/fleet/fleet.orders';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import { getFleetStoredCargo, hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';
import { getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { calculateDeliverySurcharge, marketTradeValue, recordMarketTrade } from '@/game/systems/market/market.logic';
import {
  depositGoods,
  goodsAt,
  hangarSystemId,
  hasMarketStation,
  lotCost,
  lotUnits,
  splitLots,
  withGoodsAt,
  type GoodsLots,
} from '@/game/systems/market/stationGoods';

function withFleet(state: GameState, fleetId: string, change: Partial<PlayerFleet>): GameState {
  const { fleets } = state.systems.fleet;
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...fleets, [fleetId]: { ...fleets[fleetId], ...change } } } } };
}

function pickLots(lots: GoodsLots, resourceIds: readonly string[]): GoodsLots {
  return Object.fromEntries(Object.entries(lots).filter(([id]) => resourceIds.includes(id)));
}

function allUnits(lots: GoodsLots): Record<string, number> {
  return Object.fromEntries(Object.entries(lots).map(([id, lot]) => [id, lot.units]));
}

/** <summary>What a paid courier would charge to move goods, how long it takes and the way it flies.</summary> */
export interface CourierQuote {
  fee: number;
  /** <summary>The fee as a share of what the goods cost; it grows with the distance and with Dim space and Dark space jumps.</summary> */
  rate: number;
  seconds: number;
  route: RouteResult;
}

/**
 * <summary>Prices a courier for goods between two systems. The fee is a share of what the goods cost, set by the distance and danger of the route and by skills.</summary>
 * <returns>The quote, or null when no route connects the systems or there is nothing to send.</returns>
 */
export function quoteCourier(state: GameState, fromSystemId: string, toSystemId: string, goodsCost: number): CourierQuote | null {
  if (fromSystemId === toSystemId || goodsCost <= 0) return null;
  const route = findRoute(generateGalaxy(state.galaxy.seed), fromSystemId, toSystemId, FLEET_ORDER_JUMP_RANGE_LY, 'shortest');
  if (!route || route.hops === 0) return null;
  const { deliveryRate, deliverySurcharge } = calculateDeliverySurcharge(goodsCost, route);
  const charged = 1 - treeValue(state, 'courierFee');
  return { fee: Math.max(1, Math.round(deliverySurcharge * charged)), rate: deliveryRate * charged, seconds: estimatePathSeconds(state, route.path, 1), route };
}

/** <summary>Whether goods can be brought to a system: HQ, or a station with a market the corporation has visited.</summary> */
export function canReceiveGoods(state: GameState, systemId: string): boolean {
  if (systemId === hangarSystemId(state)) return true;
  return !!state.galaxy.visitedSystems?.[systemId] && hasMarketStation(state, systemId);
}

/**
 * <summary>Hires a courier to take all of the chosen goods waiting at a station to another system. The fee is paid now and added to what the goods cost; couriers never lose cargo.</summary>
 * <returns>The new state, or null when the goods are not there, the destination cannot take them or the corporation cannot pay.</returns>
 */
export function hireCourier(state: GameState, fromSystemId: string, toSystemId: string, resourceIds: readonly string[]): GameState | null {
  const held = goodsAt(state, fromSystemId);
  const goods = pickLots(held, resourceIds);
  const units = lotUnits(goods);
  if (units <= 0 || !canReceiveGoods(state, toSystemId)) return null;
  const cost = lotCost(goods);
  const quote = quoteCourier(state, fromSystemId, toSystemId, cost);
  const credits = state.resources.credits ?? 0;
  if (!quote || credits < quote.fee) return null;
  const shipments = state.systems.market.shipments ?? [];
  const shipmentCount = (state.systems.market.shipmentCount ?? 0) + 1;
  const shipment: CourierShipment = {
    id: `courier-${shipmentCount}`,
    fromSystemId,
    toSystemId,
    goods: Object.fromEntries(Object.entries(goods).map(([id, lot]) => [id, { units: lot.units, cost: lot.cost * (1 + quote.fee / cost) }])),
    fee: quote.fee,
    path: quote.route.path,
    departedAt: state.lastUpdatedAt,
    arrivesAt: state.lastUpdatedAt + Math.round(quote.seconds * 1000),
  };
  const taken = withGoodsAt(state, fromSystemId, splitLots(held, allUnits(goods)).left);
  const paid = payIsk(taken, 'couriers', -quote.fee);
  return {
    ...paid,
    systems: { ...taken.systems, market: { ...taken.systems.market, shipments: [...shipments, shipment], shipmentCount } },
  };
}

/** <summary>Puts down the goods of every courier that has arrived by a moment of game time.</summary> */
export function tickCouriers(state: GameState, nowMs: number): GameState {
  const shipments = state.systems.market.shipments ?? [];
  const arrived = shipments.filter(shipment => shipment.arrivesAt <= nowMs);
  if (arrived.length === 0) return state;
  let s: GameState = {
    ...state,
    systems: { ...state.systems, market: { ...state.systems.market, shipments: shipments.filter(shipment => shipment.arrivesAt > nowMs) } },
  };
  for (const shipment of arrived) s = depositGoods(s, shipment.toSystemId, shipment.goods);
  return s;
}

/**
 * <summary>Sells goods waiting at a station to the market there, at the same prices a trade route gets.</summary>
 * <returns>The new state and the marks earned, or null when there is no market or nothing to sell.</returns>
 */
export function sellGoodsAt(state: GameState, systemId: string, resourceId: string, units: number): { state: GameState; isk: number } | null {
  const held = goodsAt(state, systemId);
  const amount = Math.min(Math.floor(units), Math.floor(held[resourceId]?.units ?? 0));
  if (amount <= 0 || !hasMarketStation(state, systemId)) return null;
  const isk = marketTradeValue(state, resourceId, systemId, amount);
  if (isk <= 0) return null;
  const left = withGoodsAt(state, systemId, splitLots(held, { [resourceId]: amount }).left);
  const lifetimeSold = left.systems.market.lifetimeSold ?? {};
  return {
    isk,
    state: countDesignSales({
      ...payIsk(left, 'trade', isk, { systemId, resourceId }),
      galaxy: recordMarketTrade(left, resourceId, systemId, amount),
      systems: { ...left.systems, market: { ...left.systems.market, lifetimeSold: { ...lifetimeSold, [resourceId]: (lifetimeSold[resourceId] ?? 0) + isk } } },
    }, resourceId, amount),
  };
}

/** <summary>The hold space, in cubic metres, a fleet has free for collected goods.</summary> */
export function freeHoldM3(state: GameState, fleet: PlayerFleet): number {
  const carried = Object.entries(fleet.freight?.cargo ?? {}).reduce((sum, [id, lot]) => sum + lot.units * unitVolumeM3(id), 0);
  return Math.max(0, computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state)) - getFleetStoredCargo(fleet) - carried);
}

/** <summary>Why a fleet cannot be sent to collect goods, in a few words; null when it can.</summary> */
export function freightBlocker(state: GameState, fleet: PlayerFleet): string | null {
  if (fleet.shipIds.length === 0) return 'No ships';
  if (fleet.awayUntil) return 'On an expedition';
  if (fleet.freight) return 'On a freight run';
  if ((state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleet.id && route.enabled)) return 'Flying a trade route';
  if (fleet.combatOrder) return 'In combat';
  if (fleet.joinFleetId) return 'Joining another fleet';
  if (hasDispatchedHaulingWing(fleet)) return 'Haulers are away';
  if (fleet.hqOffloadStartedAt) return 'Unloading ore';
  if (freeHoldM3(state, fleet) < 1) return 'Hold is full';
  return null;
}

/** <summary>What collecting goods with one of the corporation's fleets would take.</summary> */
export interface FreightPlan {
  /** <summary>The hold space free for the goods, in cubic metres.</summary> */
  holdM3: number;
  /** <summary>Trips needed to bring everything.</summary> */
  trips: number;
  /** <summary>Flight time until the last load is delivered.</summary> */
  seconds: number;
  /** <summary>The way flown with the goods aboard.</summary> */
  route: Pick<RouteResult, 'path' | 'hops' | 'totalLy' | 'legSecurity'>;
}

/**
 * <summary>Works out the trips and flight time for a fleet to bring goods from one system to another.</summary>
 * <returns>The plan, or null when the fleet cannot fly it.</returns>
 */
export function planFreight(state: GameState, fleetId: string, fromSystemId: string, toSystemId: string, goods: GoodsLots): FreightPlan | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fromSystemId === toSystemId || lotUnits(goods) <= 0) return null;
  const holdM3 = freeHoldM3(state, fleet);
  if (holdM3 < 1) return null;
  const outbound = fleet.currentSystemId === fromSystemId ? null : previewFleetRoute(state, fleetId, fromSystemId);
  if (fleet.currentSystemId !== fromSystemId && !outbound) return null;
  const atGoods = withFleet(state, fleetId, { currentSystemId: fromSystemId, fleetOrder: null });
  const laden = previewFleetRoute(atGoods, fleetId, toSystemId);
  if (!laden) return null;
  const volume = Object.entries(goods).reduce((sum, [id, lot]) => sum + lot.units * unitVolumeM3(id), 0);
  const trips = Math.max(1, Math.ceil(volume / holdM3 - 1e-9));
  return {
    holdM3,
    trips,
    seconds: (outbound?.totalSeconds ?? 0) + laden.totalSeconds * (2 * trips - 1),
    route: { path: laden.path, hops: laden.hops, totalLy: laden.totalLy, legSecurity: laden.legSecurity },
  };
}

function miningSystemOf(state: GameState, fleet: PlayerFleet): string | null {
  if (fleet.miningOriginSystemId) return fleet.miningOriginSystemId;
  return fleet.shipIds.some(id => state.systems.fleet.ships[id]?.activity === 'mining') ? fleet.currentSystemId : null;
}

/**
 * <summary>Sends a fleet to collect goods waiting at a station and bring them to another system, over as many trips as it takes. A fleet that was mining goes back to its belt afterwards.</summary>
 * <returns>The new state, or null when the fleet is busy, the goods are not there or the destination cannot take them.</returns>
 */
export function sendFleetForGoods(state: GameState, fleetId: string, fromSystemId: string, toSystemId: string, resourceIds: readonly string[]): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || freightBlocker(state, fleet) || !canReceiveGoods(state, toSystemId)) return null;
  const goods = Object.keys(pickLots(goodsAt(state, fromSystemId), resourceIds));
  if (goods.length === 0 || !planFreight(state, fleetId, fromSystemId, toSystemId, pickLots(goodsAt(state, fromSystemId), goods))) return null;
  const freight: FleetFreight = { phase: 'collect', fromSystemId, toSystemId, goods, cargo: {}, ladenPath: null, returnSystemId: miningSystemOf(state, fleet) };
  const readied = withFleet(state, fleetId, { freight, miningOriginSystemId: undefined, arrivalTask: undefined, isScanning: false });
  if (fleet.currentSystemId === fromSystemId) return loadFreight(withFleet(readied, fleetId, { fleetOrder: null }), fleetId, state.lastUpdatedAt);
  return issueFleetGroupOrder(readied, fleetId, fromSystemId, 'shortest');
}

function loadFreight(state: GameState, fleetId: string, nowMs: number): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  const freight = fleet?.freight;
  if (!freight) return null;
  const held = goodsAt(state, freight.fromSystemId);
  let space = freeHoldM3(state, fleet);
  const want: Record<string, number> = {};
  for (const id of freight.goods) {
    const units = Math.min(held[id]?.units ?? 0, unitsThatFit(space, id));
    if (units <= 0) continue;
    want[id] = units;
    space -= units * unitVolumeM3(id);
  }
  if (Object.keys(want).length === 0) return null;
  const departed = issueFleetGroupOrder(state, fleetId, freight.toSystemId, 'shortest', false, nowMs);
  if (!departed) return null;
  const { taken, left } = splitLots(held, want);
  const ladenPath = departed.systems.fleet.fleets[fleetId].fleetOrder?.route ?? null;
  return withFleet(withGoodsAt(departed, freight.fromSystemId, left), fleetId, { freight: { ...freight, phase: 'deliver', cargo: taken, ladenPath } });
}

function finishFreight(state: GameState, fleetId: string, nowMs: number): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  const freight = fleet?.freight;
  if (!freight) return state;
  const backTo = freight.returnSystemId;
  if (!backTo) return withFleet(state, fleetId, { freight: null });
  if (fleet.currentSystemId === backTo) return resumeMining(withFleet(state, fleetId, { freight: null }), fleetId);
  const returning = issueFleetGroupOrder(state, fleetId, backTo, 'shortest', false, nowMs);
  if (!returning) return withFleet(state, fleetId, { freight: null });
  return withFleet(returning, fleetId, { freight: { ...freight, phase: 'return', cargo: {}, ladenPath: null } });
}

function resumeMining(state: GameState, fleetId: string): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  const belts = new Set(getBeltsForSystem(fleet.currentSystemId, state.galaxy.seed));
  const ships = { ...state.systems.fleet.ships };
  for (const shipId of fleet.shipIds) {
    const ship = ships[shipId];
    if (ship?.assignedBeltId && belts.has(ship.assignedBeltId) && ship.activity === 'idle') ships[shipId] = { ...ship, activity: 'mining' };
  }
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } };
}

function unloadOreAtHangar(state: GameState, fleetId: string): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  const resources = { ...state.resources };
  const holds = [fleet.cargoHold ?? {}, ...fleet.wings.filter(wing => !wing.isDispatched).map(wing => wing.cargoHold ?? {})];
  for (const hold of holds) for (const [id, amount] of Object.entries(hold)) if (amount > 0) resources[id] = (resources[id] ?? 0) + amount;
  return withFleet({ ...state, resources }, fleetId, {
    cargoHold: {},
    wings: fleet.wings.map(wing => (wing.isDispatched ? wing : { ...wing, cargoHold: {} })),
  });
}

function unloadFreight(state: GameState, fleetId: string, nowMs: number): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  const freight = fleet.freight!;
  const here = fleet.currentSystemId;
  const path = freight.ladenPath ?? [];
  const stop = path.indexOf(here);
  const reached = stop < 0 ? path : path.slice(0, stop + 1);
  const ambush = resolveHoldAmbushes(state, fleetId, reached, allUnits(freight.cargo), securityWingShips, `${fleetId}|freight|${Math.floor(nowMs / 60_000)}`, nowMs);
  let s = recordRaid(ambush.state, fleetId, ambush.reports, ambush.lost);
  s = depositGoods(s, here, splitLots(freight.cargo, ambush.hold).taken);
  s = withFleet(s, fleetId, { freight: { ...freight, cargo: {}, ladenPath: null } });
  if (here === hangarSystemId(s)) s = unloadOreAtHangar(s, fleetId);
  if (here !== freight.toSystemId) return withFleet(s, fleetId, { freight: null });
  const waiting = goodsAt(s, freight.fromSystemId);
  if (freight.goods.some(id => (waiting[id]?.units ?? 0) >= 1)) {
    const again = issueFleetGroupOrder(s, fleetId, freight.fromSystemId, 'shortest', false, nowMs);
    if (again) return withFleet(again, fleetId, { freight: { ...freight, phase: 'collect', cargo: {}, ladenPath: null } });
  }
  return finishFreight(s, fleetId, nowMs);
}

function freightTarget(freight: FleetFreight): string | null | undefined {
  if (freight.phase === 'collect') return freight.fromSystemId;
  return freight.phase === 'deliver' ? freight.toSystemId : freight.returnSystemId;
}

/**
 * <summary>Moves every fleet's freight run on: loads at the goods, unloads at the destination, flies again while goods remain, then goes back to its belt. An empty fleet sent elsewhere drops the run. A loaded fleet that stops early unloads at the first station or HQ it stops at, and pirates along the way are settled when it unloads.</summary>
 * <param name="nowMs">The game time at the end of the tick; new legs depart then.</param>
 */
export function tickFreight(state: GameState, nowMs: number): GameState {
  let s = state;
  for (const fleetId of Object.keys(state.systems.fleet.fleets)) {
    const fleet = s.systems.fleet.fleets[fleetId];
    const freight = fleet?.freight;
    if (!freight) continue;
    const laden = lotUnits(freight.cargo) > 0;
    const heading = fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId;
    if (!laden && (fleet.combatOrder || (freight.phase !== 'deliver' && heading !== freightTarget(freight)))) {
      s = withFleet(s, fleetId, { freight: null });
      continue;
    }
    if (fleet.fleetOrder) continue;
    if (laden) {
      const here = fleet.currentSystemId;
      if (here === hangarSystemId(s) || here === freight.toSystemId || hasMarketStation(s, here)) s = unloadFreight(s, fleetId, nowMs);
      continue;
    }
    if (freight.phase === 'collect') s = loadFreight(s, fleetId, nowMs) ?? finishFreight(s, fleetId, nowMs);
    else s = finishFreight(s, fleetId, nowMs);
  }
  return s;
}
