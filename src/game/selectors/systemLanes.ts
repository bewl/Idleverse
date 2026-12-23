import type { PlayerFleet } from '@/types/game.types';
import type { StarSystem, StarType, SystemSecurity } from '@/types/galaxy.types';
import { chartedName, isCharted, type ChartKnowledge } from '@/game/galaxy/charted';
import { generateGalaxy, systemDistance } from '@/game/galaxy/galaxy.gen';
import { jumpGraph } from '@/game/galaxy/jumpGraph';
import { lyToUnits, unitsToLy } from '@/game/galaxy/route.logic';
import { convoyPosition, type NpcLaneLine } from '@/game/selectors/convoys';
import { FLEET_ORDER_JUMP_RANGE_LY } from '@/game/systems/fleet/fleet.orders';

/** <summary>A system as seen from another, with the way to it.</summary> */
export interface SystemNeighbour {
  id: string;
  /** <summary>What the player may call it: its name once charted, otherwise a placeholder.</summary> */
  name: string;
  charted: boolean;
  distanceLy: number;
  /** <summary>True when a fleet gets there in a single jump.</summary> */
  oneJump: boolean;
  /** <summary>The way to it on the galaxy map, as a direction of length one.</summary> */
  dirX: number;
  dirY: number;
  starColor: string;
  starType: StarType;
  security: SystemSecurity;
  hasStation: boolean;
}

/** <summary>A fleet flying in or out of a system along the lane to a neighbour.</summary> */
export interface FleetLeg {
  fleetId: string;
  neighbourId: string;
  outbound: boolean;
  departedAt: number;
  durationMs: number;
}

/** <summary>An NPC convoy seen inside a system, on its way in or out.</summary> */
export interface LaneTrader {
  key: string;
  neighbourId: string;
  /** <summary>How far along the lane it is, from 0 at the station to 1 at the edge of the system.</summary> */
  along: number;
  outbound: boolean;
  laden: boolean;
  color: string;
  corpLabel: string;
  goodName: string;
}

/** <summary>The most neighbours shown around a system before lanes in use are added.</summary> */
export const MAX_NEIGHBOURS = 8;

const MIN_GAP_RADIANS = 0.42;
const LANE_SHARE = 0.2;

function angleBetween(a: { dirX: number; dirY: number }, b: { dirX: number; dirY: number }): number {
  return Math.acos(Math.max(-1, Math.min(1, a.dirX * b.dirX + a.dirY * b.dirY)));
}

/** <summary>What the player may know of one system as seen from another, however far apart they are.</summary> */
export function systemSeenFrom(galaxy: ChartKnowledge, from: StarSystem, to: StarSystem): SystemNeighbour {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return {
    id: to.id,
    name: chartedName(galaxy, to),
    charted: isCharted(galaxy, to.id),
    distanceLy: unitsToLy(systemDistance(from, to)),
    oneJump: systemDistance(from, to) <= lyToUnits(FLEET_ORDER_JUMP_RANGE_LY),
    dirX: dx / length,
    dirY: dy / length,
    starColor: to.starColor,
    starType: to.starType,
    security: to.security,
    hasStation: to.stationId !== null,
  };
}

/**
 * <summary>The systems one fleet jump away, nearest first, leaving out any that would sit almost on top of a nearer one.</summary>
 * <param name="galaxy">The galaxy seed and which systems the player knows.</param>
 * <param name="system">The system to look around.</param>
 * <param name="inUse">Ids of systems that must be included because something is flying to or from them.</param>
 */
export function systemNeighbours(galaxy: ChartKnowledge & { seed: number }, system: StarSystem, inUse: readonly string[] = []): SystemNeighbour[] {
  const systems = generateGalaxy(galaxy.seed);
  const graph = jumpGraph(systems, lyToUnits(FLEET_ORDER_JUMP_RANGE_LY));
  const index = graph.indexById.get(system.id);
  const near = (index === undefined ? [] : graph.neighbours[index])
    .map(at => systemSeenFrom(galaxy, system, graph.systems[at]))
    .sort((a, b) => a.distanceLy - b.distanceLy || (a.id < b.id ? -1 : 1));
  const chosen: SystemNeighbour[] = [];
  for (const id of new Set(inUse)) {
    const known = near.find(entry => entry.id === id);
    const at = graph.indexById.get(id);
    if (known) chosen.push(known);
    else if (at !== undefined && id !== system.id) chosen.push(systemSeenFrom(galaxy, system, graph.systems[at]));
  }
  for (const entry of near) {
    if (chosen.length >= MAX_NEIGHBOURS) break;
    if (chosen.every(other => angleBetween(entry, other) >= MIN_GAP_RADIANS)) chosen.push(entry);
  }
  return chosen.sort((a, b) => a.distanceLy - b.distanceLy || (a.id < b.id ? -1 : 1));
}

/**
 * <summary>The lane a fleet is on as seen from a system: leaving it, or in the second half of a jump into it. Null when the fleet is not flying in or out of that system.</summary>
 * <param name="now">The time now, in ms.</param>
 */
export function fleetLegAt(fleet: PlayerFleet, systemId: string, now: number): FleetLeg | null {
  const order = fleet.fleetOrder;
  if (!order || !order.legDurationSeconds || order.legDepartedAt <= 0) return null;
  const fromId = order.route[order.currentLeg];
  const toId = order.route[order.currentLeg + 1];
  if (!fromId || !toId) return null;
  const leg = { fleetId: fleet.id, departedAt: order.legDepartedAt, durationMs: order.legDurationSeconds * 1000 };
  if (fromId === systemId) return { ...leg, neighbourId: toId, outbound: true };
  if (toId === systemId && now >= leg.departedAt + leg.durationMs / 2) return { ...leg, neighbourId: fromId, outbound: false };
  return null;
}

/** <summary>How far along the lane a fleet is, from 0 at the station to 1 at the edge. The first half of a jump is spent leaving, the second half arriving.</summary> */
export function legAlong(leg: FleetLeg, now: number): number {
  const done = Math.max(0, Math.min(1, (now - leg.departedAt) / leg.durationMs));
  return leg.outbound ? Math.min(1, done * 2) : Math.min(1, (1 - done) * 2);
}

/** <summary>The neighbour that lies closest to the direction of a farther system, or null when there are none.</summary> */
export function neighbourToward(neighbours: readonly SystemNeighbour[], from: StarSystem, to: StarSystem): SystemNeighbour | null {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const way = { dirX: (to.x - from.x) / length, dirY: (to.y - from.y) / length };
  return neighbours.reduce<SystemNeighbour | null>((best, entry) => (!best || angleBetween(entry, way) < angleBetween(best, way) ? entry : best), null);
}

/**
 * <summary>The NPC convoys inside a system now: those in the first or last stretch of a route that loads or unloads there. A route to a farther system uses the lane that points closest to it.</summary>
 * <param name="lines">The NPC routes that touch the system.</param>
 * <param name="laneOf">The neighbour each route's other end is reached through, keyed by route id.</param>
 */
export function laneTraders(system: StarSystem, lines: readonly NpcLaneLine[], laneOf: ReadonlyMap<string, string>, now: number): LaneTrader[] {
  return lines.flatMap(line => {
    const neighbourId = laneOf.get(line.id);
    if (!neighbourId) return [];
    return line.offsets.flatMap((offset, index) => {
      const at = convoyPosition(line, offset, now);
      const outbound = at.fromId === system.id;
      const along = (outbound ? at.progress : 1 - at.progress) / LANE_SHARE;
      if (along > 1) return [];
      return [{ key: `${line.id}#${index}`, neighbourId, along, outbound, laden: at.laden, color: line.color, corpLabel: line.corpLabel, goodName: line.goodName }];
    });
  });
}
