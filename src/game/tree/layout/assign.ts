import type { TreeContent } from '@/game/tree/content.types';
import type { Plan } from '@/game/tree/layout/kit';

/** <summary>The kind, region, cluster and variant of every node of a drawing, and the start of each region.</summary> */
export interface Assignment {
  kinds: Array<'travel' | 'step' | 'notable' | 'cornerstone'>;
  regions: number[];
  /** <summary>The cluster of each node, 0 to 35; -1 for travel.</summary> */
  clusters: number[];
  variants: number[];
  starts: number[];
}

interface Wanted {
  stones: number;
  least: number;
  weight: number;
}

const SIX = [0, 1, 2, 3, 4, 5];
const DEPTHS = [0.5, 0.72, 0.18, 0.22, 0.78, 0.78];
const REGION_TRIES = 60_000;
const CLUSTER_TRIES = 6_000;
const CLUSTER_STEPS = 4_000;

const ORDERS: number[][] = [];
const arrange = (order: number[]) => {
  if (order.length === 6) ORDERS.push(order);
  else for (const at of SIX) if (!order.includes(at)) arrange([...order, at]);
};
arrange([]);

function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function cheapest(costs: readonly (readonly number[])[]): { order: number[]; cost: number } {
  let best = { order: ORDERS[0], cost: Infinity };
  for (const order of ORDERS) {
    let cost = 0;
    for (let i = 0; i < 6 && cost < best.cost; i++) cost += costs[i][order[i]];
    if (cost < best.cost) best = { order, cost };
  }
  return best;
}

function distances(near: ReadonlyArray<ReadonlyArray<readonly [to: number, length: number]>>, from: number, allowed: (id: number) => boolean): number[] {
  const found = new Array<number>(near.length).fill(Infinity);
  found[from] = 0;
  const open = [from];
  for (let i = 0; i < open.length; i++) {
    for (const [to, length] of near[open[i]]) {
      if (!allowed(to) || found[open[i]] + length >= found[to] - 1e-6) continue;
      found[to] = found[open[i]] + length;
      open.push(to);
    }
  }
  return found;
}

function staysWhole(near: ReadonlyArray<ReadonlyArray<readonly [to: number, length: number]>>, regionOf: readonly number[], without: number): boolean {
  const region = regionOf[without];
  const rest = regionOf.flatMap((owner, id) => owner === region && id !== without ? [id] : []);
  const reached = distances(near, rest[0], id => regionOf[id] === region && id !== without);
  return rest.every(id => reached[id] < Infinity);
}

function evenOut(near: ReadonlyArray<ReadonlyArray<readonly [to: number, length: number]>>, regionOf: number[], isStone: readonly boolean[], fixed: readonly number[], targets: readonly number[], stonesOf: readonly number[]): void {
  const count = (region: number, stones: boolean) => regionOf.filter((owner, id) => owner === region && (!stones || isStone[id])).length;
  const price = (region: number, size: number, stones: number) => (size - targets[region]) ** 2 / 10 + Math.abs(stones - stonesOf[region]) * 60;
  for (let moved = true; moved;) {
    moved = false;
    regionOf.forEach((from, id) => {
      if (fixed.includes(id)) return;
      const stone = isStone[id] ? 1 : 0;
      const held = near[id].filter(([to]) => regionOf[to] === from).length;
      for (const to of new Set(near[id].map(([next]) => regionOf[next]))) {
        if (to === from || regionOf[id] !== from) continue;
        const gained = near[id].filter(([next]) => regionOf[next] === to).length;
        const before = price(from, count(from, false), count(from, true)) + price(to, count(to, false), count(to, true));
        const after = price(from, count(from, false) - 1, count(from, true) - stone) + price(to, count(to, false) + 1, count(to, true) + stone);
        if (after + (held - gained) * 0.8 > before - 0.2 || !staysWhole(near, regionOf, id)) continue;
        regionOf[id] = to;
        moved = true;
      }
    });
  }
}

const wantedOf = (cluster: TreeContent['regions'][number]['clusters'][number]): Wanted => {
  const stones = cluster.cornerstone ? 1 : 0;
  const least = cluster.steps.length + cluster.notables.length + stones;
  return { stones, least, weight: 5 + cluster.notables.length * 1.3 + stones + cluster.steps.length * 0.6 };
};

/** <summary>Shares a drawing out among a tree's regions and clusters, so that every cluster is one connected patch with room for its skills, and picks the places of its notable skills.</summary>
 * <param name="seed">Another number gives another way to share the same drawing.</param>
 * <returns>The assignment, how far it is from what was wanted, and everything that could not be met, in words.</returns>
 */
export function assign(plan: Plan, content: TreeContent, seed: number): { assignment: Assignment; cost: number; misses: string[] } {
  const { nodes, links } = plan;
  const random = dice(seed);
  const misses: string[] = [];
  let spent = 0;
  const near: Array<Array<readonly [number, number]>> = nodes.map(() => []);
  for (const { a, b } of links) {
    const length = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
    near[a].push([b, length]);
    near[b].push([a, length]);
  }
  const everywhere = () => true;
  const hubs = nodes.flatMap((node, id) => node.mark === 'start' ? [id] : []);
  const isStone = nodes.map(node => node.mark === 'cornerstone');
  const fromHubs = hubs.map(id => distances(near, id, everywhere));
  const wanted = content.regions.map(region => region.clusters.map(wantedOf));
  const stonesOf = wanted.map(clusters => sum(clusters.map(entry => entry.stones)));
  const weights = wanted.map(clusters => sum(clusters.map(entry => entry.weight)));
  const targets = weights.map(weight => nodes.length * (0.5 / 6 + 0.5 * weight / sum(weights)));

  const owners = (offsets: readonly number[]) => nodes.map((_, id) => {
    let best = 0;
    for (let hub = 1; hub < 6; hub++) if (fromHubs[hub][id] + offsets[hub] < fromHubs[best][id] + offsets[best]) best = hub;
    return best;
  });
  const judge = (offsets: readonly number[]) => {
    const owner = owners(offsets);
    const sizes = SIX.map(() => 0);
    const stones = SIX.map(() => 0);
    owner.forEach((hub, id) => {
      sizes[hub]++;
      if (isStone[id]) stones[hub]++;
    });
    const costs = SIX.map(hub => SIX.map(region => (sizes[hub] - targets[region]) ** 2 / 10 + Math.abs(stones[hub] - stonesOf[region]) * 200));
    return { owner, offsets, ...cheapest(costs) };
  };
  let regions = judge(SIX.map(() => 0));
  for (let i = 0, reach = 160; i < REGION_TRIES / 6; i++, reach = 20 + 140 * (1 - i * 6 / REGION_TRIES)) {
    const next = judge(regions.offsets.map(offset => random() < 0.5 ? offset : offset + (random() - 0.5) * reach));
    if (next.cost <= regions.cost) regions = next;
  }
  const regionOf = regions.owner.map(hub => regions.order[hub]);
  for (let round = 0; round < 3; round++) {
    evenOut(near, regionOf, isStone, hubs, targets, stonesOf);
    const { order } = cheapest(SIX.map(from => {
      const ids = regionOf.flatMap((region, id) => region === from ? [id] : []);
      return SIX.map(to => (ids.length - targets[to]) ** 2 / 10 + Math.abs(ids.filter(id => isStone[id]).length - stonesOf[to]) * 200);
    }));
    regionOf.forEach((region, id) => { regionOf[id] = order[region]; });
  }
  const starts = SIX.map(region => hubs.find(id => regionOf[id] === region)!);

  const clusters = nodes.map(() => -1);
  const travels = nodes.map((node, id) => node.mark === 'start' || (!isStone[id] && near[id].length === 2 && near[id].some(([to]) => nodes[to].mark === 'start')));
  for (const region of SIX) {
    const inside = nodes.flatMap((_, id) => regionOf[id] === region ? [id] : []);
    const own = new Set(inside);
    const spots = inside.filter(id => !travels[id]);
    const ways = new Map(spots.map(id => [id, distances(near, id, to => own.has(to))]));
    const depth = distances(near, starts[region], to => own.has(to));
    const deepest = Math.max(...spots.map(id => depth[id]));
    const joints = links.filter(({ a, b }) => own.has(a) && own.has(b) && !travels[a] && !travels[b]);
    const goal = wanted[region];
    const total = sum(goal.map(entry => entry.weight));
    const score = (seeds: readonly number[], offsets: readonly number[]) => {
      const shares: number[][] = SIX.map(() => []);
      const part = new Map<number, number>();
      for (const id of spots) {
        let best = 0;
        for (let i = 1; i < 6; i++) if (ways.get(seeds[i])![id] + offsets[i] < ways.get(seeds[best])![id] + offsets[best]) best = i;
        shares[best].push(id);
        part.set(id, best);
      }
      const costs = shares.map(ids => {
        const stones = ids.filter(id => isStone[id]).length;
        const deep = ids.length === 0 ? 0 : sum(ids.map(id => depth[id])) / ids.length / deepest;
        const tags = new Map<string, number>();
        for (const id of ids) for (const tag of nodes[id].formations) tags.set(tag, (tags.get(tag) ?? 0) + 1);
        const stray = ids.length === 0 ? 1 : 1 - Math.max(...tags.values()) / ids.length;
        return goal.map((entry, cluster) => {
          const size = spots.length * entry.weight / total;
          return Math.abs(stones - entry.stones) * 100 + Math.max(0, entry.least - ids.length) * 40 + ((ids.length - size) / size) ** 2 * 6 + (deep - DEPTHS[cluster]) ** 2 * 8 + stray * 1.2;
        });
      });
      const cuts = joints.filter(({ a, b }) => part.get(a) !== part.get(b)).length;
      const { order, cost } = cheapest(costs);
      return { shares, order, cost: cost + cuts * 0.22, seeds, offsets };
    };
    const anchors = spots.filter(id => isStone[id]).slice(0, 6);
    const pick = () => spots[Math.floor(random() * spots.length)];
    const pool = Array.from({ length: CLUSTER_TRIES / 6 }, () => score(SIX.map(at => anchors[at] ?? pick()), SIX.map(() => 0))).sort((a, b) => a.cost - b.cost).slice(0, 4);
    const grown = pool.map(first => {
      let best = first;
      for (let i = 0; i < CLUSTER_STEPS / 4; i++) {
        const at = Math.floor(random() * 6);
        const move = at >= anchors.length && random() < 0.5;
        const seeds = move ? best.seeds.map((id, j) => j === at ? pick() : id) : best.seeds;
        const next = score(seeds, best.offsets.map((offset, j) => j === at ? (move ? 0 : offset + (random() - 0.5) * 120) : offset));
        if (next.cost <= best.cost) best = next;
      }
      return best;
    }).sort((a, b) => a.cost - b.cost)[0];
    spent += grown.cost;
    grown.shares.forEach((ids, i) => { for (const id of ids) clusters[id] = region * 6 + grown.order[i]; });
    SIX.forEach(cluster => {
      const ids = spots.filter(id => clusters[id] === region * 6 + cluster);
      const { name } = content.regions[region].clusters[cluster];
      if (ids.filter(id => isStone[id]).length !== goal[cluster].stones) misses.push(`${name}: wrong cornerstones`);
      if (ids.length < goal[cluster].least) misses.push(`${name}: ${ids.length} places, needs ${goal[cluster].least}`);
    });
  }

  const steps = hubs.map(() => 0);
  const kinds: Assignment['kinds'] = nodes.map((_, id) => travels[id] ? 'travel' : isStone[id] ? 'cornerstone' : 'step');
  const hops = near.map(entries => entries.map(([to]) => [to, 1] as const));
  const special = nodes.map((node, id) => isStone[id] || node.mark === 'start' ? distances(hops, id, everywhere) : null).filter(entry => entry !== null) as number[][];
  const order = SIX.flatMap(region => SIX.map(cluster => region * 6 + cluster)).sort((a, b) => {
    const room = (at: number) => clusters.filter(id => id === at).length / content.regions[Math.floor(at / 6)].clusters[at % 6].notables.length;
    return room(a) - room(b);
  });
  for (const cluster of order) {
    const { notables } = content.regions[Math.floor(cluster / 6)].clusters[cluster % 6];
    const places = nodes.flatMap((_, id) => clusters[id] === cluster && kinds[id] === 'step' ? [id] : []);
    for (let i = 0; i < notables.length; i++) {
      const worth = (id: number) => {
        const gap = Math.min(...special.map(entry => entry[id]));
        return Math.min(4, gap) * 1.5 + (gap === 1 ? -4 : 0) + (near[id].length > 2 ? 2.4 : 0) + (nodes[id].formations.size > 1 ? 0.6 : 0);
      };
      const best = places.filter(id => kinds[id] === 'step').sort((a, b) => worth(b) - worth(a) || a - b)[0];
      if (best === undefined) continue;
      kinds[best] = 'notable';
      special.push(distances(hops, best, everywhere));
    }
  }

  const variants = nodes.map(() => 0);
  const deep = starts.map(id => distances(hops, id, everywhere));
  for (let cluster = 0; cluster < 36; cluster++) {
    const count = content.regions[Math.floor(cluster / 6)].clusters[cluster % 6].steps.length;
    const ids = nodes.flatMap((_, id) => clusters[id] === cluster && kinds[id] === 'step' ? [id] : []).sort((a, b) => deep[Math.floor(cluster / 6)][a] - deep[Math.floor(cluster / 6)][b] || a - b);
    const used = new Array<number>(count).fill(0);
    for (const id of ids) {
      const beside = new Set(near[id].filter(([to]) => clusters[to] === cluster && steps[to] === 1).map(([to]) => variants[to]));
      const free = used.map((times, variant) => ({ variant, times: times + (beside.has(variant) ? 0.9 : 0) })).sort((a, b) => a.times - b.times || a.variant - b.variant)[0];
      variants[id] = free.variant;
      used[free.variant]++;
      steps[id] = 1;
    }
    if (used.some(times => times === 0)) misses.push(`cluster ${cluster}: a skill is shown nowhere`);
  }
  return { assignment: { kinds, regions: regionOf, clusters, variants, starts }, cost: spent, misses };
}
