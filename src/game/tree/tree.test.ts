import { describe, expect, it } from 'vitest';
import type { TreeBuild } from '@/types/paths.types';
import { FOCUS_DEFINITIONS } from '@/game/focus/focus.config';
import { foundCorporation } from '@/game/focus/founding';
import { withPaths } from '@/game/paths/ranks';
import { clearTree, earnCountXp, lostWith, pointsFor, pointsToSpend, startTreeAt, takeBackSkill, takeSkill, tellPoints, treeBuild, treePoints, withCurrentShape, withPastXp, xpForPoints } from '@/game/tree/build';
import { sumEffects, treeModifiers, treeValue, withTreeModifiers } from '@/game/tree/effects';
import { TREE_KEYS, treeKeyDef, type TreeKey } from '@/game/tree/keys';
import { TREE_CONTENT, TREE_PATHS, effectLines, treeNodes } from '@/game/tree/nodes';
import { TREE_CAP, joinedNodes, routeTo } from '@/game/tree/route';
import explorer from '@/game/tree/shapes/explorer.json';
import industrialist from '@/game/tree/shapes/industrialist.json';
import mercenary from '@/game/tree/shapes/mercenary.json';
import trader from '@/game/tree/shapes/trader.json';
import { bake } from '@/game/tree/layout/bake';
import { CLUSTERS_PER_REGION, TREE_SHAPE, treeShape } from '@/game/tree/shape';

const nodes = treeNodes('explorer');
const BAKED_WAYS = { mercenary, explorer, trader, industrialist };

function withTree(state: ReturnType<typeof foundCorporation>, build: Partial<TreeBuild>) {
  return withPaths(state, { trees: { explorer: { start: null, nodes: [], xp: 0, ...build } } });
}
const base = () => foundCorporation({ name: 'Test', motto: '', focus: 'explorer' });
const rich = () => withTree(base(), { xp: xpForPoints(TREE_CAP) });

describe.each(TREE_PATHS)('the %s tree', path => {
  const content = TREE_CONTENT[path]!;
  const shape = treeShape(path);

  it('gives every node a name and something to do', () => {
    const nodes = treeNodes(path);
    expect(content.name).toBe(FOCUS_DEFINITIONS[path].name);
    expect(nodes.length).toBe(shape.spots.length);
    for (const node of nodes) {
      expect(node.name, String(node.id)).toBeTruthy();
      expect(effectLines(node.effects).length, node.name).toBeGreaterThan(0);
    }
  });

  it('has as many notables and cornerstones as the shape has places', () => {
    content.regions.forEach((region, r) => region.clusters.forEach((cluster, c) => {
      const id = r * CLUSTERS_PER_REGION + c;
      expect(shape.spots.filter(spot => spot.cluster === id && spot.kind === 'notable').length, cluster.name).toBe(cluster.notables.length);
      expect(shape.spots.filter(spot => spot.cluster === id && spot.kind === 'cornerstone').length, cluster.name).toBe(cluster.cornerstone ? 1 : 0);
    }));
  });

  it('shows every ordinary skill somewhere', () => {
    const shown = new Set(treeNodes(path).map(node => node.name));
    expect(content.regions.flatMap(region => region.clusters.flatMap(cluster => cluster.steps.map(entry => entry[0]))).filter(name => !shown.has(name))).toEqual([]);
  });

  it('keeps effects within their limits', () => {
    const all = sumEffects(path, treeNodes(path).map(node => node.id));
    for (const key of Object.keys(all) as TreeKey[]) {
      const { limit } = treeKeyDef(key);
      if (limit !== undefined) expect(all[key], key).toBeLessThanOrEqual(limit);
    }
  });
});

describe.each(TREE_PATHS)('the shape of the %s tree', path => {
  const shape = treeShape(path);
  const { tree, findings, misses } = bake(path, BAKED_WAYS[path].seed);

  it('is the one its drawing gives, without a fault', () => {
    expect(findings.faults).toEqual([]);
    expect(misses).toEqual([]);
    expect(JSON.parse(JSON.stringify(tree))).toEqual(BAKED_WAYS[path]);
  });

  it('has about four hundred nodes, all in reach, and nearly all on more than one way', () => {
    expect(findings.nodes).toBe(shape.spots.length);
    expect(findings.nodes).toBeGreaterThanOrEqual(380);
    expect(findings.nodes).toBeLessThanOrEqual(420);
    expect(findings.loops).toBeGreaterThanOrEqual(40);
    expect(findings.onLoops).toBeGreaterThan(0.98);
    const all = new Set(shape.spots.map(spot => spot.id));
    for (const start of shape.starts) expect(joinedNodes(shape, start, all).size).toBe(all.size);
  });

  it('starts in six places around the middle, joined in a ring', () => {
    expect(new Set(shape.starts).size).toBe(6);
    shape.starts.forEach((id, region) => {
      expect(shape.spots[id].region).toBe(region);
      expect(Math.hypot(shape.spots[id].x, shape.spots[id].y)).toBeLessThan(200);
      expect(shape.near[id].filter(near => shape.starts.includes(near)).length).toBe(2);
    });
  });

  it('never makes a build take a cornerstone to get past it', () => {
    const plain = new Set(shape.spots.filter(spot => spot.kind !== 'cornerstone').map(spot => spot.id));
    expect(joinedNodes(shape, shape.starts[0], plain).size).toBe(plain.size);
    for (const { id, kind } of shape.spots) if (kind !== 'travel') expect(routeTo(shape, new Set([shape.starts[0]]), id).slice(0, -1).filter(step => shape.spots[step].kind === 'cornerstone'), String(id)).toEqual([]);
  });

  it('gives every region a fair share, and every cluster one patch', () => {
    for (let region = 0; region < 6; region++) {
      const size = shape.spots.filter(spot => spot.region === region).length;
      expect(size / shape.spots.length, String(region)).toBeGreaterThan(0.13);
      expect(size / shape.spots.length, String(region)).toBeLessThan(0.21);
    }
    shape.clusters.forEach((ids, cluster) => {
      const passable = new Set([...ids, ...shape.spots.filter(spot => spot.cluster < 0).map(spot => spot.id)]);
      expect(ids.filter(id => !joinedNodes(shape, ids[0], passable).has(id)), String(cluster)).toEqual([]);
    });
  });
});

describe('the trees together', () => {
  it('have silhouettes of their own', () => {
    const fingerprints = TREE_PATHS.map(path => {
      const { spots, links } = treeShape(path);
      const turns = [0, 0, 0, 0, 0, 0];
      for (const { a, b } of links) turns[Math.round((Math.atan2(spots[b].y - spots[a].y, spots[b].x - spots[a].x) * 180 / Math.PI + 360) % 180 / 30) % 6] += 1 / links.length;
      return turns;
    });
    fingerprints.forEach((one, i) => fingerprints.slice(i + 1).forEach(other => {
      expect(one.reduce((sum, share, at) => sum + Math.abs(share - other[at]), 0)).toBeGreaterThan(0.3);
    }));
  });

  it('use every effect there is, and never the same name twice', () => {
    const used = new Set(TREE_PATHS.flatMap(path => treeNodes(path).flatMap(node => Object.keys(node.effects))));
    expect((Object.keys(TREE_KEYS) as TreeKey[]).filter(key => !used.has(key))).toEqual([]);
    const names = TREE_PATHS.flatMap(path => TREE_CONTENT[path]!.regions.flatMap(region => [region.name, region.travel[0], ...region.clusters.flatMap(cluster => [cluster.name, ...[...cluster.steps, ...cluster.notables, ...(cluster.cornerstone ? [cluster.cornerstone] : [])].map(entry => entry[0])])]));
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
  });

  it('says what each effect does without a stray sign or number', () => {
    for (const key of Object.keys(TREE_KEYS) as TreeKey[]) for (const amount of [0.1, 1]) expect(treeKeyDef(key).text(amount), key).not.toMatch(/NaN|undefined|--|\.\d{3}/);
  });
});

describe('points', () => {
  it('come from experience and stop at the most a tree holds', () => {
    expect(pointsFor(0)).toBe(0);
    for (const points of [1, 2, 10, 77, TREE_CAP]) {
      expect(pointsFor(xpForPoints(points))).toBe(points);
      expect(pointsFor(xpForPoints(points) - 1)).toBe(points - 1);
    }
    expect(pointsFor(1e12)).toBe(TREE_CAP);
  });

  it('are told once', () => {
    const first = tellPoints(withTree(base(), { xp: xpForPoints(3) }), 'explorer', 1);
    expect(first.news.map(entry => entry.title)).toEqual(['3 Explorer skill points earned']);
    expect(tellPoints(first.state, 'explorer', 2).news).toEqual([]);
  });

  it('are given for exploring done before there were trees', () => {
    const old = withPaths(base(), { trees: undefined, counts: { sitesWorked: 100 } } as never);
    expect(treeBuild(withPastXp(old), 'explorer').xp).toBe(1500);
  });

  it('come once from what the other paths count', () => {
    const worked = withPaths(base(), { counts: { fightsWon: 10, factorySeconds: 10 } });
    const paid = earnCountXp(worked);
    expect(treeBuild(paid, 'mercenary').xp).toBeGreaterThan(0);
    expect(treeBuild(paid, 'industrialist').xp).toBeGreaterThan(0);
    expect(treeBuild(paid, 'trader').xp).toBe(0);
    expect(earnCountXp(paid)).toBe(paid);
    const more = earnCountXp(withPaths(paid, { counts: { fightsWon: 11, factorySeconds: 10 } }));
    expect(treeBuild(more, 'mercenary').xp).toBeCloseTo(treeBuild(paid, 'mercenary').xp * 1.1);
  });

  it('left to spend are counted over all trees', () => {
    const state = withPaths(base(), { trees: { explorer: { start: null, nodes: [], xp: xpForPoints(3) }, trader: { start: null, nodes: [], xp: xpForPoints(2) } } });
    expect(pointsToSpend(state)).toBe(TREE_PATHS.reduce((sum, path) => sum + treePoints(treeBuild(state, path)).left, 0));
    expect(pointsToSpend(state)).toBeGreaterThanOrEqual(3);
  });
});

describe('a build', () => {
  const start = treeShape('explorer').starts[0];
  const target = nodes.find(node => node.cluster === 1 && node.kind === 'notable')!.id;

  it('needs a start, then takes the whole way to a skill', () => {
    expect(takeSkill(rich(), 'explorer', target)).toBeNull();
    const taken = takeSkill(startTreeAt(rich(), 'explorer', start)!, 'explorer', target)!;
    const build = treeBuild(taken, 'explorer');
    expect(build.nodes).toContain(target);
    expect(treePoints(build).spent).toBe(build.nodes.length);
    expect(build.nodes.length).toBeGreaterThan(1);
  });

  it('never spends more than was earned', () => {
    const poor = startTreeAt(withTree(base(), { xp: xpForPoints(1) }), 'explorer', start)!;
    expect(takeSkill(poor, 'explorer', target)).toBeNull();
  });

  it('holds three cornerstones at most', () => {
    let state = startTreeAt(rich(), 'explorer', start)!;
    let held = 0;
    for (const stone of nodes.filter(node => node.kind === 'cornerstone')) {
      const next = takeSkill(state, 'explorer', stone.id);
      if (!next) continue;
      state = next;
      held++;
    }
    expect(held).toBeLessThanOrEqual(3);
    expect(held).toBeGreaterThan(0);
  });

  it('loses what hangs on a skill taken back, and leaves bonuses as they were', () => {
    const before = startTreeAt(rich(), 'explorer', start)!;
    let state = before;
    for (const node of nodes.filter(entry => entry.effects.speed || entry.effects.scan).slice(0, 12)) state = takeSkill(state, 'explorer', node.id) ?? state;
    const added = treeModifiers(state);
    expect(Object.keys(added).length).toBeGreaterThan(0);
    for (const [key, amount] of Object.entries(added)) expect(state.modifiers[key]).toBeCloseTo((before.modifiers[key] ?? 0) + amount, 5);
    const first = treeBuild(state, 'explorer').nodes[0];
    const lost = lostWith('explorer', treeBuild(state, 'explorer'), first);
    const back = takeBackSkill(state, 'explorer', first)!;
    expect(treeBuild(back, 'explorer').nodes.length).toBe(treeBuild(state, 'explorer').nodes.length - lost.length);
    const cleared = clearTree(back, 'explorer') ?? back;
    for (const key of Object.keys(added)) expect(cleared.modifiers[key] ?? 0).toBeCloseTo(before.modifiers[key] ?? 0, 5);
  });

  it('adds its bonuses on top of those the corporation has', () => {
    const build = { start, nodes: nodes.filter(node => node.effects.speed).slice(0, 2).map(node => node.id), xp: 0 };
    const state = withTree(base(), build);
    expect(withTreeModifiers(state, { 'warp-speed': 0.1 })['warp-speed']).toBeCloseTo(0.1 + treeValue(state, 'speed'));
    expect(withTreeModifiers(state, {})['warp-speed']).toBeCloseTo(treeValue(state, 'speed'));
  });

  it('is given back when it was made on an older shape, bonuses and all', () => {
    const { start: from, nodes: taken, xp } = treeBuild(takeSkill(startTreeAt(rich(), 'explorer', start)!, 'explorer', target)!, 'explorer');
    const old = { start: from, nodes: taken, xp };
    const state = { ...withTree(base(), { ...old, told: 100 }), modifiers: { 'warp-speed': 0.5, 'market-forecast-hours': 4 } };
    const back = withCurrentShape(state);
    expect(treeBuild(back, 'explorer')).toEqual({ start: null, nodes: [], xp: old.xp, told: 0, shape: TREE_SHAPE });
    expect(back.modifiers).toEqual({ 'market-forecast-hours': 4 });
    expect(withCurrentShape(back)).toBe(back);
  });
});
