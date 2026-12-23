import type { TreeContent } from '@/game/tree/content.types';
import type { TreeNode } from '@/game/tree/nodes';
import type { TreeShape } from '@/game/tree/shape';
import { NODE_RADIUS, START_RADIUS, clusterName, isStart, radiusOf } from '@/ui/features/tree/treeModel';

/** <summary>Below this zoom only regions and cornerstones are named.</summary> */
export const NAMES_FROM = 0.5;
const NOTABLES_FROM = 0.95;
const STEPS_FROM = 1.35;
const CELL = 64;
const WIRE_CELL = 8;

/** <summary>A name on the tree: the point of the tree it belongs to, and how many pixels it sits from there at any zoom.</summary> */
export interface TreeName {
  text: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: string;
  size: number;
  weight: number;
}

type Box = [left: number, top: number, right: number, bottom: number];

class Ground {
  private readonly boxes = new Map<number, Box[]>();
  private readonly wires = new Set<number>();

  private static key(x: number, y: number): number {
    return (x + 4096) * 8192 + y + 4096;
  }

  block(box: Box): void {
    for (let x = Math.floor(box[0] / CELL); x <= Math.floor(box[2] / CELL); x++) for (let y = Math.floor(box[1] / CELL); y <= Math.floor(box[3] / CELL); y++) {
      const key = Ground.key(x, y);
      const held = this.boxes.get(key);
      if (held) held.push(box);
      else this.boxes.set(key, [box]);
    }
  }

  thread(x: number, y: number): void {
    this.wires.add(Ground.key(Math.floor(x / WIRE_CELL), Math.floor(y / WIRE_CELL)));
  }

  isFree(box: Box): boolean {
    for (let x = Math.floor(box[0] / CELL); x <= Math.floor(box[2] / CELL); x++) for (let y = Math.floor(box[1] / CELL); y <= Math.floor(box[3] / CELL); y++) {
      for (const held of this.boxes.get(Ground.key(x, y)) ?? []) if (held[0] < box[2] && held[2] > box[0] && held[1] < box[3] && held[3] > box[1]) return false;
    }
    return true;
  }

  isClear(box: Box): boolean {
    for (let x = Math.floor(box[0] / WIRE_CELL); x <= Math.floor(box[2] / WIRE_CELL); x++) for (let y = Math.floor(box[1] / WIRE_CELL); y <= Math.floor(box[3] / WIRE_CELL); y++) if (this.wires.has(Ground.key(x, y))) return false;
    return true;
  }
}

function lay(shape: TreeShape, zoom: number): Ground {
  const ground = new Ground();
  const { spots, links } = shape;
  for (const { id, x, y, kind } of spots) {
    if (zoom < NAMES_FROM && kind !== 'cornerstone' && !isStart(shape, id)) continue;
    const half = radiusOf(shape, id) * zoom + 1;
    ground.block([x * zoom - half, y * zoom - half, x * zoom + half, y * zoom + half]);
  }
  for (const { a, b, bend } of links) {
    const from = spots[a];
    const to = spots[b];
    const steps = Math.max(2, Math.ceil((Math.hypot(to.x - from.x, to.y - from.y) * zoom) / 7));
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const v = 1 - u;
      const at = (p: number, q: number, c: number, d: number) => (bend ? v * v * v * p + 3 * v * v * u * c + 3 * v * u * u * d + u * u * u * q : p * v + q * u) * zoom;
      ground.thread(at(from.x, to.x, bend?.[0] ?? 0, bend?.[2] ?? 0), at(from.y, to.y, bend?.[1] ?? 0, bend?.[3] ?? 0));
    }
  }
  return ground;
}

/** <summary>Names for the tree at a zoom, placed so that none covers a node or another name.</summary>
 * <param name="measure">The width of a text in pixels.</param>
 */
export function placeNames(shape: TreeShape, content: TreeContent, nodes: readonly TreeNode[], zoom: number, start: number | null, taken: ReadonlySet<number>, picked: number, measure: (text: string, size: number, weight: number) => number): TreeName[] {
  const { spots, starts, clusters } = shape;
  const { color } = content;
  const ground = lay(shape, zoom);
  const names: TreeName[] = [];
  const put = (text: string, anchor: { x: number; y: number }, places: ReadonlyArray<readonly [number, number]>, look: { color: string; size: number; weight: number }, force: boolean) => {
    const half = measure(text, look.size, look.weight) / 2 + 3;
    const tall = look.size * 1.25;
    const boxOf = ([x, y]: readonly [number, number]): Box => [x - half, y, x + half, y + tall];
    const free = places.filter(place => ground.isFree(boxOf(place)));
    const place = free.find(candidate => ground.isClear(boxOf(candidate))) ?? free[0] ?? (force ? places[0] : undefined);
    if (!place) return;
    ground.block(boxOf(place));
    names.push({ text, x: anchor.x, y: anchor.y, dx: place[0] - anchor.x * zoom, dy: place[1] - anchor.y * zoom, ...look });
  };
  const beside = (x: number, y: number, gap: number, text: string, size: number, weight: number): Array<readonly [number, number]> => {
    const half = measure(text, size, weight) / 2 + 3;
    const tall = size * 1.25;
    const near: Array<readonly [number, number]> = [[x, y + gap + 3], [x, y - gap - tall - 3], [x + gap + half + 4, y - tall / 2], [x - gap - half - 4, y - tall / 2], [x + gap * 0.8 + half, y + gap * 0.7], [x - gap * 0.8 - half, y + gap * 0.7], [x + gap * 0.8 + half, y - gap * 0.7 - tall], [x - gap * 0.8 - half, y - gap * 0.7 - tall]];
    return [...near, ...near.map(([px, py]): readonly [number, number] => {
      const dx = px - x;
      const dy = py + tall / 2 - y;
      const length = Math.hypot(dx, dy) || 1;
      return [px + (dx / length) * 13, py + (dy / length) * 13];
    })];
  };
  const far = zoom < NAMES_FROM;
  const middleOf = (ids: readonly number[]) => ({ x: ids.reduce((sum, id) => sum + spots[id].x, 0) / ids.length, y: ids.reduce((sum, id) => sum + spots[id].y, 0) / ids.length });
  const around = (ids: readonly number[], text: string, size: number, weight: number): Array<readonly [number, number]> => {
    const half = measure(text, size, weight) / 2 + 3;
    const tall = size * 1.25;
    const middle = middleOf(ids);
    const places = ids.flatMap((id): Array<readonly [number, number]> => {
      const x = spots[id].x * zoom;
      const y = spots[id].y * zoom;
      const gap = radiusOf(shape, id) * zoom + 4;
      return [[x, y + gap], [x, y - gap - tall], [x + gap + half, y - tall / 2], [x - gap - half, y - tall / 2]];
    });
    const reach = ([x, y]: readonly [number, number]) => Math.hypot(x - middle.x * zoom, (y + tall / 2 - middle.y * zoom) * 1.15);
    return [[middle.x * zoom, middle.y * zoom - tall / 2], ...places.sort((a, b) => reach(a) - reach(b))];
  };

  starts.forEach((id, region) => {
    const { name } = content.regions[region];
    const { x, y } = spots[id];
    const look = { color: id === start ? '#ffffff' : color, size: far ? 15 : 17, weight: 700 };
    if (!far) {
      const outward = ([px, py]: readonly [number, number]) => (px - x * zoom) * x + (py + look.size * 0.6 - y * zoom) * y;
      return put(name, { x, y }, beside(x * zoom, y * zoom, (START_RADIUS + 2) * zoom + 3, name, look.size, look.weight).sort((a, b) => outward(b) - outward(a)), look, true);
    }
    const own = spots.filter(spot => spot.region === region && spot.cluster >= 0).map(spot => spot.id);
    put(name, middleOf(own), around(own, name, look.size, look.weight), look, true);
  });

  const named = (id: number, size: number, tint: string, force: boolean) => {
    const node = nodes[id];
    put(node.name, node, beside(node.x * zoom, node.y * zoom, (NODE_RADIUS[node.kind] + (id === picked ? 12 : 0)) * zoom, node.name, size, 600), { color: tint, size, weight: 600 }, force);
  };
  if (!isStart(shape, picked) && nodes[picked].kind !== 'travel') named(picked, 13, '#ffffff', true);
  for (const node of nodes) if (node.kind === 'cornerstone' && node.id !== picked) named(node.id, far ? 11 : 14, taken.has(node.id) ? '#ffffff' : '#dbe4f0', taken.has(node.id));
  if (far) return names;

  clusters.forEach((ids, cluster) => {
    const text = clusterName(content, cluster);
    const look = { color, size: 14, weight: 700 };
    put(text, middleOf(ids), around(ids, text, look.size, look.weight), look, true);
  });
  if (zoom >= NOTABLES_FROM) for (const node of nodes) if (node.kind === 'notable' && node.id !== picked) named(node.id, 12, '#e2e8f0', false);
  if (zoom >= STEPS_FROM) for (const node of nodes) if (node.kind === 'step' && node.id !== picked) named(node.id, 12, '#b6c2d4', false);
  return names;
}
