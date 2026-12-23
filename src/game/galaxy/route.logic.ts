/**
 * Route planning for the galaxy navigation system.
 *
 * Algorithm selection per security filter:
 *  - 'shortest'   — BFS (fewest hops, no security restrictions)
 *  - 'avoid-null' — BFS excluding Dark space intermediate nodes
 *  - 'avoid-low'  — BFS excluding Dim space + Dark space intermediate nodes
 *  - 'safest'     — Dijkstra with heavy node-cost penalties for Dim space/Dark space,
 *                   so the planner strongly prefers Lit space but won't refuse
 *                   to route if no all-Lit space path exists
 *
 * Jump connections are implicit: every pair within jumpRangeLY is adjacent.
 * Warp distances are 2D (x,y) only — Z elevation is purely visual.
 */

import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import type { RouteSecurityFilter } from '@/types/faction.types';
import { systemDistance, GALAXY_WIDTH_LY } from '@/game/galaxy/galaxy.gen';
import { jumpGraph, shortestTree, type JumpGraph } from '@/game/galaxy/jumpGraph';

// ─── Unit helpers ─────────────────────────────────────────────────────────────

/** Convert light-years to normalised galaxy units (galaxy is GALAXY_WIDTH_LY wide). */
export function lyToUnits(ly: number): number {
  return ly / GALAXY_WIDTH_LY;
}

/** Convert normalised galaxy units back to light-years. */
export function unitsToLy(units: number): number {
  return units * GALAXY_WIDTH_LY;
}

// ─── Result types ─────────────────────────────────────────────────────────────

export interface RouteResult {
  /** Ordered system IDs from origin to destination, inclusive. */
  path: string[];
  /** Total distance in galaxy units (sum of hop distances). */
  totalUnits: number;
  /** Total distance in light-years. */
  totalLy: number;
  /** Number of jumps (hops). */
  hops: number;
  /**
   * Security tier of the DESTINATION system for each leg.
   * Length === path.length - 1.  Used to colour-code route legs on the map.
   */
  legSecurity: SystemSecurity[];
}

// ─── Safety weights for Dijkstra (safest mode) ───────────────────────────────

/**
 * Node traversal cost by security tier.
 * Lit space = 1 (free), Dim space = 20 (costly), Dark space = 100 (very costly).
 * A route through 20 Dim space systems costs the same as 1 Dark space—the planner
 * will take significant detours to stay in Lit space.
 */
const SAFETY_WEIGHT: Record<SystemSecurity, number> = {
  highsec: 1,
  lowsec:  20,
  nullsec: 100,
};

// ─── Internal helpers ─────────────────────────────────────────────────────────

function pathTo(prev: Int32Array, toIndex: number): number[] {
  const path: number[] = [];
  for (let index = toIndex; index !== -1; index = prev[index]) path.push(index);
  return path.reverse();
}

/**
 * BFS — fewest hops.  Forbidden set bans certain security tiers on intermediate
 * nodes; the destination is always reachable regardless of its tier.
 */
function bfsFindPath(
  from: number,
  to: number,
  graph: JumpGraph,
  forbidden: Set<SystemSecurity>,
): number[] | null {
  const count = graph.systems.length;
  const prev = new Int32Array(count).fill(-1);
  const visited = new Uint8Array(count);
  visited[from] = 1;
  const queue = [from];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const neighbor of graph.neighbours[current]) {
      if (neighbor !== to && forbidden.has(graph.systems[neighbor].security)) continue;
      if (neighbor === to) {
        prev[to] = current;
        return pathTo(prev, to);
      }
      if (!visited[neighbor]) {
        visited[neighbor] = 1;
        prev[neighbor] = current;
        queue.push(neighbor);
      }
    }
  }
  return null;
}

class CostHeap {
  private costs: number[] = [];
  private nodes: number[] = [];

  get size(): number { return this.nodes.length; }

  private before(a: number, b: number): boolean {
    return this.costs[a] < this.costs[b] || (this.costs[a] === this.costs[b] && this.nodes[a] < this.nodes[b]);
  }

  private swap(a: number, b: number): void {
    [this.costs[a], this.costs[b]] = [this.costs[b], this.costs[a]];
    [this.nodes[a], this.nodes[b]] = [this.nodes[b], this.nodes[a]];
  }

  push(cost: number, node: number): void {
    this.costs.push(cost);
    this.nodes.push(node);
    let i = this.nodes.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.before(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): { cost: number; node: number } {
    const top = { cost: this.costs[0], node: this.nodes[0] };
    const lastCost = this.costs.pop()!;
    const lastNode = this.nodes.pop()!;
    if (this.nodes.length > 0) {
      this.costs[0] = lastCost;
      this.nodes[0] = lastNode;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1, right = left + 1;
        let best = i;
        if (left < this.nodes.length && this.before(left, best)) best = left;
        if (right < this.nodes.length && this.before(right, best)) best = right;
        if (best === i) break;
        this.swap(i, best);
        i = best;
      }
    }
    return top;
  }
}

/**
 * Dijkstra — minimises safety-weighted hop cost.
 * Dark space nodes are extremely expensive, Dim space nodes moderately so.
 * Equal costs are settled lowest system index first, so the chosen path is stable.
 * Returns null if destination is unreachable.
 */
function dijkstraSafest(
  from: number,
  to: number,
  graph: JumpGraph,
): number[] | null {
  const count = graph.systems.length;
  const dist = new Float64Array(count).fill(Infinity);
  const prev = new Int32Array(count).fill(-1);
  const done = new Uint8Array(count);
  const heap = new CostHeap();
  dist[from] = 0;
  heap.push(0, from);

  while (heap.size > 0) {
    const { cost, node: current } = heap.pop();
    if (done[current] || cost > dist[current]) continue;
    if (current === to) break;
    done[current] = 1;

    for (const neighbor of graph.neighbours[current]) {
      const newCost = cost + SAFETY_WEIGHT[graph.systems[neighbor].security];
      if (newCost < dist[neighbor]) {
        dist[neighbor] = newCost;
        prev[neighbor] = current;
        heap.push(newCost, neighbor);
      }
    }
  }

  if (dist[to] === Infinity) return null;
  const path = pathTo(prev, to);
  return path[0] === from ? path : null;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Find a route between two star systems, respecting jump range and security filter.
 *
 * @param systems        Full galaxy system list.
 * @param fromId         Origin system ID.
 * @param toId           Destination system ID.
 * @param jumpRangeLY    Maximum single-hop jump distance in light-years.
 * @param securityFilter Routing strategy (default 'shortest').
 */
export function findRoute(
  systems: StarSystem[],
  fromId: string,
  toId: string,
  jumpRangeLY: number,
  securityFilter: RouteSecurityFilter = 'shortest',
): RouteResult | null {
  if (fromId === toId) {
    return { path: [fromId], totalUnits: 0, totalLy: 0, hops: 0, legSecurity: [] };
  }

  const graph = jumpGraph(systems, lyToUnits(jumpRangeLY));
  const from = graph.indexById.get(fromId);
  const to = graph.indexById.get(toId);
  if (from === undefined || to === undefined) return null;

  let indexes: number[] | null;
  if (securityFilter === 'safest') {
    indexes = dijkstraSafest(from, to, graph);
  } else if (securityFilter === 'shortest') {
    const before = shortestTree(graph, from);
    indexes = before[to] === -1 ? null : pathTo(before, to);
  } else {
    const forbidden = new Set<SystemSecurity>();
    forbidden.add('nullsec');
    if (securityFilter === 'avoid-low') forbidden.add('lowsec');
    indexes = bfsFindPath(from, to, graph, forbidden);
  }

  if (!indexes) return null;

  let totalUnits = 0;
  const legSecurity: SystemSecurity[] = [];
  for (let k = 0; k < indexes.length - 1; k++) {
    const a = graph.systems[indexes[k]];
    const b = graph.systems[indexes[k + 1]];
    totalUnits += systemDistance(a, b);
    legSecurity.push(b.security);
  }

  const path = indexes.map(index => graph.systems[index].id);
  return { path, totalUnits, totalLy: unitsToLy(totalUnits), hops: path.length - 1, legSecurity };
}

/**
 * Returns all system IDs reachable from `fromId` in a single jump.
 * Used for jump range highlighting on the map.
 */
export function getReachableSystems(
  systems: StarSystem[],
  fromId: string,
  jumpRangeLY: number,
): Set<string> {
  const graph = jumpGraph(systems, lyToUnits(jumpRangeLY));
  const from = graph.indexById.get(fromId);
  if (from === undefined) return new Set();
  return new Set(graph.neighbours[from].map(index => graph.systems[index].id));
}
