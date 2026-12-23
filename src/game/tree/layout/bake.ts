import type { FocusId } from '@/game/focus/focus.config';
import type { TreeContent } from '@/game/tree/content.types';
import { EXPLORER_TREE } from '@/game/tree/explorer';
import { INDUSTRIALIST_TREE } from '@/game/tree/industrialist';
import { MERCENARY_TREE } from '@/game/tree/mercenary';
import { TRADER_TREE } from '@/game/tree/trader';
import { assign } from '@/game/tree/layout/assign';
import { inspect, type Findings } from '@/game/tree/layout/check';
import { draw as drawExplorer } from '@/game/tree/layout/explorer';
import { draw as drawIndustrialist } from '@/game/tree/layout/industrialist';
import { plan, type PlannedLink, type Point, type Sketch } from '@/game/tree/layout/kit';
import { draw as drawMercenary } from '@/game/tree/layout/mercenary';
import { draw as drawTrader } from '@/game/tree/layout/trader';
import type { BakedTree } from '@/game/tree/shape';

const DRAWINGS: Readonly<Record<FocusId, { draw: () => Sketch; content: TreeContent }>> = {
  mercenary: { draw: drawMercenary, content: MERCENARY_TREE },
  explorer: { draw: drawExplorer, content: EXPLORER_TREE },
  trader: { draw: drawTrader, content: TRADER_TREE },
  industrialist: { draw: drawIndustrialist, content: INDUSTRIALIST_TREE },
};

const KINDS = ['travel', 'step', 'notable', 'cornerstone'];
const EVERY = 3;

const near = (value: number) => Math.round(value * 10) / 10;

function bendOf({ path, curved }: PlannedLink): number[] {
  if (!curved || path.length < 3) return [];
  const last = path.length - 1;
  let length = 0;
  for (let i = 1; i <= last; i++) length += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  const handle = (at: Point, to: Point): number[] => {
    const long = Math.hypot(to[0] - at[0], to[1] - at[1]) || 1;
    return [near(at[0] + (to[0] - at[0]) / long * length / 3), near(at[1] + (to[1] - at[1]) / long * length / 3)];
  };
  return [...handle(path[0], path[1]), ...handle(path[last], path[last - 1])];
}

/** <summary>The finished shape of a path's tree, drawn, shared out and checked.</summary>
 * <param name="seed">Which of the ways to share it out to take.</param>
 */
export function bake(path: FocusId, seed: number): { tree: BakedTree; findings: Findings; cost: number; misses: string[] } {
  const { draw, content } = DRAWINGS[path];
  const sketch = draw();
  const { nodes, links } = plan(sketch);
  const { assignment, cost, misses } = assign({ nodes, links }, content, seed);
  const tree: BakedTree = {
    seed,
    nodes: nodes.map(({ x, y }, id) => [KINDS.indexOf(assignment.kinds[id]), near(x), near(y), assignment.regions[id], assignment.clusters[id], assignment.variants[id]]),
    links: links.map(link => [link.a, link.b, link.weight === 'main' ? 1 : 0, ...bendOf(link)]),
    starts: assignment.starts,
    ornaments: sketch.ornaments.map(({ points, curved }) => points.filter((_, i) => !curved || i % EVERY === 0 || i === points.length - 1).map(([x, y]) => [near(x), near(y)])),
  };
  return { tree, findings: inspect({ nodes, links }), cost, misses };
}

/** <summary>The best of several ways to share out a path's tree.</summary> */
export function bakeBest(path: FocusId, tries: number): ReturnType<typeof bake> {
  return Array.from({ length: tries }, (_, seed) => bake(path, seed + 1)).sort((a, b) => a.misses.length - b.misses.length || a.cost - b.cost)[0];
}
