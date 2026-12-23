import type { TreeContent } from '@/game/tree/content.types';
import type { TreeNode } from '@/game/tree/nodes';
import { CLUSTERS_PER_REGION, type TreeLink, type TreeNodeKind, type TreeShape } from '@/game/tree/shape';

/** <summary>What a kind of node is called on screen.</summary> */
export const KIND_NAME: Readonly<Record<TreeNodeKind, string>> = { travel: 'Travel', step: 'Skill', notable: 'Notable skill', cornerstone: 'Cornerstone' };

/** <summary>The size of each kind of node.</summary> */
export const NODE_RADIUS: Readonly<Record<TreeNodeKind, number>> = { travel: 6, step: 8, notable: 14, cornerstone: 24 };

/** <summary>The size of a start.</summary> */
export const START_RADIUS = 32;

const GROUND = '#04060c';
const PALE = '#e6edf7';

/** <summary>True for the six nodes a build can start from.</summary> */
export function isStart(shape: TreeShape, id: number): boolean {
  return shape.starts.includes(id);
}

/** <summary>The name of a cluster.</summary> */
export function clusterName(content: TreeContent, cluster: number): string {
  return content.regions[Math.floor(cluster / CLUSTERS_PER_REGION)].clusters[cluster % CLUSTERS_PER_REGION].name;
}

/** <summary>How far a node reaches from its middle.</summary> */
export function radiusOf(shape: TreeShape, id: number): number {
  return isStart(shape, id) ? START_RADIUS : NODE_RADIUS[shape.spots[id].kind];
}

/** <summary>The node under a point of the tree, or null.</summary>
 * <param name="reach">How far beside a node still counts, in tree units.</param>
 */
export function nodeAt(shape: TreeShape, x: number, y: number, reach: number): number | null {
  let best: number | null = null;
  let bestGap = reach;
  for (const spot of shape.spots) {
    const gap = Math.hypot(spot.x - x, spot.y - y) - radiusOf(shape, spot.id);
    if (gap < bestGap) {
      best = spot.id;
      bestGap = gap;
    }
  }
  return best;
}

/** <summary>One batch of the drawing: everything with the same look.</summary> */
export interface TreeLayer {
  path: Path2D;
  fill?: string;
  stroke?: string;
  width: number;
  /** <summary>True when the line gets thicker while zoomed out, so it stays visible.</summary> */
  grows: boolean;
  dashed: boolean;
  alpha: number;
}

function wire({ spots }: TreeShape, path: Path2D, { a, b, bend }: TreeLink): void {
  const from = spots[a];
  const to = spots[b];
  path.moveTo(from.x, from.y);
  if (bend) path.bezierCurveTo(bend[0], bend[1], bend[2], bend[3], to.x, to.y);
  else path.lineTo(to.x, to.y);
}

function dot(path: Path2D, x: number, y: number, radius: number): void {
  path.moveTo(x + radius, y);
  path.arc(x, y, radius, 0, Math.PI * 2);
}

function outline({ spots }: TreeShape, path: Path2D, id: number, radius: number): void {
  const { x, y, kind } = spots[id];
  if (kind !== 'cornerstone') return dot(path, x, y, radius);
  path.moveTo(x, y - radius);
  path.lineTo(x + radius, y);
  path.lineTo(x, y + radius);
  path.lineTo(x - radius, y);
  path.closePath();
}

type NodeLook = 'off' | 'open' | 'plan' | 'on';
const LOOKS: readonly NodeLook[] = ['off', 'open', 'plan', 'on'];

/** <summary>The whole tree as batches to draw in order, for a build, the way planned from it and the node picked.</summary> */
export function treeLayers(shape: TreeShape, { color }: TreeContent, start: number | null, taken: ReadonlySet<number>, plan: ReadonlySet<number>, picked: number): TreeLayer[] {
  const { spots, links, starts, near, clusters, ornaments } = shape;
  const layers: TreeLayer[] = [];
  const add = (path: Path2D, look: Partial<TreeLayer>) => layers.push({ path, width: 0, grows: true, dashed: false, alpha: 1, ...look });

  const inside = new Path2D();
  for (const points of ornaments) points.forEach(([x, y], i) => i === 0 ? inside.moveTo(x, y) : inside.lineTo(x, y));
  add(inside, { stroke: color, width: 1.6, alpha: 0.45 });

  const shown = spots[picked].cluster;
  const lit = new Path2D();
  const full = new Path2D();
  const whole = clusters.map(ids => ids.every(id => taken.has(id)));
  const lines = { web: new Path2D(), main: new Path2D(), on: new Path2D(), mainOn: new Path2D(), plan: new Path2D() };
  for (const link of links) {
    const { a, b, main } = link;
    const cluster = spots[a].cluster === spots[b].cluster ? spots[a].cluster : -1;
    if (cluster >= 0 && cluster === shown) wire(shape, lit, link);
    else if (cluster >= 0 && whole[cluster]) wire(shape, full, link);
    if (taken.has(a) && taken.has(b)) wire(shape, main ? lines.mainOn : lines.on, link);
    else if (plan.size > 0 && (taken.has(a) || plan.has(a)) && (taken.has(b) || plan.has(b))) wire(shape, lines.plan, link);
    else wire(shape, main ? lines.main : lines.web, link);
  }
  add(full, { stroke: color, width: 40, grows: false, alpha: 0.12 });
  add(lit, { stroke: color, width: 40, grows: false, alpha: 0.2 });
  add(lines.main, { stroke: color, width: 17, grows: false, alpha: 0.13 });
  add(lines.web, { stroke: color, width: 2, alpha: 0.62 });
  add(lines.main, { stroke: color, width: 8, grows: false, alpha: 0.9 });
  add(lines.main, { stroke: GROUND, width: 4, grows: false });
  add(lines.on, { stroke: color, width: 15, grows: false, alpha: 0.32 });
  add(lines.mainOn, { stroke: color, width: 22, grows: false, alpha: 0.34 });
  add(lines.mainOn, { stroke: color, width: 9, grows: false });
  add(lines.on, { stroke: '#ffffff', width: 3.4 });
  add(lines.mainOn, { stroke: '#ffffff', width: 4 });
  add(lines.plan, { stroke: GROUND, width: 9, grows: false });
  add(lines.plan, { stroke: '#ffffff', width: 3.4, dashed: true });

  for (const id of starts) {
    const { x, y } = spots[id];
    const on = id === start || taken.has(id);
    const ring = (radius: number) => {
      const path = new Path2D();
      dot(path, x, y, radius);
      return path;
    };
    add(ring(START_RADIUS + 12), { fill: color, alpha: on ? 0.4 : 0.16 });
    add(ring(START_RADIUS), { fill: GROUND, stroke: color, width: 3, grows: false });
    add(ring(START_RADIUS - 7), { stroke: on || start === null || plan.has(id) ? '#ffffff' : '#9fb0c8', width: 8, grows: false });
    if (on) add(ring(START_RADIUS - 17), { fill: color });
  }

  const groups = new Map<string, number[]>();
  for (const { id, kind } of spots) {
    if (starts.includes(id)) continue;
    const look: NodeLook = taken.has(id) ? 'on' : plan.has(id) ? 'plan' : near[id].some(next => taken.has(next)) ? 'open' : 'off';
    const key = `${look}|${kind}`;
    const group = groups.get(key);
    if (group) group.push(id);
    else groups.set(key, [id]);
  }
  for (const look of LOOKS) for (const [key, ids] of groups) {
    const [state, kind] = key.split('|') as [NodeLook, TreeNodeKind];
    if (state !== look) continue;
    const radius = NODE_RADIUS[kind];
    const special = kind === 'notable' || kind === 'cornerstone';
    const all = (size: number) => {
      const path = new Path2D();
      for (const id of ids) outline(shape, path, id, size);
      return path;
    };
    if (kind === 'cornerstone') add(all(radius * 1.5), { fill: color, alpha: look === 'on' ? 0.4 : 0.16 });
    if (look === 'on') add(all(radius * 1.6 + 2), { fill: color, alpha: 0.35 });
    add(all(radius + 2), { fill: GROUND });
    if (look === 'off') add(all(radius), { fill: GROUND, stroke: special ? color : PALE, width: special ? 3.4 : 2.2, alpha: special ? 1 : 0.8 });
    if (look === 'open') add(all(radius), { fill: '#1b2a42', stroke: special ? color : '#ffffff', width: special ? 4.4 : 3 });
    if (look === 'plan') add(all(radius), { fill: '#1c2b45', stroke: '#ffffff', width: 3.4 });
    if (look === 'on') add(all(radius), { fill: special ? color : '#ffffff', stroke: '#ffffff', width: 2.4 });
    if (special) add(all(radius * 0.42), { fill: look === 'on' ? GROUND : '#ffffff', alpha: look === 'off' ? 0.85 : 1 });
  }
  const mark = new Path2D();
  dot(mark, spots[picked].x, spots[picked].y, radiusOf(shape, picked) + 12);
  add(mark, { stroke: '#ffffff', width: 3 });
  return layers;
}

/** <summary>Skills whose name, cluster or effect holds some words, notable ones first.</summary> */
export function findSkills(content: TreeContent, nodes: readonly TreeNode[], linesOf: (node: TreeNode) => string, words: string): TreeNode[] {
  const wanted = words.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return [];
  const rank = { cornerstone: 0, notable: 1, step: 2, travel: 3 } as const;
  const seen = new Set<string>();
  return nodes
    .filter(node => {
      const text = `${node.name} ${node.cluster >= 0 ? clusterName(content, node.cluster) : content.regions[node.region].name} ${linesOf(node)}`.toLowerCase();
      return wanted.every(word => text.includes(word));
    })
    .sort((a, b) => rank[a.kind] - rank[b.kind])
    .filter(node => !seen.has(node.name) && !!seen.add(node.name));
}
