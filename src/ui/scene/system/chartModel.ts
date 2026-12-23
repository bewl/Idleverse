import type { CelestialBody, StarSystem } from '@/types/galaxy.types';
import type { SystemNeighbour } from '@/game/selectors/systemLanes';

/** <summary>A place on the chart: across, up, and away, with the star at the middle.</summary> */
export type ChartPoint = readonly [number, number, number];

/** <summary>Something on the chart that can be picked.</summary> */
export type SystemSelection =
  | { kind: 'body'; id: string }
  | { kind: 'anomaly'; id: string }
  | { kind: 'fleet'; id: string }
  | { kind: 'gate'; id: string }
  | { kind: 'station' }
  | { kind: 'outpost' };

/** <summary>A planet placed on its orbit, with its moons.</summary> */
export interface ChartPlanet {
  body: CelestialBody;
  orbit: number;
  at: ChartPoint;
  size: number;
  moons: number;
}

/** <summary>One ore's share of a belt. Each rock is six numbers: its place, how bright and how big it is, and its rank from 0 to 1. Rocks ranked above the ore left are not drawn.</summary> */
export interface ChartBand {
  beltId: string;
  color: string;
  rocks: Float32Array;
  count: number;
}

/** <summary>An asteroid belt as bands of rock, one per ore.</summary> */
export interface ChartBelt {
  body: CelestialBody;
  orbit: number;
  halfWidth: number;
  bands: ChartBand[];
}

/** <summary>The way to a neighbouring system, at the edge of the chart.</summary> */
export interface ChartGate {
  neighbour: SystemNeighbour;
  at: ChartPoint;
  far: ChartPoint;
}

/** <summary>Everything on a system's chart that does not move.</summary> */
export interface SystemChartModel {
  systemId: string;
  starColor: string;
  starType: StarSystem['starType'];
  planets: ChartPlanet[];
  belts: ChartBelt[];
  station: ChartPoint;
  outpost: ChartPoint;
}

/** <summary>How far from the star the edge of the chart is.</summary> */
export const CHART_EDGE = 455;

/** <summary>How many numbers describe one rock in a belt.</summary> */
export const ROCK_STRIDE = 6;

const INNER_ORBIT = 112;
const OUTER_ORBIT = 385;
const STATION_ORBIT = 72;
const GATE_REACH = 640;
const EVEN_SPACING = 0.5;
const MAX_BAND = 13;
const ROCKS_PER_RADIUS = 9;
const MAX_ROCKS = 2200;

const ORE_COLOR: Record<string, string> = {
  'belt-ferrock': '#d9a07c',
  'belt-corite': '#9fb6d2',
  'belt-silisite': '#c9d3e0',
  'belt-platonite': '#8fb5a8',
  'belt-darkstone': '#9a90c4',
  'belt-hematite': '#cf7468',
  'belt-voidite': '#7d8fe0',
  'belt-ionite': '#6fc3d6',
  'belt-arkonite': '#d8c06a',
  'belt-crokitite': '#b9d68a',
};

function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seeded(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** <summary>A stable number between 0 and 1 for any text, so the same system always looks the same.</summary> */
export function stableUnit(text: string): number {
  return seeded(hashString(text))();
}

/** <summary>The colour an ore's rocks are drawn in.</summary> */
export function oreColor(beltId: string): string {
  return ORE_COLOR[beltId] ?? '#aab4c4';
}

/** <summary>One text for a pick, so two picks can be compared.</summary> */
export function selectionKey(selection: SystemSelection): string {
  return 'id' in selection ? `${selection.kind}:${selection.id}` : selection.kind;
}

/** <summary>The point at a distance and angle from the star, in the plane of the orbits unless raised.</summary> */
export function onOrbit(radius: number, angle: number, height = 0): ChartPoint {
  return [radius * Math.cos(angle), height, radius * Math.sin(angle)];
}

/**
 * <summary>Spreads real orbit distances over the chart. Half the spacing follows the real gaps and half is even, so close orbits stay readable and the order never changes.</summary>
 * <param name="radii">The real distances, in any order and possibly repeated.</param>
 * <returns>The chart distance for each real one.</returns>
 */
export function chartOrbits(radii: readonly number[]): Map<number, number> {
  const sorted = [...new Set(radii)].sort((a, b) => a - b);
  const low = sorted[0];
  const span = sorted[sorted.length - 1] - low;
  return new Map(sorted.map((radius, index) => {
    if (span <= 0) return [radius, (INNER_ORBIT + OUTER_ORBIT) / 2];
    const share = ((radius - low) / span) * (1 - EVEN_SPACING) + (index / (sorted.length - 1)) * EVEN_SPACING;
    return [radius, INNER_ORBIT + share * (OUTER_ORBIT - INNER_ORBIT)];
  }));
}

function bandOf(system: StarSystem, body: CelestialBody, beltId: string, orbit: number, halfWidth: number): ChartBand {
  const random = seeded(hashString(`${system.id}:${body.id}:${beltId}`));
  const count = Math.min(MAX_ROCKS, Math.round(orbit * ROCKS_PER_RADIUS * Math.sqrt(halfWidth / MAX_BAND)));
  const rocks = new Float32Array(count * ROCK_STRIDE);
  for (let index = 0; index < count; index += 1) {
    const radius = orbit + (random() + random() - 1) * halfWidth;
    const angle = random() * Math.PI * 2;
    rocks.set([radius * Math.cos(angle), (random() + random() - 1) * 6, radius * Math.sin(angle), 0.35 + random() * 0.65, random() < 0.05 ? 1.9 : 1, random()], index * ROCK_STRIDE);
  }
  return { beltId, color: oreColor(beltId), rocks, count };
}

/** <summary>Builds a system's chart. The result depends only on the system, so it always looks the same.</summary> */
export function buildSystemChart(system: StarSystem): SystemChartModel {
  const orbiting = system.bodies.filter(body => body.type !== 'moon');
  const orbits = chartOrbits(orbiting.map(body => body.orbitRadius));
  const all = [...orbits.values()].sort((a, b) => a - b);
  const room = (orbit: number) => Math.min(...all.filter(other => other !== orbit).map(other => Math.abs(other - orbit)), MAX_BAND * 5);

  const planets = orbiting.filter(body => body.type !== 'asteroid-belt').map<ChartPlanet>(body => {
    const orbit = orbits.get(body.orbitRadius)!;
    return {
      body,
      orbit,
      at: onOrbit(orbit, stableUnit(`${system.id}:${body.id}`) * Math.PI * 2),
      size: 3 + body.size * 0.32,
      moons: system.bodies.filter(other => other.type === 'moon' && other.id.startsWith(`${body.id}-moon`)).length,
    };
  });

  const belts = orbiting.filter(body => body.type === 'asteroid-belt').map<ChartBelt>(body => {
    const orbit = orbits.get(body.orbitRadius)!;
    const halfWidth = Math.min(MAX_BAND * 2, room(orbit) * 0.42);
    const share = halfWidth / Math.max(1, body.beltIds.length);
    return {
      body,
      orbit,
      halfWidth,
      bands: body.beltIds.map((beltId, index) => bandOf(system, body, beltId, orbit + (index - (body.beltIds.length - 1) / 2) * share * 2, share)),
    };
  });

  const dock = stableUnit(`${system.id}:station`) * Math.PI * 2;
  return {
    systemId: system.id,
    starColor: system.starColor,
    starType: system.starType,
    planets,
    belts,
    station: onOrbit(STATION_ORBIT, dock),
    outpost: onOrbit(STATION_ORBIT, dock + Math.PI * 0.7),
  };
}

/** <summary>Places each neighbour at the edge of the chart, in the direction it lies on the galaxy map.</summary> */
export function placeGates(neighbours: readonly SystemNeighbour[]): ChartGate[] {
  return neighbours.map(neighbour => ({
    neighbour,
    at: [neighbour.dirX * CHART_EDGE, 0, neighbour.dirY * CHART_EDGE],
    far: [neighbour.dirX * GATE_REACH, 0, neighbour.dirY * GATE_REACH],
  }));
}

/** <summary>Where an anomaly sits: out past most of the planets, at a stable angle.</summary> */
export function anomalyPoint(anomalyId: string): ChartPoint {
  return onOrbit(CHART_EDGE * (0.68 + stableUnit(`${anomalyId}:reach`) * 0.2), stableUnit(`${anomalyId}:angle`) * Math.PI * 2, 8);
}

/** <summary>Where a fleet works or waits: on the belt it mines, beside the signal it scans, or parked by the station.</summary> */
export function fleetPoint(chart: SystemChartModel, beltBodyId: string | null, signalId: string | null, slot: number): ChartPoint {
  const belt = beltBodyId ? chart.belts.find(entry => entry.body.id === beltBodyId) : null;
  if (belt) return onOrbit(belt.orbit, stableUnit(`${chart.systemId}:${belt.body.id}:dig`) * Math.PI * 2 + slot * 0.55, 4);
  if (signalId) {
    const [x, y, z] = anomalyPoint(signalId);
    const angle = Math.atan2(z, x) + 0.17 + slot * 0.14;
    return onOrbit(Math.hypot(x, z) - 18, angle, y);
  }
  const angle = Math.atan2(chart.station[2], chart.station[0]) + 0.6 + slot * 0.45;
  return onOrbit(STATION_ORBIT + 6, angle, 2);
}

/** <summary>The point part of the way between two places.</summary> */
export function between(from: ChartPoint, to: ChartPoint, share: number): ChartPoint {
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
}
