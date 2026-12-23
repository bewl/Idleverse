import type { TreeShape } from '@/game/tree/shape';

/** <summary>The most points a tree can hold.</summary> */
export const TREE_CAP = 100;

/** <summary>The most cornerstones a build can hold.</summary> */
export const MAX_CORNERSTONES = 3;

/** <summary>The most ships a fleet has for skills about small fleets.</summary> */
export const SMALL_FLEET = 3;

const WEIGHT = { travel: 1.001, step: 1, notable: 0.998, cornerstone: 1000 } as const;

type Entry = [distance: number, id: number];

function push(heap: Entry[], entry: Entry): void {
  let at = heap.length;
  heap.push(entry);
  while (at > 0) {
    const above = (at - 1) >> 1;
    if (heap[above][0] <= heap[at][0]) break;
    [heap[at], heap[above]] = [heap[above], heap[at]];
    at = above;
  }
}

function pop(heap: Entry[]): Entry {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length === 0) return top;
  heap[0] = last;
  let at = 0;
  for (;;) {
    let below = 2 * at + 1;
    if (below >= heap.length) break;
    if (below + 1 < heap.length && heap[below + 1][0] < heap[below][0]) below++;
    if (heap[at][0] <= heap[below][0]) break;
    [heap[at], heap[below]] = [heap[below], heap[at]];
    at = below;
  }
  return top;
}

/** <summary>The nodes still joined to the start when only some nodes are taken.</summary>
 * <param name="taken">The nodes taken, start included.</param>
 */
export function joinedNodes({ near }: TreeShape, start: number, taken: ReadonlySet<number>): Set<number> {
  const kept = new Set<number>([start]);
  const open = [start];
  while (open.length > 0) {
    for (const id of near[open.pop()!]) {
      if (kept.has(id) || !taken.has(id)) continue;
      kept.add(id);
      open.push(id);
    }
  }
  return kept;
}

/** <summary>The cheapest way from a build to a node, in the order the points would be spent. It goes around cornerstones nobody asked for.</summary>
 * <param name="taken">The nodes taken, start included.</param>
 * <param name="target">The node wanted.</param>
 * <returns>The nodes to take, the target last; empty when it is taken already.</returns>
 */
export function routeTo({ spots, near }: TreeShape, taken: ReadonlySet<number>, target: number): number[] {
  if (taken.has(target)) return [];
  const best = new Map<number, number>();
  const from = new Map<number, number>();
  const done = new Set<number>();
  const heap: Entry[] = [];
  const look = (id: number, base: number, via: number) => {
    if (taken.has(id) || done.has(id)) return;
    const distance = base + WEIGHT[spots[id].kind];
    if (distance >= (best.get(id) ?? Infinity)) return;
    best.set(id, distance);
    from.set(id, via);
    push(heap, [distance, id]);
  };
  for (const id of taken) for (const next of near[id]) look(next, 0, -1);
  while (heap.length > 0) {
    const [distance, id] = pop(heap);
    if (done.has(id)) continue;
    done.add(id);
    if (id === target) break;
    for (const next of near[id]) look(next, distance, id);
  }
  if (!from.has(target)) return [];
  const route: number[] = [];
  for (let id = target; id >= 0; id = from.get(id)!) route.unshift(id);
  return route;
}

/** <summary>How many of some nodes are cornerstones.</summary> */
export function cornerstonesIn({ spots }: TreeShape, ids: Iterable<number>): number {
  let count = 0;
  for (const id of ids) if (spots[id].kind === 'cornerstone') count++;
  return count;
}
