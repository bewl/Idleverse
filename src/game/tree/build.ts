import { FOCUS_DEFINITIONS, FOCUS_IDS, corpFocuses, type FocusId } from '@/game/focus/focus.config';
import type { GameState } from '@/types/game.types';
import type { PathCounter, PathNews, TreeBuild } from '@/types/paths.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { RANK_STEPS, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { PAIRS, pairOpen } from '@/game/paths/pairs';
import { syncDesigns } from '@/game/paths/designs';
import { contractsOpen } from '@/game/paths/contracts';
import { creditOpen } from '@/game/paths/credit';
import { treeModifiers } from '@/game/tree/effects';
import { TREE_KEYS, treeKeyDef, type TreeEffects, type TreeKey } from '@/game/tree/keys';
import type { TreeNeed } from '@/game/tree/keyText';
import { TREE_PATHS } from '@/game/tree/nodes';
import { MAX_CORNERSTONES, TREE_CAP, cornerstonesIn, joinedNodes, routeTo } from '@/game/tree/route';
import { TREE_SHAPE, treeShape } from '@/game/tree/shape';

const EMPTY: TreeBuild = { start: null, nodes: [], xp: 0, shape: TREE_SHAPE };

/** <summary>The corporation's build in a path's tree; an empty one before anything was earned.</summary> */
export function treeBuild(state: Pick<GameState, 'paths'>, path: FocusId): TreeBuild {
  return state.paths?.trees?.[path] ?? EMPTY;
}

/** <summary>Experience a worked site is worth, by security.</summary> */
export const SITE_XP: Readonly<Record<SystemSecurity, number>> = { highsec: 10, lowsec: 20, nullsec: 40 };

/** <summary>Experience for each signal found.</summary> */
export const SIGNAL_XP = 2;

/** <summary>Experience for each system charted.</summary> */
export const CHARTED_XP = 4;

/** <summary>Experience for each site of a finished chain, on top of the sites themselves.</summary> */
export const CHAIN_XP = 20;

/** <summary>Experience for each system on a finished star chart, when it is sold or kept.</summary> */
export const CHART_XP = 5;

/** <summary>Experience for a wormhole searched on an expedition, for each wormhole deep it is.</summary> */
export const WORMHOLE_XP = 60;

const FIRST_POINTS_XP: readonly number[] = [12, 25, 60, 130, 280, 600, 1300, 2700, 4500];
const LATER_POINT_XP = 9000;

const FIRST_TOTALS: readonly number[] = FIRST_POINTS_XP.reduce<number[]>((totals, cost) => [...totals, totals[totals.length - 1] + cost], [0]);

/** <summary>The experience a number of points takes in all: little for the first ones, then the same for each.</summary> */
export function xpForPoints(points: number): number {
  const first = Math.min(points, FIRST_POINTS_XP.length);
  return FIRST_TOTALS[first] + (points - first) * LATER_POINT_XP;
}

/** <summary>The points an amount of experience has earned, up to the most a tree holds.</summary> */
export function pointsFor(xp: number): number {
  const later = Math.floor((xp - xpForPoints(FIRST_POINTS_XP.length)) / LATER_POINT_XP);
  if (later >= 0) return Math.min(TREE_CAP, FIRST_POINTS_XP.length + later);
  return Math.max(0, FIRST_TOTALS.findIndex(total => total > xp) - 1);
}

/** <summary>Points earned and spent in a tree, and how far the next one is.</summary> */
export interface TreePoints {
  earned: number;
  spent: number;
  left: number;
  /** <summary>Experience since the last point; zero once every point is earned.</summary> */
  into: number;
  /** <summary>Experience from the last point to the next; zero once every point is earned.</summary> */
  needed: number;
}

/** <summary>The points of a build.</summary> */
export function treePoints(build: TreeBuild): TreePoints {
  const earned = pointsFor(build.xp);
  const spent = build.nodes.length;
  const full = earned >= TREE_CAP;
  const from = xpForPoints(earned);
  return { earned, spent, left: Math.max(0, earned - spent), into: full ? 0 : build.xp - from, needed: full ? 0 : xpForPoints(earned + 1) - from };
}

function withBuild(state: GameState, path: FocusId, build: TreeBuild): GameState {
  return withPaths(state, { trees: { ...pathsOf(state).trees, [path]: build } });
}

/** <summary>Adds experience to a path's tree.</summary> */
export function earnXp(state: GameState, path: FocusId, amount: number): GameState {
  if (amount <= 0) return state;
  const build = treeBuild(state, path);
  return withBuild(state, path, { ...build, xp: build.xp + amount });
}

/** <summary>Experience for each thing the Mercenary, Trader and Industrialist paths count; for the Trader's trade profit, for each marks, and for factory work, for each second of it before any bonus to speed. Both count less as the total grows.</summary> */
export const COUNT_XP: Readonly<Record<Exclude<FocusId, 'explorer'>, Partial<Record<PathCounter, number>>>> = {
  mercenary: { fightsWon: 1, fightLessons: 1, leadersBeaten: 400, protectionDone: 130, strongholdsTaken: 1500 },
  trader: { tradeEarned: 0.0019, loansRepaid: 400, supplyFilled: 200, partnersAtOnce: 1500 },
  industrialist: { factorySeconds: 0.112, bulkDelivered: 600, techDelivered: 350, designsSold: 200 },
};

/** <summary>The trade profit at which another marks is worth half the experience of the first.</summary> */
export const TRADE_XP_EASES_AT = 18_000_000;

/** <summary>The seconds of factory work that count in full; each one after that counts less and less, down to a tenth.</summary> */
export const FULL_FACTORY_SECONDS = 290_000;

const TENTH_AFTER = 10 ** (2 / 3);

function counted(counter: PathCounter, count = 0): number {
  if (counter === 'tradeEarned') return TRADE_XP_EASES_AT * Math.log1p(count / TRADE_XP_EASES_AT);
  const times = count / FULL_FACTORY_SECONDS;
  if (counter !== 'factorySeconds' || times <= 1) return count;
  return FULL_FACTORY_SECONDS * (3 - 2 / Math.sqrt(Math.min(TENTH_AFTER, times)) + Math.max(0, times - TENTH_AFTER) / 10);
}

/** <summary>Adds the experience for everything these three paths counted since the last time.</summary> */
export function earnCountXp(state: GameState): GameState {
  const { counts, treeCounts = {} } = pathsOf(state);
  if (counts === treeCounts) return state;
  let s = withPaths(state, { treeCounts: counts });
  for (const [path, worth] of Object.entries(COUNT_XP) as Array<[FocusId, Partial<Record<PathCounter, number>>]>) {
    s = earnXp(s, path, (Object.entries(worth) as Array<[PathCounter, number]>).reduce((sum, [counter, each]) => sum + (counted(counter, counts[counter]) - counted(counter, treeCounts[counter])) * each, 0));
  }
  return s;
}

/** <summary>The points left to spend in all trees.</summary> */
export function pointsToSpend(state: Pick<GameState, 'paths'>): number {
  return TREE_PATHS.reduce((sum, path) => sum + treePoints(treeBuild(state, path)).left, 0);
}

/** <summary>Tells of points earned since the player was last told.</summary> */
export function tellPoints(state: GameState, path: FocusId, nowMs: number): { state: GameState; news: PathNews[] } {
  const build = treeBuild(state, path);
  const { earned, left } = treePoints(build);
  const fresh = earned - (build.told ?? 0);
  if (fresh <= 0) return { state, news: [] };
  const { name } = FOCUS_DEFINITIONS[path];
  const title = fresh === 1 ? `${name} skill point earned` : `${fresh} ${name} skill points earned`;
  return { state: withBuild(state, path, { ...build, told: earned }), news: [{ title, body: `${left} to spend in the ${name} tree.`, at: nowMs, tone: 'good', toast: corpFocuses(state.corp).includes(path), tree: path }] };
}

function rebuilt(state: GameState, path: FocusId, build: TreeBuild): GameState {
  const next = withBuild(state, path, build);
  const before = treeModifiers(state);
  const after = treeModifiers(next);
  const modifiers = { ...state.modifiers };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    modifiers[key] = Math.round(((modifiers[key] ?? 0) - (before[key] ?? 0) + (after[key] ?? 0)) * 1e6) / 1e6;
  }
  return syncDesigns({ ...next, modifiers });
}

/** <summary>The nodes a build holds, its start included.</summary> */
export function takenNodes(build: TreeBuild): Set<number> {
  return new Set(build.start === null ? build.nodes : [build.start, ...build.nodes]);
}

/** <summary>Picks where a build starts. Every point spent comes back.</summary>
 * <returns>The new state, or null when builds can't start there.</returns>
 */
export function startTreeAt(state: GameState, path: FocusId, start: number): GameState | null {
  return treeShape(path).starts.includes(start) ? rebuilt(state, path, { ...treeBuild(state, path), start, nodes: [] }) : null;
}

/** <summary>What keeps a node from being taken, in plain words, or null when it can be.</summary>
 * <param name="route">The nodes to take to reach it.</param>
 */
export function skillBlocker(path: FocusId, build: TreeBuild, route: readonly number[]): string | null {
  if (build.start === null) return 'Pick a start first';
  if (route.length === 0) return 'Already taken';
  const shape = treeShape(path);
  if (cornerstonesIn(shape, build.nodes) + cornerstonesIn(shape, route) > MAX_CORNERSTONES) return `All ${MAX_CORNERSTONES} cornerstones used`;
  const short = route.length - treePoints(build).left;
  return short > 0 ? `Needs ${short} more ${short === 1 ? 'point' : 'points'}` : null;
}

/** <summary>Spends points on a node and on everything along the cheapest way to it.</summary>
 * <returns>The new state, or null when there are too few points or no cornerstone is left.</returns>
 */
export function takeSkill(state: GameState, path: FocusId, target: number): GameState | null {
  const build = treeBuild(state, path);
  const route = routeTo(treeShape(path), takenNodes(build), target);
  return skillBlocker(path, build, route) ? null : rebuilt(state, path, { ...build, nodes: [...build.nodes, ...route] });
}

/** <summary>The nodes a build would lose if one were taken back: that one and all that hang on it.</summary> */
export function lostWith(path: FocusId, build: TreeBuild, target: number): number[] {
  if (build.start === null || !build.nodes.includes(target)) return [];
  const taken = takenNodes(build);
  taken.delete(target);
  const kept = joinedNodes(treeShape(path), build.start, taken);
  return build.nodes.filter(id => !kept.has(id));
}

/** <summary>Takes back a node and all that hang on it. The points are free to spend again.</summary>
 * <returns>The new state, or null when the node was not taken.</returns>
 */
export function takeBackSkill(state: GameState, path: FocusId, target: number): GameState | null {
  const build = treeBuild(state, path);
  const lost = new Set(lostWith(path, build, target));
  return lost.size === 0 ? null : rebuilt(state, path, { ...build, nodes: build.nodes.filter(id => !lost.has(id)) });
}

/** <summary>Takes back every point and keeps the start.</summary> */
export function clearTree(state: GameState, path: FocusId): GameState | null {
  const build = treeBuild(state, path);
  return build.nodes.length === 0 ? null : rebuilt(state, path, { ...build, nodes: [] });
}

function needMet(state: GameState, need: TreeNeed): boolean {
  if ('pair' in need) return pairOpen(state, need.pair);
  return rankOpens(state, need.unlock) || (need.unlock === 'credit' && creditOpen(state)) || (need.unlock === 'supply' && contractsOpen(state, 'supply'));
}

const lower = (name: string) => name[0].toLowerCase() + name.slice(1);

function needText(need: TreeNeed): string {
  if ('pair' in need) {
    const { paths, name } = PAIRS.find(pair => pair.id === need.pair)!;
    return `Works from rank 3 in ${paths.map(focus => FOCUS_DEFINITIONS[focus].name).join(' and ')}, with ${lower(name)}`;
  }
  const focus = FOCUS_IDS.find(id => RANK_STEPS[id].some(step => step.unlock === need.unlock))!;
  const step = RANK_STEPS[focus].find(entry => entry.unlock === need.unlock)!;
  return `Works from ${FOCUS_DEFINITIONS[focus].name} rank ${step.rank}, with ${lower(step.unlockName)}`;
}

/** <summary>What has to be reached before all of some effects work, in plain words; empty when they all work now.</summary> */
export function waitingFor(state: GameState, effects: TreeEffects): string[] {
  const waiting = new Set<string>();
  for (const key of Object.keys(effects) as TreeKey[]) {
    const { needs } = treeKeyDef(key);
    if (needs && !needMet(state, needs)) waiting.add(needText(needs));
  }
  return [...waiting];
}

const XP_OF_COUNT: Partial<Record<PathCounter, number>> = { sitesWorked: 15, chainsFinished: 80, chartsDone: 40, deepExpeditions: 360 };

/** <summary>Gives a corporation from before skill trees the experience its past exploring is worth. The other paths catch up by themselves from what they counted.</summary> */
export function withPastXp(state: GameState): GameState {
  if (!state.paths || state.paths.trees?.explorer) return state;
  const xp = Object.entries(XP_OF_COUNT).reduce((sum, [counter, each]) => sum + (pathsOf(state).counts[counter as PathCounter] ?? 0) * each, 0);
  return earnXp(state, 'explorer', xp);
}

/** <summary>Gives back every point spent on an older shape of a tree, with the shared bonuses its skills had added, and tells the player of them again. Bonuses from trained skills have to be rebuilt afterwards.</summary> */
export function withCurrentShape(state: GameState): GameState {
  const old = TREE_PATHS.filter(path => state.paths?.trees?.[path] && treeBuild(state, path).shape !== TREE_SHAPE);
  if (old.length === 0) return state;
  const next = old.reduce((s, path) => withBuild(s, path, { start: null, nodes: [], xp: treeBuild(s, path).xp, told: 0, shape: TREE_SHAPE }), state);
  const added = new Set((Object.keys(TREE_KEYS) as TreeKey[]).flatMap(key => treeKeyDef(key).modifiers ?? []));
  return { ...next, modifiers: Object.fromEntries(Object.entries(state.modifiers ?? {}).filter(([key]) => !added.has(key))) };
}
