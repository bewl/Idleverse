import { meetings, type Plan, type Point } from '@/game/tree/layout/kit';

/** <summary>The least distance between the middles of two nodes.</summary> */
export const LEAST_GAP = 27;

/** <summary>The least distance between a node and a link that is not its own.</summary> */
export const LEAST_CLEARANCE = 15;

/** <summary>The longest a link may be without a skill on it, the ring between the starts apart.</summary> */
export const LONGEST_LINK = 90;

/** <summary>What a check of a tree's drawing found.</summary> */
export interface Findings {
  /** <summary>Everything wrong, in words, with the place it is at.</summary> */
  faults: Array<{ text: string; at: Point }>;
  nodes: number;
  /** <summary>Separate ways round: how many links could go before the tree falls apart.</summary> */
  loops: number;
  /** <summary>The share of nodes that can be reached by more than one way.</summary> */
  onLoops: number;
}

function gapTo(path: readonly Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1];
    const dx = path[i][0] - ax;
    const dy = path[i][1] - ay;
    const share = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + dx * share - x, ay + dy * share - y));
  }
  return best;
}

function bridges(count: number, links: ReadonlyArray<{ a: number; b: number }>): Set<number> {
  const near: Array<Array<[to: number, link: number]>> = Array.from({ length: count }, () => []);
  links.forEach(({ a, b }, id) => {
    near[a].push([b, id]);
    near[b].push([a, id]);
  });
  const seen = new Array<number>(count).fill(0);
  const low = new Array<number>(count).fill(0);
  const found = new Set<number>();
  let clock = 0;
  const visit = (id: number, via: number) => {
    seen[id] = low[id] = ++clock;
    for (const [to, link] of near[id]) {
      if (link === via) continue;
      if (seen[to]) low[id] = Math.min(low[id], seen[to]);
      else {
        visit(to, link);
        low[id] = Math.min(low[id], low[to]);
        if (low[to] > seen[id]) found.add(link);
      }
    }
  };
  for (let id = 0; id < count; id++) if (!seen[id]) visit(id, -1);
  return found;
}

/** <summary>Checks a tree's drawing: nothing overlaps, nothing crosses, no way is empty and everything can be reached.</summary> */
export function inspect({ nodes, links }: Plan): Findings {
  const faults: Findings['faults'] = [];
  nodes.forEach((one, i) => {
    for (let j = i + 1; j < nodes.length; j++) {
      const gap = Math.hypot(one.x - nodes[j].x, one.y - nodes[j].y);
      if (gap < LEAST_GAP) faults.push({ text: `nodes ${gap.toFixed(0)} apart`, at: [one.x, one.y] });
    }
  });
  const isStart = (id: number) => nodes[id].mark === 'start';
  links.forEach((one, i) => {
    let long = 0;
    for (let p = 1; p < one.path.length; p++) long += Math.hypot(one.path[p][0] - one.path[p - 1][0], one.path[p][1] - one.path[p - 1][1]);
    if (long > LONGEST_LINK && !(isStart(one.a) && isStart(one.b))) faults.push({ text: `link of ${long.toFixed(0)} without a skill`, at: one.path[0] });
    if (one.a === one.b) faults.push({ text: 'link to itself', at: one.path[0] });
    nodes.forEach((node, id) => {
      if (id === one.a || id === one.b) return;
      const gap = gapTo(one.path, node.x, node.y);
      if (gap < LEAST_CLEARANCE) faults.push({ text: `node ${gap.toFixed(0)} from another link`, at: [node.x, node.y] });
    });
    for (let j = i + 1; j < links.length; j++) {
      const other = links[j];
      if (one.a === other.a || one.a === other.b || one.b === other.a || one.b === other.b) {
        if ((one.a === other.a && one.b === other.b) || (one.a === other.b && one.b === other.a)) faults.push({ text: 'two links between the same nodes', at: one.path[0] });
        continue;
      }
      for (const at of meetings(one.path, other.path, false)) faults.push({ text: 'links cross', at });
    }
  });

  const near: number[][] = nodes.map(() => []);
  for (const { a, b } of links) {
    near[a].push(b);
    near[b].push(a);
  }
  const first = Math.max(0, nodes.findIndex(node => node.mark === 'start'));
  const reached = new Set([first]);
  for (const id of reached) for (const to of near[id]) reached.add(to);
  nodes.forEach((node, id) => { if (!reached.has(id)) faults.push({ text: 'cannot be reached', at: [node.x, node.y] }); });
  const open = new Set([first]);
  for (const id of open) for (const to of near[id]) if (nodes[to].mark !== 'cornerstone') open.add(to);
  nodes.forEach((node, id) => { if (reached.has(id) && !open.has(id) && node.mark !== 'cornerstone') faults.push({ text: 'only reached through a cornerstone', at: [node.x, node.y] }); });
  const starts = nodes.filter(node => node.mark === 'start').length;
  if (starts !== 6) faults.push({ text: `${starts} starts`, at: [0, 0] });

  const cut = bridges(nodes.length, links);
  const looped = new Set(links.flatMap(({ a, b }, id) => cut.has(id) ? [] : [a, b]));
  return { faults, nodes: nodes.length, loops: links.length - nodes.length + 1, onLoops: looped.size / nodes.length };
}
