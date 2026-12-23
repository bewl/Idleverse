import type { StarSystem } from '@/types/galaxy.types';

/**
 * <summary>Which systems are one jump from each other for one jump range. Systems are referred to by their position in the list the graph was built from.</summary>
 */
export interface JumpGraph {
  /** <summary>The systems the graph was built from, in the same order as the indexes below.</summary> */
  systems: readonly StarSystem[];
  /** <summary>Each system's index keyed by its id.</summary> */
  indexById: ReadonlyMap<string, number>;
  /** <summary>For each system, the indexes of the systems within jump range, lowest index first.</summary> */
  neighbours: readonly (readonly number[])[];
}

const GRAPHS_PER_LIST = 12;
const graphCache = new WeakMap<readonly StarSystem[], Map<number, JumpGraph>>();
const indexCache = new WeakMap<readonly StarSystem[], Map<string, number>>();

/**
 * <summary>Each system's index in a list, keyed by its id. Built once per list.</summary>
 * <param name="systems">The systems.</param>
 * <returns>Indexes keyed by system id.</returns>
 */
export function systemIndexMap(systems: readonly StarSystem[]): ReadonlyMap<string, number> {
  const cached = indexCache.get(systems);
  if (cached) return cached;
  const map = new Map<string, number>();
  systems.forEach((system, index) => map.set(system.id, index));
  indexCache.set(systems, map);
  return map;
}

/**
 * <summary>Whether a ship may jump straight between two systems in range of each other. Jumps inside a region and across open borders are always allowed; a restricted, gated or closed border can only be crossed between the system pairs its crossings list.</summary>
 * <param name="a">One system.</param>
 * <param name="b">The other system.</param>
 * <returns>True when the jump is allowed.</returns>
 */
export function canJumpBetween(a: StarSystem, b: StarSystem): boolean {
  if (a.regionIndex === b.regionIndex || !a.restrictedBorders.includes(b.regionIndex)) return true;
  return a.crossings.includes(b.id);
}

function cellKey(cx: number, cy: number): number {
  return (cx + 32768) * 65536 + (cy + 32768);
}

/**
 * <summary>Finds the systems within jump range of each other that a ship may jump between, honouring region border rules, using a grid so only nearby systems are compared. The result is kept for the same list and range, so later calls are free.</summary>
 * <param name="systems">The systems, which must not change after the call.</param>
 * <param name="rangeUnits">The jump range in galaxy units.</param>
 * <returns>The graph for that range.</returns>
 */
export function jumpGraph(systems: readonly StarSystem[], rangeUnits: number): JumpGraph {
  let byRange = graphCache.get(systems);
  if (!byRange) {
    byRange = new Map();
    graphCache.set(systems, byRange);
  }
  const hit = byRange.get(rangeUnits);
  if (hit) return hit;

  const count = systems.length;
  const neighbours: number[][] = Array.from({ length: count }, () => []);
  if (rangeUnits > 0 && count > 1) {
    const cell = rangeUnits;
    const grid = new Map<number, number[]>();
    for (let i = 0; i < count; i++) {
      const key = cellKey(Math.floor(systems[i].x / cell), Math.floor(systems[i].y / cell));
      const bucket = grid.get(key);
      if (bucket) bucket.push(i); else grid.set(key, [i]);
    }
    for (let i = 0; i < count; i++) {
      const a = systems[i];
      const cx = Math.floor(a.x / cell);
      const cy = Math.floor(a.y / cell);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(cellKey(cx + ox, cy + oy));
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            const b = systems[j];
            const dx = a.x - b.x, dy = a.y - b.y;
            if (Math.sqrt(dx * dx + dy * dy) <= rangeUnits && canJumpBetween(a, b)) {
              neighbours[i].push(j);
              neighbours[j].push(i);
            }
          }
        }
      }
    }
    for (const list of neighbours) list.sort((p, q) => p - q);
  }

  const graph: JumpGraph = { systems, indexById: systemIndexMap(systems), neighbours };
  if (byRange.size >= GRAPHS_PER_LIST) {
    const oldest = byRange.keys().next().value;
    if (oldest !== undefined) byRange.delete(oldest);
  }
  byRange.set(rangeUnits, graph);
  return graph;
}

const TREES_PER_GRAPH = 256;
const COUNTS_PER_GRAPH = 48;
const treeCache = new WeakMap<JumpGraph, Map<number, Int32Array>>();
const countCache = new WeakMap<JumpGraph, Map<string, ReadonlyMap<string, number>>>();

function recall<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key);
  if (value === undefined) return undefined;
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function remember<K, V>(cache: Map<K, V>, key: K, value: V, limit: number): V {
  if (cache.size >= limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
  return value;
}

/**
 * <summary>The shortest way from one system to every other, as the index of the system before each one on its path. The answer is kept, so asking for many destinations from one system is quick.</summary>
 * <param name="graph">The jump graph to search.</param>
 * <param name="origin">The index of the system to start from.</param>
 * <returns>The index before each system, or -1 for the origin itself and for systems out of reach. It must not be changed.</returns>
 */
export function shortestTree(graph: JumpGraph, origin: number): Int32Array {
  let trees = treeCache.get(graph);
  if (!trees) treeCache.set(graph, trees = new Map());
  const known = recall(trees, origin);
  if (known) return known;
  const count = graph.systems.length;
  const before = new Int32Array(count).fill(-1);
  const queue = new Int32Array(count);
  queue[0] = origin;
  let size = 1;
  for (let head = 0; head < size; head++) {
    const current = queue[head];
    for (const next of graph.neighbours[current]) {
      if (next === origin || before[next] !== -1) continue;
      before[next] = current;
      queue[size++] = next;
    }
  }
  return remember(trees, origin, before, TREES_PER_GRAPH);
}

/**
 * <summary>Fewest jumps from one system to every system it can reach. The answer is kept, so asking again is quick.</summary>
 * <param name="graph">The jump graph to search.</param>
 * <param name="originId">The system to start from.</param>
 * <returns>Jump counts keyed by system id, nearest first; systems out of reach are left out.</returns>
 */
export function jumpCounts(graph: JumpGraph, originId: string): ReadonlyMap<string, number> {
  let counts = countCache.get(graph);
  if (!counts) countCache.set(graph, counts = new Map());
  return recall(counts, originId) ?? remember(counts, originId, countJumps(graph, originId), COUNTS_PER_GRAPH);
}

function countJumps(graph: JumpGraph, originId: string): Map<string, number> {
  const origin = graph.indexById.get(originId);
  const jumps = new Map<string, number>();
  if (origin === undefined) return jumps;
  const depth = new Int32Array(graph.systems.length).fill(-1);
  depth[origin] = 0;
  const queue = [origin];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of graph.neighbours[current]) {
      if (depth[next] !== -1) continue;
      depth[next] = depth[current] + 1;
      queue.push(next);
    }
  }
  for (const index of queue) jumps.set(graph.systems[index].id, depth[index]);
  return jumps;
}

const recordCache = new WeakMap<readonly StarSystem[], ReadonlyMap<string, StarSystem>>();

/**
 * <summary>Every system in a list keyed by its id. Built once per list.</summary>
 * <param name="systems">The systems.</param>
 */
export function systemsById(systems: readonly StarSystem[]): ReadonlyMap<string, StarSystem> {
  let known = recordCache.get(systems);
  if (!known) recordCache.set(systems, known = new Map(systems.map(system => [system.id, system])));
  return known;
}

/**
 * <summary>Looks a system up by id without scanning the list. The id index is built once per list.</summary>
 * <param name="systems">The systems to look in.</param>
 * <param name="id">The system's id.</param>
 * <returns>The system, or undefined when the list has no system with that id.</returns>
 */
export function systemById(systems: readonly StarSystem[], id: string | null | undefined): StarSystem | undefined {
  if (id == null) return undefined;
  const index = systemIndexMap(systems).get(id);
  return index === undefined ? undefined : systems[index];
}
