import type { FleetOrder } from '@/types/faction.types';
import type { FleetWing, PlayerFleet, ShipInstance } from '@/types/game.types';
import { getFleetOrderEtaSeconds, getFleetOrderProgress, getShipOrderEtaSeconds, getShipOrderProgress } from '@/game/systems/fleet/fleet.orders';
import { getWingDispatchShipIds } from '@/game/systems/fleet/wings.logic';
import { tradeRouteStatus } from '@/game/selectors/trade';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, full, plain, span } from '@/ui/features/hq/model/format';
import { largest } from '@/ui/features/hq/model/parts';
import { GO } from '@/ui/features/hq/model/paths';
import { FLEET_COLOR, HQ_COLOR, type HqNow } from '@/ui/features/hq/model/types';
import { describeFleetActivity, describeWingActivity, type FleetActivityTone } from '@/ui/utils/fleetActivity';
import { ROUTE_STATUS } from '@/ui/utils/routeStatus';

/** <summary>A flight: the systems on the way, how much of it is done and how long is left.</summary> */
export interface Flight {
  route: readonly string[];
  fraction: number;
  leftMs: number;
}

/** <summary>What something is doing in a few words and in full, with its colour, its flight and the time left on it.</summary> */
export interface Doing {
  short: string;
  text: string;
  color: string;
  flight: Flight | null;
}

const TONE: Record<FleetActivityTone, string> = {
  cyan: HQ_COLOR.active, amber: '#1f8299', emerald: HQ_COLOR.idle, violet: HQ_COLOR.active, slate: HQ_COLOR.idle, rose: HQ_COLOR.active,
};

function flightOf(order: FleetOrder, legFraction: number, leftSeconds: number): Flight | null {
  const legs = order.route.length - 1;
  if (legs <= 0 || order.currentLeg >= legs) return null;
  return { route: order.route, fraction: Math.min(1, (order.currentLeg + legFraction) / legs), leftMs: leftSeconds * 1000 };
}

function shipFlight(env: HqEnv, ship: ShipInstance): Flight | null {
  const order = ship.fleetOrder;
  return order ? flightOf(order, getShipOrderProgress(env.state, ship, order, env.systems, env.now), getShipOrderEtaSeconds(env.state, ship, order, env.systems, env.now)) : null;
}

/** <summary>The goods a fleet has aboard, most units first.</summary> */
export function aboard(env: HqEnv, fleet: PlayerFleet): Array<[string, number]> {
  const cargo: Record<string, number> = {};
  const add = (goods: Record<string, number>) => { for (const [id, units] of Object.entries(goods)) if (units > 0) cargo[id] = (cargo[id] ?? 0) + units; };
  add(fleet.cargoHold ?? {});
  for (const wing of fleet.wings ?? []) add(wing.cargoHold ?? {});
  add(Object.fromEntries(Object.entries(fleet.freight?.cargo ?? {}).map(([id, lot]) => [id, lot.units])));
  for (const route of env.routes) if (route.fleetId === fleet.id) add({ [route.resourceId]: route.inTransit });
  return largest(Object.entries(cargo), ([, units]) => units);
}

/** <summary>What a fleet has aboard, in words.</summary> */
export function aboardText(env: HqEnv, fleet: PlayerFleet): string {
  const cargo = aboard(env, fleet);
  return cargo.length === 0 ? 'Empty' : `${plain(cargo[0][1])} ${env.good(cargo[0][0])}${cargo.length > 1 ? ` and ${cargo.length - 1} more` : ''}`;
}

/** <summary>True when a fleet mines, fights, explores or carries cargo.</summary> */
export function isWorking(env: HqEnv, fleet: PlayerFleet): boolean {
  const state = env.summaries.get(fleet.id)?.state ?? 'idle';
  return state !== 'idle' && ((!fleet.fleetOrder && state !== 'hauling') || aboard(env, fleet).length > 0);
}

/** <summary>What a fleet is doing now.</summary> */
export function fleetDoing(env: HqEnv, fleet: PlayerFleet): Doing {
  return env.once(`doing:${fleet.id}`, () => {
    const activity = describeFleetActivity(env.state, fleet, env.place);
    const order = fleet.fleetOrder;
    const ships = env.state.systems.fleet.ships;
    const flight = order ? flightOf(order, getFleetOrderProgress(env.state, fleet, ships, order, env.systems, env.now), getFleetOrderEtaSeconds(env.state, fleet, ships, order, env.systems, env.now)) : null;
    const summary = env.summaries.get(fleet.id);
    if (flight && !fleet.combatOrder && !fleet.joinFleetId && summary?.state === 'transit') {
      const loaded = aboard(env, fleet).length > 0;
      const to = env.place(flight.route[flight.route.length - 1]);
      return { short: loaded ? 'Carrying' : 'Flying', text: loaded ? `Carrying ${aboardText(env, fleet)} to ${to}` : `Flying empty to ${to}`, color: loaded ? HQ_COLOR.active : FLEET_COLOR.transit, flight };
    }
    return { short: summary?.state === 'idle' ? 'Idle' : activity.shortLabel, text: activity.detail, color: FLEET_COLOR[summary?.state ?? 'idle'], flight };
  });
}

/** <summary>What a wing is doing now.</summary> */
export function wingDoing(env: HqEnv, fleet: PlayerFleet, wing: FleetWing): Doing {
  const activity = describeWingActivity(env.state, fleet, wing, env.place);
  if (fleet.fleetOrder) return { ...fleetDoing(env, fleet), short: activity.shortLabel, text: activity.detail };
  const lead = env.shipsOf(getWingDispatchShipIds(fleet, wing)).find(ship => ship.fleetOrder);
  const idle = activity.shortLabel === 'Configured' || activity.shortLabel === 'Idle';
  return { short: idle ? 'Idle' : activity.shortLabel, text: activity.detail, color: idle ? HQ_COLOR.idle : TONE[activity.tone], flight: lead ? shipFlight(env, lead) : null };
}

/** <summary>What a ship is doing now: its own flight, or what its wing or fleet does.</summary> */
export function shipDoing(env: HqEnv, ship: ShipInstance): Doing {
  const fleet = ship.fleetId ? env.fleet(ship.fleetId) : undefined;
  const flight = shipFlight(env, ship);
  if (flight) return { short: 'Flying', text: `Flying to ${env.place(ship.fleetOrder?.destinationSystemId ?? ship.systemId)}`, color: FLEET_COLOR.transit, flight };
  const wing = env.wingOfShip(ship);
  if (fleet && wing) return wingDoing(env, fleet, wing);
  if (fleet) return fleetDoing(env, fleet);
  return ship.activity === 'idle'
    ? { short: 'Idle', text: `Parked in ${env.place(ship.systemId)}`, color: HQ_COLOR.idle, flight: null }
    : { short: ship.activity === 'mining' ? 'Mining' : 'Working', text: `Working in ${env.place(ship.systemId)}`, color: HQ_COLOR.active, flight: null };
}

/** <summary>What a fleet does or waits for after what it is doing now.</summary> */
export function fleetNext(env: HqEnv, fleet: PlayerFleet): string {
  const route = env.routes.find(entry => entry.fleetId === fleet.id);
  if (route) return `${route.name}: ${ROUTE_STATUS[tradeRouteStatus(env.state, route)].text.toLowerCase()}`;
  const summary = env.summaries.get(fleet.id);
  if (summary?.stall === 'hold-full') return 'Hold is full';
  if (summary?.stall === 'mined-out') return summary.stallEndsAt ? `Belt is back in ${span(summary.stallEndsAt - env.now)}` : 'Belt is mined out';
  if (summary?.stall === 'no-pilot') return 'Needs a pilot';
  if (fleet.combatOrder) return fleet.combatOrder.type === 'patrol' ? 'Keeps patrolling' : 'Fights until it is done';
  if (fleet.miningOriginSystemId && fleet.miningOriginSystemId !== fleet.currentSystemId) return `Back to ${env.place(fleet.miningOriginSystemId)} to mine`;
  if (summary?.state === 'mining') return `Unloads at ${env.place(env.homeId)}`;
  if (fleet.awayUntil) return `Back at ${clock(fleet.awayUntil, env.now)}`;
  return summary?.state === 'idle' ? 'No orders' : '–';
}

/** <summary>The panel that shows what something is doing, with its flight as a line of systems.</summary> */
export function nowPanel(env: HqEnv, doing: Doing, systemId: string, facts: HqNow['facts']): HqNow {
  const { flight } = doing;
  const stops = flight ? flight.route.map((id, index) => ({ label: env.place(id), go: GO.system(env, id), at: index / (flight.route.length - 1) })) : [];
  return {
    title: doing.short,
    text: doing.text,
    color: doing.color,
    percent: flight ? flight.fraction * 100 : null,
    stops: stops.length > 6 ? [stops[0], stops[stops.length - 1]] : stops,
    place: flight ? undefined : { label: env.place(systemId), go: GO.system(env, systemId) },
    times: flight ? `${span(flight.leftMs)} left, arrives ${clock(env.now + flight.leftMs, env.now)}` : '',
    facts: [...(flight && flight.route.length > 2 ? [{ label: 'Jumps', value: full(flight.route.length - 1) }] : []), ...facts],
  };
}
