import type { SystemSecurity } from '@/types/galaxy.types';
import { mulberry32 } from '@/game/utils/prng';
import { FACTION_RELATIONS } from '@/game/systems/factions/faction.config';

/** <summary>How developed a region is, set by how many region links it sits from the core: the core, the settled heartland around it, the frontier beyond, and remote territory at the edge.</summary> */
export type RegionCharacter = 'core' | 'heartland' | 'frontier' | 'remote';

/** <summary>How freely ships may jump across the border between two neighbouring regions: anywhere in range, only along a few corridor stretches, only between a few gate pairs, or not at all.</summary> */
export type BorderPermeability = 'open' | 'restricted' | 'gated' | 'closed';

/** <summary>How the holders of two neighbouring regions regard each other: one holder on both sides, friends, neither, rivals, or at least one side unclaimed.</summary> */
export type BorderRelation = 'same' | 'friendly' | 'neutral' | 'rival' | 'unclaimed';

/** <summary>Every setting the galaxy layout is generated from. Distances are in light-years.</summary> */
export interface GalaxyLayoutConfig {
  systemCount: number;
  widthLY: number;
  regionCount: number;
  /** <summary>The radius of an average region before its character scales it.</summary> */
  regionRadiusLY: number;
  /** <summary>Each character's region radius as a share of the average.</summary> */
  regionScale: Record<RegionCharacter, readonly [number, number]>;
  /** <summary>Each character's share of stars, relative to its area: settled space is packed, remote space thin.</summary> */
  regionDensity: Record<RegionCharacter, number>;
  /** <summary>How far apart neighbouring region anchors sit, as a share of their two radii added together. Below 1 their footprints overlap.</summary> */
  anchorOverlap: readonly [number, number];
  /** <summary>The share of remote regions set apart from the rest by open space, joined only by a thin corridor.</summary> */
  remoteIsolation: number;
  /** <summary>The empty gap around an isolated remote region.</summary> */
  isolationGapLY: readonly [number, number];
  /** <summary>How strongly growth follows the galaxy's main axis, from 0 for any direction to 1 for only along it.</summary> */
  axisBias: number;
  /** <summary>The coherent noise that varies star density: its feature size, where it falls to an empty void, how softly voids fade in, and how much it varies density elsewhere.</summary> */
  densityNoise: { scaleLY: number; voidBelow: number; voidSoftness: number; contrast: number };
  /** <summary>How far region borders wander from where the regions' shapes alone would put them, and the size of the wandering.</summary> */
  borderWarp: { distanceLY: number; scaleLY: number };
  /** <summary>Pieces of a region smaller than this, cut off inside another region, join the region around them.</summary> */
  minRegionFragment: number;
  /** <summary>The average number of systems in a constellation.</summary> */
  constellationSize: number;
  /** <summary>How unevenly systems are shared between constellations; 0 makes them all the same size.</summary> */
  constellationSizeSpread: number;
  /** <summary>The closest two constellation seeds may be.</summary> */
  constellationSpacingLY: number;
  minSpacingLY: number;
  /** <summary>The jump range every system must be reachable at.</summary> */
  baseJumpLY: number;
  /** <summary>The gap between systems strung along a corridor to an isolated region.</summary> */
  corridorSpacingLY: number;
  /** <summary>How far the galaxy rises and falls from the galactic plane across the map, the size of those swells, how far single systems stray from them, and the limit, as shares of the full height range.</summary> */
  heightSpread: { field: number; scaleLY: number; system: number; max: number };
  /** <summary>Systems held back to repair connectivity, then spread near existing systems.</summary> */
  reserveSystems: number;
  /** <summary>Who may hold a region of each character. Regions of one character take turns through the list; the core always takes the first entry for core regions. Null leaves a region unclaimed.</summary> */
  regionOwners: Record<RegionCharacter, ReadonlyArray<string | null>>;
  /** <summary>How each pair of holders regards each other. A pair that is not listed counts as neutral.</summary> */
  ownerRelations: Readonly<Record<string, Readonly<Record<string, 'friendly' | 'neutral' | 'rival'>>>>;
  /** <summary>How often each kind of border is chosen for each relationship between the holders on either side. Security plays no part.</summary> */
  borderPermeability: Record<BorderRelation, Record<BorderPermeability, number>>;
  /** <summary>The chance that a border is restricted or closed whatever the holders think of each other, by a hazard such as a nebula or a dead zone.</summary> */
  hazardBorderChance: number;
  /** <summary>Borders shorter than this many jump links stay open: they are narrow already.</summary> */
  minRestrictedBorderLinks: number;
  /** <summary>How many corridor stretches a restricted border allows, and how wide each is.</summary> */
  borderCorridors: { count: readonly [number, number]; widthLY: number };
  /** <summary>How many gate pairs a gated border allows.</summary> */
  borderGates: readonly [number, number];
  /** <summary>Shares of systems in Lit space and Dim space; the rest are Dark space.</summary> */
  securityShare: { highsec: number; lowsec: number };
  /** <summary>How many jumps civilisation's influence carries before fading to about a third.</summary> */
  influenceJumps: number;
  /** <summary>Extra jumps' worth of fading when influence crosses into a region of each kind.</summary> */
  borderInfluenceCost: Record<RegionCharacter, number>;
  /** <summary>How much faster influence fades in each kind of region.</summary> */
  influenceFade: Record<RegionCharacter, number>;
  /** <summary>How much of a system's influence comes from its constellation's average rather than its own, so security changes by constellation rather than in rings.</summary> */
  constellationInfluenceShare: number;
  /** <summary>How many settled constellations become Dim space pockets.</summary> */
  lowsecPockets: number;
}

/** <summary>The galaxy layout every game uses.</summary> */
export const DEFAULT_GALAXY_LAYOUT: GalaxyLayoutConfig = {
  systemCount: 4000,
  widthLY: 780,
  regionCount: 13,
  regionRadiusLY: 78,
  regionScale: { core: [1.15, 1.25], heartland: [0.9, 1.15], frontier: [0.75, 1.05], remote: [0.55, 0.8] },
  regionDensity: { core: 1.35, heartland: 1.15, frontier: 0.95, remote: 0.7 },
  anchorOverlap: [0.6, 0.85],
  remoteIsolation: 0.4,
  isolationGapLY: [22, 38],
  axisBias: 0.65,
  densityNoise: { scaleLY: 90, voidBelow: 0.3, voidSoftness: 0.1, contrast: 0.55 },
  borderWarp: { distanceLY: 30, scaleLY: 110 },
  minRegionFragment: 14,
  constellationSize: 26,
  constellationSizeSpread: 0.5,
  constellationSpacingLY: 24,
  minSpacingLY: 4.8,
  baseJumpLY: 15,
  corridorSpacingLY: 11,
  heightSpread: { field: 0.16, scaleLY: 220, system: 0.04, max: 0.28 },
  reserveSystems: 120,
  regionOwners: {
    core: ['concordat'],
    heartland: ['veldris', 'covenant', 'concordat'],
    frontier: ['syndicate', 'veldris', 'covenant', null],
    remote: ['syndicate', null, 'covenant', null],
  },
  ownerRelations: FACTION_RELATIONS,
  borderPermeability: {
    same: { open: 0.88, restricted: 0.08, gated: 0.04, closed: 0 },
    friendly: { open: 0.72, restricted: 0.18, gated: 0.1, closed: 0 },
    neutral: { open: 0.45, restricted: 0.25, gated: 0.22, closed: 0.08 },
    rival: { open: 0.05, restricted: 0.3, gated: 0.45, closed: 0.2 },
    unclaimed: { open: 0.82, restricted: 0.1, gated: 0.08, closed: 0 },
  },
  hazardBorderChance: 0.07,
  minRestrictedBorderLinks: 8,
  borderCorridors: { count: [1, 3], widthLY: 16 },
  borderGates: [1, 2],
  securityShare: { highsec: 0.3, lowsec: 0.26 },
  influenceJumps: 9,
  borderInfluenceCost: { core: 0, heartland: 1, frontier: 4, remote: 6 },
  influenceFade: { core: 0.8, heartland: 1, frontier: 1.4, remote: 2.1 },
  constellationInfluenceShare: 0.7,
  lowsecPockets: 2,
};

/** <summary>One region of the generated galaxy.</summary> */
export interface LayoutRegion {
  index: number;
  character: RegionCharacter;
  /** <summary>Region links between this region and the core.</summary> */
  depth: number;
  parent: number | null;
  /** <summary>True for a remote region set apart by open space.</summary> */
  isolated: boolean;
  /** <summary>Who holds the region, or null when it is unclaimed.</summary> */
  owner: string | null;
  /** <summary>The region's anchor, in normalised galaxy units.</summary> */
  x: number;
  y: number;
  radius: number;
}

/** <summary>One constellation of the generated galaxy.</summary> */
export interface LayoutConstellation {
  index: number;
  region: number;
  /** <summary>The average position of its systems, in normalised galaxy units.</summary> */
  x: number;
  y: number;
}

/** <summary>The border between two neighbouring regions and how ships may cross it.</summary> */
export interface LayoutBorder {
  /** <summary>The two regions, lower index first.</summary> */
  regions: readonly [number, number];
  permeability: BorderPermeability;
  /** <summary>How the holders on either side regard each other.</summary> */
  relation: BorderRelation;
  /** <summary>True when a hazard, not the holders, restricts or closes the border.</summary> */
  hazard: boolean;
  /** <summary>How many pairs of systems on either side are within the base jump range of each other.</summary> */
  length: number;
  /** <summary>For restricted and gated borders, the system pairs that may still jump across, by system index. Empty for open and closed borders.</summary> */
  crossings: Array<readonly [number, number]>;
}

/** <summary>Why a system's security differs from what civilisation's reach alone would give it.</summary> */
export type SecurityException = 'patrolled-crossing' | 'lowsec-pocket' | 'remote-outpost';

/** <summary>The generated shape of a galaxy: where every system sits, which region and constellation it belongs to, how its borders may be crossed, and how safe each system is.</summary> */
export interface GalaxyLayout {
  config: GalaxyLayoutConfig;
  regions: LayoutRegion[];
  constellations: LayoutConstellation[];
  borders: LayoutBorder[];
  /** <summary>Pairs of region indexes whose border can be crossed somewhere.</summary> */
  regionLinks: Array<readonly [number, number]>;
  /** <summary>Per system, in index order; the first is home.</summary> */
  systems: Array<{
    x: number;
    y: number;
    z: number;
    region: number;
    constellation: number;
    corridor: boolean;
    influence: number;
    security: SystemSecurity;
    exception: SecurityException | null;
  }>;
}

interface Point { x: number; y: number }
interface Lobe { x: number; y: number; angle: number; major: number; minor: number; weight: number }
interface DraftRegion { character: RegionCharacter; depth: number; parent: number | null; isolated: boolean; owner: string | null; x: number; y: number; radius: number; lobes: Lobe[]; strength: number }
interface DraftSystem { x: number; y: number; region: number; constellation: number; corridor: boolean }
interface DraftBorder { a: number; b: number; edges: Array<[number, number]>; permeability: BorderPermeability; relation: BorderRelation; hazard: boolean; crossings: Set<string> }

const CHARACTER_BY_DEPTH: RegionCharacter[] = ['core', 'heartland', 'frontier', 'remote'];
const PERMEABILITY_ORDER: BorderPermeability[] = ['open', 'restricted', 'gated', 'closed'];

function gaussian(rng: () => number): number {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function between(rng: () => number, range: readonly [number, number]): number {
  return range[0] + (range[1] - range[0]) * rng();
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function pairKey(i: number, j: number): string {
  return i < j ? `${i}:${j}` : `${j}:${i}`;
}

function makeNoise(seed: number): (x: number, y: number) => number {
  const hash = (ix: number, iy: number) => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const value = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * sx;
    const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * sx;
    return top + (bottom - top) * sy;
  };
  return (x, y) => value(x, y) * 0.55 + value(x * 2.03 + 17.1, y * 2.03 - 9.4) * 0.3 + value(x * 4.1 - 3.3, y * 4.1 + 5.7) * 0.15;
}

class SpatialGrid {
  private readonly cells = new Map<number, number[]>();

  constructor(private readonly cellSize: number) {}

  private key(cx: number, cy: number): number {
    return (cx + 4096) * 8192 + (cy + 4096);
  }

  add(index: number, point: Point): void {
    const key = this.key(Math.floor(point.x / this.cellSize), Math.floor(point.y / this.cellSize));
    const cell = this.cells.get(key);
    if (cell) cell.push(index); else this.cells.set(key, [index]);
  }

  near(point: Point, radius: number, visit: (index: number) => boolean | void): boolean {
    const reach = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(point.x / this.cellSize);
    const cy = Math.floor(point.y / this.cellSize);
    for (let ox = -reach; ox <= reach; ox++) {
      for (let oy = -reach; oy <= reach; oy++) {
        for (const index of this.cells.get(this.key(cx + ox, cy + oy)) ?? []) {
          if (visit(index) === true) return true;
        }
      }
    }
    return false;
  }
}

class MinHeap {
  private readonly items: Array<[number, number]> = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, value: number): void {
    const items = this.items;
    items.push([cost, value]);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent][0] <= items[i][0]) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop(): [number, number] {
    const items = this.items;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1, right = left + 1;
        let smallest = i;
        if (left < items.length && items[left][0] < items[smallest][0]) smallest = left;
        if (right < items.length && items[right][0] < items[smallest][0]) smallest = right;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

function growRegions(rng: () => number, config: GalaxyLayoutConfig): DraftRegion[] {
  const limit = config.widthLY * 0.48;
  const axis = rng() * Math.PI;
  const scaleFor = (character: RegionCharacter) => config.regionRadiusLY * between(rng, config.regionScale[character]);
  const regions: DraftRegion[] = [{ character: 'core', depth: 0, parent: null, isolated: false, owner: null, x: 0, y: 0, radius: scaleFor('core'), lobes: [], strength: 1.1 }];
  const children = [0];
  let failures = 0;
  while (regions.length < config.regionCount && failures < 4000) {
    const weights = regions.map((region, index) => (region.depth >= 3 || region.isolated ? 0 : (index === 0 ? 1.4 : 1) / (1 + children[index] * 0.9)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let pick = rng() * total;
    let parentIndex = 0;
    for (let i = 0; i < weights.length; i++) {
      pick -= weights[i];
      if (pick <= 0) { parentIndex = i; break; }
    }
    const parent = regions[parentIndex];
    const depth = parent.depth + 1;
    const character = CHARACTER_BY_DEPTH[Math.min(depth, CHARACTER_BY_DEPTH.length - 1)];
    const radius = scaleFor(character);
    const isolated = character === 'remote' && rng() < config.remoteIsolation;
    const grand = parent.parent !== null ? regions[parent.parent] : null;
    const outward = grand
      ? Math.atan2(parent.y - grand.y, parent.x - grand.x) + gaussian(rng) * 0.75
      : rng() < config.axisBias ? axis + (rng() < 0.5 ? 0 : Math.PI) + gaussian(rng) * 0.5 : rng() * Math.PI * 2;
    const reach = isolated ? parent.radius + radius + between(rng, config.isolationGapLY) : (parent.radius + radius) * between(rng, config.anchorOverlap);
    const x = parent.x + Math.cos(outward) * reach;
    const y = parent.y + Math.sin(outward) * reach;
    const inside = Math.abs(x) + radius * 0.8 <= limit && Math.abs(y) + radius * 0.8 <= limit;
    const clear = regions.every(other => {
      const gap = Math.hypot(other.x - x, other.y - y);
      if (isolated || other.isolated) return gap >= other.radius + radius + config.isolationGapLY[0];
      return gap >= (other.radius + radius) * config.anchorOverlap[0];
    });
    if (!inside || !clear) { failures++; continue; }
    regions.push({ character, depth, parent: parentIndex, isolated, owner: null, x, y, radius, lobes: [], strength: 0.85 + rng() * 0.3 });
    children.push(0);
    children[parentIndex]++;
  }
  const turn: Record<RegionCharacter, number> = { core: 0, heartland: Math.floor(rng() * 3), frontier: Math.floor(rng() * 4), remote: Math.floor(rng() * 4) };
  for (const region of regions) {
    const owners = config.regionOwners[region.character];
    region.owner = owners.length ? owners[turn[region.character]++ % owners.length] : null;
  }
  for (const region of regions) {
    const lobeCount = region.character === 'core' ? 4 : 2 + Math.floor(rng() * 3);
    const parent = region.parent !== null ? regions[region.parent] : null;
    const spine = parent && rng() < 0.6 ? Math.atan2(region.y - parent.y, region.x - parent.x) + Math.PI / 2 + gaussian(rng) * 0.5 : rng() * Math.PI * 2;
    const bend = gaussian(rng) * 0.5;
    for (let i = 0; i < lobeCount; i++) {
      const t = i / (lobeCount - 1) - 0.5;
      const along = t * region.radius * 1.4;
      const side = t * t * region.radius * bend * 1.6 + gaussian(rng) * region.radius * 0.12;
      const major = (region.radius * 0.75) / Math.sqrt(lobeCount);
      region.lobes.push({
        x: region.x + Math.cos(spine) * along - Math.sin(spine) * side,
        y: region.y + Math.sin(spine) * along + Math.cos(spine) * side,
        angle: spine + bend * t * 2 + gaussian(rng) * 0.3,
        major,
        minor: major / (1.2 + rng() * 0.8),
        weight: 0.6 + rng() * 0.8,
      });
    }
    if (parent && !region.isolated && rng() < 0.55) {
      const out = Math.atan2(region.y - parent.y, region.x - parent.x) + gaussian(rng) * 0.6;
      const major = region.radius * (0.35 + rng() * 0.2);
      region.lobes.push({
        x: region.x + Math.cos(out) * region.radius * 0.95,
        y: region.y + Math.sin(out) * region.radius * 0.95,
        angle: out,
        major,
        minor: major / (2.2 + rng() * 1.3),
        weight: 0.35 + rng() * 0.3,
      });
    }
  }
  return regions;
}

function lobeReach(lobe: Lobe, point: Point): number {
  const dx = point.x - lobe.x, dy = point.y - lobe.y;
  const cos = Math.cos(lobe.angle), sin = Math.sin(lobe.angle);
  const along = (dx * cos + dy * sin) / lobe.major;
  const side = (-dx * sin + dy * cos) / lobe.minor;
  return Math.exp(-0.5 * (along * along + side * side));
}

function sampleLobe(rng: () => number, lobe: Lobe): Point {
  const along = Math.max(-2.4, Math.min(2.4, gaussian(rng))) * lobe.major;
  const side = Math.max(-2.4, Math.min(2.4, gaussian(rng))) * lobe.minor;
  return { x: lobe.x + Math.cos(lobe.angle) * along - Math.sin(lobe.angle) * side, y: lobe.y + Math.sin(lobe.angle) * along + Math.cos(lobe.angle) * side };
}

function buildNeighbours(systems: Point[], range: number): number[][] {
  const grid = new SpatialGrid(range);
  systems.forEach((system, index) => grid.add(index, system));
  return systems.map((system, index) => {
    const near: number[] = [];
    grid.near(system, range, other => {
      if (other !== index && distance(system, systems[other]) <= range) near.push(other);
    });
    return near;
  });
}

function components(neighbours: number[][], start: number, allowed: (i: number, j: number) => boolean = () => true): { main: Set<number>; others: number[][] } {
  const seen = new Int32Array(neighbours.length).fill(-1);
  const groups: number[][] = [];
  const order = [start, ...neighbours.map((_, index) => index).filter(index => index !== start)];
  for (const root of order) {
    if (seen[root] !== -1) continue;
    const group: number[] = [];
    const queue = [root];
    seen[root] = groups.length;
    while (queue.length) {
      const index = queue.pop()!;
      group.push(index);
      for (const next of neighbours[index]) {
        if (seen[next] === -1 && allowed(index, next)) { seen[next] = groups.length; queue.push(next); }
      }
    }
    groups.push(group);
  }
  return { main: new Set(groups[0]), others: groups.slice(1).sort((a, b) => b.length - a.length) };
}

function scatterSystems(rng: () => number, regions: DraftRegion[], config: GalaxyLayoutConfig, noise: (x: number, y: number) => number): DraftSystem[] {
  const systems: DraftSystem[] = [];
  const spacing = new SpatialGrid(config.minSpacingLY * 2);
  const limit = config.widthLY * 0.485;
  const crowded = (point: Point) => spacing.near(point, config.minSpacingLY, index => distance(systems[index], point) < config.minSpacingLY);
  const add = (point: Point) => {
    systems.push({ x: point.x, y: point.y, region: 0, constellation: -1, corridor: false });
    spacing.add(systems.length - 1, point);
  };
  add({ x: regions[0].x, y: regions[0].y });

  const lobes: Array<{ lobe: Lobe; weight: number }> = [];
  for (const region of regions) {
    const lobeTotal = region.lobes.reduce((sum, lobe) => sum + lobe.weight, 0);
    const share = region.radius * region.radius * config.regionDensity[region.character];
    for (const lobe of region.lobes) lobes.push({ lobe, weight: (share * lobe.weight) / lobeTotal });
  }
  const cumulative: number[] = [];
  let running = 0;
  for (const entry of lobes) { running += entry.weight; cumulative.push(running); }

  const { scaleLY, voidBelow, voidSoftness, contrast } = config.densityNoise;
  const budget = config.systemCount - config.reserveSystems;
  for (let attempt = 0; systems.length < budget && attempt < config.systemCount * 80; attempt++) {
    const pick = rng() * running;
    let low = 0, high = cumulative.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (cumulative[mid] < pick) low = mid + 1; else high = mid;
    }
    const point = sampleLobe(rng, lobes[low].lobe);
    if (Math.abs(point.x) > limit || Math.abs(point.y) > limit) continue;
    const n = noise(point.x / scaleLY, point.y / scaleLY);
    const keep = smoothstep(voidBelow, voidBelow + voidSoftness, n) * (1 - contrast + contrast * Math.min(1, Math.max(0, (n - voidBelow) / (1 - voidBelow)) * 1.8));
    if (rng() >= keep || crowded(point)) continue;
    add(point);
  }
  return systems;
}

function assignRegions(systems: DraftSystem[], regions: DraftRegion[], config: GalaxyLayoutConfig, warpX: (x: number, y: number) => number, warpY: (x: number, y: number) => number): void {
  const { distanceLY, scaleLY } = config.borderWarp;
  systems.forEach((system, index) => {
    if (index === 0) { system.region = 0; return; }
    const warped = {
      x: system.x + (warpX(system.x / scaleLY, system.y / scaleLY) - 0.5) * 2 * distanceLY,
      y: system.y + (warpY(system.x / scaleLY, system.y / scaleLY) - 0.5) * 2 * distanceLY,
    };
    let best = 0;
    let bestScore = -1;
    regions.forEach((region, regionIndex) => {
      let reach = 0;
      for (const lobe of region.lobes) reach = Math.max(reach, lobeReach(lobe, warped) * Math.pow(lobe.weight, 0.3));
      const score = reach * region.strength;
      if (score > bestScore) { bestScore = score; best = regionIndex; }
    });
    system.region = best;
  });

  const close = buildNeighbours(systems, config.minSpacingLY * 2.4);
  for (let pass = 0; pass < 2; pass++) {
    const next = systems.map(system => system.region);
    systems.forEach((system, index) => {
      if (index === 0) return;
      const votes = new Map<number, number>([[system.region, 1]]);
      for (const other of close[index]) votes.set(systems[other].region, (votes.get(systems[other].region) ?? 0) + 1);
      let winner = system.region;
      for (const [region, count] of votes) if (count > (votes.get(winner) ?? 0)) winner = region;
      next[index] = winner;
    });
    systems.forEach((system, index) => { system.region = next[index]; });
  }

  const neighbours = buildNeighbours(systems, config.baseJumpLY);
  const seen = new Uint8Array(systems.length);
  const largest = new Map<number, number>();
  const pieces: number[][] = [];
  systems.forEach((system, root) => {
    if (seen[root]) return;
    const piece: number[] = [];
    const queue = [root];
    seen[root] = 1;
    while (queue.length) {
      const index = queue.pop()!;
      piece.push(index);
      for (const next of neighbours[index]) {
        if (!seen[next] && systems[next].region === system.region) { seen[next] = 1; queue.push(next); }
      }
    }
    pieces.push(piece);
    largest.set(system.region, Math.max(largest.get(system.region) ?? 0, piece.length));
  });
  for (const piece of pieces) {
    const region = systems[piece[0]].region;
    if (piece.includes(0) || piece.length >= config.minRegionFragment || piece.length === largest.get(region)) continue;
    const around = new Map<number, number>();
    for (const index of piece) {
      for (const other of neighbours[index]) {
        const r = systems[other].region;
        if (r !== region) around.set(r, (around.get(r) ?? 0) + 1);
      }
    }
    let winner = region;
    let winnerCount = 0;
    for (const [r, count] of around) if (count > winnerCount) { winnerCount = count; winner = r; }
    for (const index of piece) systems[index].region = winner;
  }
}

function joinStrays(systems: DraftSystem[], config: GalaxyLayoutConfig): void {
  let groups = components(buildNeighbours(systems, config.baseJumpLY), 0);
  while (groups.others.length > 0) {
    const group = groups.others[0];
    let pair: [number, number] = [group[0], 0];
    let best = Infinity;
    for (const a of group) {
      for (const b of groups.main) {
        const d = distance(systems[a], systems[b]);
        if (d < best) { best = d; pair = [a, b]; }
      }
    }
    const [a, b] = pair.map(index => systems[index]);
    const steps = Math.max(1, Math.ceil(best / config.corridorSpacingLY));
    for (let step = 1; step < steps; step++) {
      const t = step / steps;
      const point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (systems.some(other => distance(other, point) < config.minSpacingLY)) continue;
      systems.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, region: t < 0.5 ? a.region : b.region, constellation: -1, corridor: true });
    }
    groups = components(buildNeighbours(systems, config.baseJumpLY), 0);
  }
}

function fillReserve(rng: () => number, systems: DraftSystem[], config: GalaxyLayoutConfig): void {
  const spacing = new SpatialGrid(config.minSpacingLY * 2);
  systems.forEach((system, index) => spacing.add(index, system));
  const limit = config.widthLY * 0.485;
  const start = systems.length;
  for (let attempt = 0; systems.length < config.systemCount && attempt < config.systemCount * 400; attempt++) {
    const anchor = systems[Math.floor(rng() * start)];
    if (anchor.corridor) continue;
    const angle = rng() * Math.PI * 2;
    const reach = config.minSpacingLY + 0.3 + rng() * (config.baseJumpLY * 0.6 - config.minSpacingLY);
    const point = { x: anchor.x + Math.cos(angle) * reach, y: anchor.y + Math.sin(angle) * reach };
    if (Math.abs(point.x) > limit || Math.abs(point.y) > limit) continue;
    if (spacing.near(point, config.minSpacingLY, index => distance(systems[index], point) < config.minSpacingLY)) continue;
    systems.push({ x: point.x, y: point.y, region: anchor.region, constellation: -1, corridor: false });
    spacing.add(systems.length - 1, point);
  }
}

function formConstellations(rng: () => number, systems: DraftSystem[], regionCount: number, config: GalaxyLayoutConfig): LayoutConstellation[] {
  const constellations: LayoutConstellation[] = [];
  for (let region = 0; region < regionCount; region++) {
    const members = systems.map((system, index) => (system.region === region ? index : -1)).filter(index => index >= 0);
    if (members.length === 0) continue;
    const wanted = Math.max(1, Math.round(members.length / config.constellationSize));
    const seeds: Array<{ point: Point; weight: number; index: number }> = [];
    for (let attempt = 0; seeds.length < wanted && attempt < wanted * 60; attempt++) {
      const point = systems[members[Math.floor(rng() * members.length)]];
      if (seeds.some(seed => distance(seed.point, point) < config.constellationSpacingLY)) continue;
      seeds.push({ point, weight: Math.exp(gaussian(rng) * config.constellationSizeSpread * 0.5), index: constellations.length + seeds.length });
    }
    const sums = seeds.map(() => ({ x: 0, y: 0, count: 0 }));
    for (const member of members) {
      let best = 0;
      let bestScore = Infinity;
      seeds.forEach((seed, i) => {
        const score = distance(seed.point, systems[member]) / seed.weight;
        if (score < bestScore) { bestScore = score; best = i; }
      });
      systems[member].constellation = seeds[best].index;
      sums[best].x += systems[member].x;
      sums[best].y += systems[member].y;
      sums[best].count++;
    }
    seeds.forEach((seed, i) => {
      const count = Math.max(1, sums[i].count);
      constellations.push({ index: seed.index, region, x: sums[i].x / count, y: sums[i].y / count });
    });
  }
  return constellations;
}

function farthestSpread<T>(rng: () => number, items: T[], count: number, place: (item: T) => Point): T[] {
  if (items.length === 0) return [];
  const chosen = [items[Math.floor(rng() * items.length)]];
  while (chosen.length < Math.min(count, items.length)) {
    let best = items[0];
    let bestGap = -1;
    for (const item of items) {
      const gap = Math.min(...chosen.map(other => distance(place(other), place(item))));
      if (gap > bestGap) { bestGap = gap; best = item; }
    }
    chosen.push(best);
  }
  return chosen;
}

function relationOf(a: string | null, b: string | null, config: GalaxyLayoutConfig): BorderRelation {
  if (a === null || b === null) return 'unclaimed';
  if (a === b) return 'same';
  return config.ownerRelations[a]?.[b] ?? 'neutral';
}

function drawBorders(rng: () => number, systems: DraftSystem[], regions: DraftRegion[], neighbours: number[][], config: GalaxyLayoutConfig): DraftBorder[] {
  const byPair = new Map<string, DraftBorder>();
  neighbours.forEach((list, i) => list.forEach(j => {
    if (j < i || systems[i].region === systems[j].region) return;
    const a = Math.min(systems[i].region, systems[j].region);
    const b = Math.max(systems[i].region, systems[j].region);
    const key = `${a}:${b}`;
    const border = byPair.get(key) ?? { a, b, edges: [], permeability: 'open' as BorderPermeability, relation: relationOf(regions[a].owner, regions[b].owner, config), hazard: false, crossings: new Set<string>() };
    border.edges.push([i, j]);
    byPair.set(key, border);
  }));
  const borders = [...byPair.values()].sort((p, q) => p.a - q.a || p.b - q.b);
  const midpoint = ([i, j]: [number, number]): Point => ({ x: (systems[i].x + systems[j].x) / 2, y: (systems[i].y + systems[j].y) / 2 });
  for (const border of borders) {
    const touchesCorridor = border.edges.some(([i, j]) => systems[i].corridor || systems[j].corridor);
    if (touchesCorridor || border.edges.length < config.minRestrictedBorderLinks) continue;
    const weights = PERMEABILITY_ORDER.map(kind => config.borderPermeability[border.relation][kind]);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let pick = rng() * total;
    let kind: BorderPermeability = 'open';
    for (let k = 0; k < PERMEABILITY_ORDER.length; k++) {
      pick -= weights[k];
      if (pick <= 0) { kind = PERMEABILITY_ORDER[k]; break; }
    }
    if (rng() < config.hazardBorderChance) {
      kind = rng() < 0.6 ? 'restricted' : 'closed';
      border.hazard = true;
    }
    border.permeability = kind;
    if (kind === 'restricted') {
      const centres = farthestSpread(rng, border.edges, Math.round(between(rng, config.borderCorridors.count)), midpoint).map(midpoint);
      for (const edge of border.edges) {
        if (centres.some(centre => distance(centre, midpoint(edge)) <= config.borderCorridors.widthLY)) border.crossings.add(pairKey(edge[0], edge[1]));
      }
    } else if (kind === 'gated') {
      for (const edge of farthestSpread(rng, border.edges, Math.round(between(rng, config.borderGates)), midpoint)) border.crossings.add(pairKey(edge[0], edge[1]));
    }
  }

  const borderOf = new Map(borders.map(border => [`${border.a}:${border.b}`, border]));
  const allowed = (i: number, j: number) => {
    const ri = systems[i].region, rj = systems[j].region;
    if (ri === rj) return true;
    const border = borderOf.get(ri < rj ? `${ri}:${rj}` : `${rj}:${ri}`)!;
    return border.permeability === 'open' || border.crossings.has(pairKey(i, j));
  };
  let groups = components(neighbours, 0, allowed);
  while (groups.others.length > 0) {
    let opened = false;
    for (const i of groups.main) {
      for (const j of neighbours[i]) {
        if (groups.main.has(j) || allowed(i, j)) continue;
        const ri = systems[i].region, rj = systems[j].region;
        const border = borderOf.get(ri < rj ? `${ri}:${rj}` : `${rj}:${ri}`)!;
        if (border.permeability === 'closed') border.permeability = 'gated';
        border.crossings.add(pairKey(i, j));
        opened = true;
        break;
      }
      if (opened) break;
    }
    if (!opened) break;
    groups = components(neighbours, 0, allowed);
  }
  return borders;
}

function influenceOf(rng: () => number, systems: DraftSystem[], regions: DraftRegion[], capitals: number[], outpostRegion: number | null, neighbours: number[][], allowed: (i: number, j: number) => boolean, config: GalaxyLayoutConfig): Float64Array {
  const sources: Array<{ system: number; strength: number }> = [{ system: 0, strength: 1 }];
  regions.forEach((region, index) => {
    if (index === 0 || capitals[index] < 0) return;
    if (region.character === 'heartland' && rng() < 0.5) sources.push({ system: capitals[index], strength: 0.7 });
    else if (region.character === 'frontier' && rng() < 0.4) sources.push({ system: capitals[index], strength: 0.45 });
    else if (index === outpostRegion) sources.push({ system: capitals[index], strength: 0.6 });
  });
  const influence = new Float64Array(systems.length);
  for (const source of sources) {
    const cost = new Float64Array(systems.length).fill(Infinity);
    cost[source.system] = 0;
    const heap = new MinHeap();
    heap.push(0, source.system);
    while (heap.size > 0) {
      const [spent, index] = heap.pop();
      if (spent > cost[index]) continue;
      for (const next of neighbours[index]) {
        if (!allowed(index, next)) continue;
        const region = regions[systems[next].region];
        const step = config.influenceFade[region.character] + (systems[next].region !== systems[index].region ? config.borderInfluenceCost[region.character] : 0);
        const total = spent + step;
        if (total < cost[next]) { cost[next] = total; heap.push(total, next); }
      }
    }
    for (let i = 0; i < systems.length; i++) influence[i] = Math.max(influence[i], source.strength * Math.exp(-cost[i] / config.influenceJumps));
  }
  return influence;
}

function quantile(values: Float64Array, share: number): number {
  const sorted = Array.from(values).sort((a, b) => b - a);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor(sorted.length * share) - 1))];
}

/**
 * <summary>Generates a galaxy's shape from its seed. Overlapping region footprints and coherent noise make one continuous field of stars with uneven edges, outward lobes, varied density and occasional voids. Each system joins the region with the strongest influence where it sits, so neighbouring regions share broad, irregular borders. Each border gets its own permeability, from open to closed, enforced by which jumps may cross it. Civilisation's reach over that jump network sets each system's security. Every system can be reached from home at the base jump range.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <param name="config">The layout settings; the default is the game's galaxy.</param>
 * <returns>The layout, with positions normalised to the galaxy square and home first.</returns>
 */
export function generateGalaxyLayout(seed: number, config: GalaxyLayoutConfig = DEFAULT_GALAXY_LAYOUT): GalaxyLayout {
  const rng = mulberry32((seed ^ 0x5eed1a7e) >>> 0);
  const densityNoise = makeNoise((seed ^ 0x0de5) >>> 0);
  const warpX = makeNoise((seed ^ 0x3a17) >>> 0);
  const warpY = makeNoise((seed ^ 0x77b1) >>> 0);
  const heightNoise = makeNoise((seed ^ 0x4e19) >>> 0);
  const regions = growRegions(rng, config);
  const drafts = scatterSystems(rng, regions, config, densityNoise);
  assignRegions(drafts, regions, config, warpX, warpY);
  joinStrays(drafts, config);
  fillReserve(rng, drafts, config);
  const constellations = formConstellations(rng, drafts, regions.length, config);

  const neighbours = buildNeighbours(drafts, config.baseJumpLY);
  const draftBorders = drawBorders(rng, drafts, regions, neighbours, config);
  const borderOf = new Map(draftBorders.map(border => [`${border.a}:${border.b}`, border]));
  const allowed = (i: number, j: number) => {
    const ri = drafts[i].region, rj = drafts[j].region;
    if (ri === rj) return true;
    const border = borderOf.get(ri < rj ? `${ri}:${rj}` : `${rj}:${ri}`);
    return !border || border.permeability === 'open' || border.crossings.has(pairKey(i, j));
  };

  const capitals = regions.map((region, regionIndex) => {
    if (regionIndex === 0) return 0;
    let nearest = -1;
    let nearestDistance = Infinity;
    drafts.forEach((system, index) => {
      if (system.region !== regionIndex || system.corridor) return;
      const d = distance(system, region);
      if (d < nearestDistance) { nearestDistance = d; nearest = index; }
    });
    return nearest;
  });
  const remoteRegions = regions.map((region, index) => (region.character === 'remote' && capitals[index] >= 0 ? index : -1)).filter(index => index >= 0);
  const outpostRegion = remoteRegions.length ? remoteRegions[Math.floor(rng() * remoteRegions.length)] : null;

  const influence = influenceOf(rng, drafts, regions, capitals, outpostRegion, neighbours, allowed, config);
  const constellationSum = constellations.map(() => 0);
  const constellationCount = constellations.map(() => 0);
  drafts.forEach((system, index) => {
    if (system.corridor || system.constellation < 0) return;
    constellationSum[system.constellation] += influence[index];
    constellationCount[system.constellation]++;
  });
  const constellationNoise = constellations.map(() => gaussian(rng) * 0.06);
  const share = config.constellationInfluenceShare;
  drafts.forEach((system, index) => {
    if (index === 0 || system.corridor || system.constellation < 0 || constellationCount[system.constellation] === 0) return;
    const mean = constellationSum[system.constellation] / constellationCount[system.constellation];
    influence[index] = Math.max(0, share * mean + (1 - share) * influence[index] + constellationNoise[system.constellation] + gaussian(rng) * 0.015);
  });
  influence[0] = Math.max(influence[0], 1);
  const highFrom = quantile(influence, config.securityShare.highsec);
  const lowFrom = quantile(influence, config.securityShare.highsec + config.securityShare.lowsec);
  const security: SystemSecurity[] = Array.from(influence, value => (value >= highFrom ? 'highsec' : value >= lowFrom ? 'lowsec' : 'nullsec'));
  const exceptions: Array<SecurityException | null> = drafts.map(() => null);

  const patrolled = draftBorders.filter(border => border.permeability !== 'open' && border.crossings.size > 0 && Math.max(regions[border.a].depth, regions[border.b].depth) <= 2);
  if (patrolled.length) {
    const border = patrolled[Math.floor(rng() * patrolled.length)];
    for (const key of border.crossings) {
      for (const index of key.split(':').map(Number)) { security[index] = 'highsec'; exceptions[index] = 'patrolled-crossing'; }
    }
  }
  const settled = constellations
    .filter(c => c.index !== drafts[0].constellation && regions[c.region].depth <= 1 && drafts.every((system, index) => system.constellation !== c.index || security[index] === 'highsec'))
    .map(c => c.index);
  for (let pocket = 0; pocket < config.lowsecPockets && settled.length > 0; pocket++) {
    const chosen = settled.splice(Math.floor(rng() * settled.length), 1)[0];
    drafts.forEach((system, index) => { if (system.constellation === chosen) { security[index] = 'lowsec'; exceptions[index] = 'lowsec-pocket'; } });
  }
  if (outpostRegion !== null) {
    const capital = drafts[capitals[outpostRegion]];
    drafts.forEach((system, index) => {
      if (system.constellation !== capital.constellation) return;
      if (distance(system, capital) <= config.baseJumpLY) { security[index] = 'highsec'; exceptions[index] = 'remote-outpost'; } else if (security[index] === 'nullsec') { security[index] = 'lowsec'; exceptions[index] = 'remote-outpost'; }
    });
  }
  security[0] = 'highsec';

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const system of drafts) {
    minX = Math.min(minX, system.x); maxX = Math.max(maxX, system.x);
    minY = Math.min(minY, system.y); maxY = Math.max(maxY, system.y);
  }
  const span = Math.max(maxX - minX, maxY - minY);
  const fit = Math.min(1, (config.widthLY * 0.96) / span);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const toUnit = (point: Point): Point => ({ x: 0.5 + ((point.x - midX) * fit) / config.widthLY, y: 0.5 + ((point.y - midY) * fit) / config.widthLY });
  const { field, scaleLY, system: systemSpread, max } = config.heightSpread;
  const heightFor = (system: DraftSystem, index: number) => {
    if (index === 0) return 0.5;
    const raw = (heightNoise(system.x / scaleLY, system.y / scaleLY) - 0.5) * 2 * field + gaussian(rng) * systemSpread;
    return 0.5 + Math.max(-max, Math.min(max, raw));
  };

  const borders: LayoutBorder[] = draftBorders.map(border => ({
    regions: [border.a, border.b] as const,
    permeability: border.permeability,
    relation: border.relation,
    hazard: border.hazard,
    length: border.edges.length,
    crossings: border.permeability === 'open' ? [] : [...border.crossings].map(key => {
      const [i, j] = key.split(':').map(Number);
      return [i, j] as const;
    }),
  }));

  return {
    config,
    regions: regions.map((region, index) => ({ index, character: region.character, depth: region.depth, parent: region.parent, isolated: region.isolated, owner: region.owner, ...toUnit(region), radius: (region.radius * fit) / config.widthLY })),
    constellations: constellations.map(c => ({ ...c, ...toUnit(c) })),
    borders,
    regionLinks: borders.filter(border => border.permeability !== 'closed').map(border => border.regions),
    systems: drafts.map((system, index) => ({
      ...toUnit(system),
      z: heightFor(system, index),
      region: system.region,
      constellation: system.constellation,
      corridor: system.corridor,
      influence: influence[index],
      security: security[index],
      exception: exceptions[index],
    })),
  };
}
