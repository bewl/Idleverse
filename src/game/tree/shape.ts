import type { FocusId } from '@/game/focus/focus.config';
import explorer from '@/game/tree/shapes/explorer.json';
import industrialist from '@/game/tree/shapes/industrialist.json';
import mercenary from '@/game/tree/shapes/mercenary.json';
import trader from '@/game/tree/shapes/trader.json';

/** <summary>What a node is: a stop beside a start, an ordinary skill, a notable skill or a cornerstone.</summary> */
export type TreeNodeKind = 'travel' | 'step' | 'notable' | 'cornerstone';

/** <summary>One node's place in a tree.</summary> */
export interface TreeSpot {
  id: number;
  kind: TreeNodeKind;
  x: number;
  y: number;
  /** <summary>The region it is in, 0 to 5.</summary> */
  region: number;
  /** <summary>The cluster it belongs to, 0 to 35, six for each region in turn; -1 for a start and the stops beside it.</summary> */
  cluster: number;
  /** <summary>Which of its cluster's ordinary skills it is.</summary> */
  variant: number;
}

/** <summary>A line between two nodes, bent when it has two control points.</summary> */
export interface TreeLink {
  a: number;
  b: number;
  /** <summary>True for the reinforced lines that carry a tree's silhouette.</summary> */
  main: boolean;
  bend: readonly [number, number, number, number] | null;
}

/** <summary>A tree's shape as the drawing tools write it: nodes as kind, place, region, cluster and variant, links as two nodes, strength and bend.</summary> */
export interface BakedTree {
  /** <summary>Which way of sharing the drawing out was kept.</summary> */
  seed: number;
  nodes: number[][];
  links: number[][];
  starts: number[];
  ornaments: number[][][];
}

/** <summary>The shape of one path's tree. No two paths share one.</summary> */
export interface TreeShape {
  /** <summary>Every node, by id.</summary> */
  spots: readonly TreeSpot[];
  links: readonly TreeLink[];
  /** <summary>The node a build can start from in each region.</summary> */
  starts: readonly number[];
  /** <summary>The nodes linked to each node.</summary> */
  near: readonly (readonly number[])[];
  /** <summary>The nodes of each cluster.</summary> */
  clusters: readonly (readonly number[])[];
  /** <summary>Lines that are only drawn, inside the ring of starts.</summary> */
  ornaments: readonly (readonly (readonly number[])[])[];
  /** <summary>The box around every node.</summary> */
  box: { left: number; top: number; right: number; bottom: number };
}

/** <summary>Goes up whenever nodes move or go, so builds made on an older shape can be given back.</summary> */
export const TREE_SHAPE = 3;

/** <summary>Regions in a tree.</summary> */
export const TREE_REGIONS = 6;

/** <summary>Clusters in each region.</summary> */
export const CLUSTERS_PER_REGION = 6;

const KINDS: readonly TreeNodeKind[] = ['travel', 'step', 'notable', 'cornerstone'];
const BAKED: Readonly<Record<FocusId, BakedTree>> = { mercenary, explorer, trader, industrialist };

function read({ nodes, links, starts, ornaments }: BakedTree): TreeShape {
  const near: number[][] = nodes.map(() => []);
  for (const [a, b] of links) {
    near[a].push(b);
    near[b].push(a);
  }
  const clusters: number[][] = Array.from({ length: TREE_REGIONS * CLUSTERS_PER_REGION }, () => []);
  const spots = nodes.map(([kind, x, y, region, cluster, variant], id): TreeSpot => {
    if (cluster >= 0) clusters[cluster].push(id);
    return { id, kind: KINDS[kind], x, y, region, cluster, variant };
  });
  const across = spots.map(spot => spot.x);
  const down = spots.map(spot => spot.y);
  return {
    spots, starts, near, clusters, ornaments,
    links: links.map(([a, b, main, ...bend]) => ({ a, b, main: main === 1, bend: bend.length === 4 ? [bend[0], bend[1], bend[2], bend[3]] as const : null })),
    box: { left: Math.min(...across), top: Math.min(...down), right: Math.max(...across), bottom: Math.max(...down) },
  };
}

const known = new Map<FocusId, TreeShape>();

/** <summary>The shape of a path's tree.</summary> */
export function treeShape(path: FocusId): TreeShape {
  let shape = known.get(path);
  if (!shape) known.set(path, shape = read(BAKED[path]));
  return shape;
}
