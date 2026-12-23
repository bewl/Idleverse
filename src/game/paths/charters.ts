import { payIsk } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { FocusId } from '@/game/focus/focus.config';
import type { Charter, CharterBranch, CharterPlan, PathNews, QuietRule } from '@/types/paths.types';
import { postTier, postWorking } from '@/game/systems/factions/posts';
import { EMPTY_PLAN, LAW_STEP, hasStep } from '@/game/paths/charter.rules';
import { regionMap, regionName, systemOf } from '@/game/paths/places';
import { pathRank, pathsAtRank, pathsOf, withPaths } from '@/game/paths/ranks';
import { weekOf } from '@/game/paths/signal.rules';

/** <summary>The most charters a corporation holds, one for each post it can have.</summary> */
export const MAX_CHARTERS = 5;

/** <summary>The points a region's charter can have.</summary> */
export const CHARTER_POINTS = 12;

/** <summary>The points the Capital can have, once all four paths are at rank 5.</summary> */
export const CAPITAL_POINTS = 16;

/** <summary>Hours before a plan that takes steps back is in force.</summary> */
export const PLAN_DELAY_HOURS = 24;

const HOUR_MS = 3_600_000;

/** <summary>What one step or law of a branch changes.</summary> */
export interface CharterStep {
  name: string;
  gives: string;
  costs?: string;
}

/** <summary>One branch of a charter: the path whose fifth rank opens it, and its five steps.</summary> */
export interface CharterBranchInfo {
  id: CharterBranch;
  name: string;
  focus: FocusId;
  steps: readonly CharterStep[];
}

/** <summary>The four branches in the order they are shown.</summary> */
export const CHARTER_BRANCHES: readonly CharterBranchInfo[] = [
  { id: 'war', name: 'Pirate war', focus: 'mercenary', steps: [
    { name: 'More pirates', gives: '+1 pirate group in every Dim and Dark system', costs: '+20% ambush chance per group' },
    { name: 'Three leaders', gives: '3 named leaders at once, was 1' },
    { name: 'Hard targets', gives: 'Pirate strength and bounties ×1.8' },
    { name: 'New strongholds', gives: 'A stronghold every 3 days, was 7' },
    { name: 'Open war', gives: 'Leaders come in pairs. Both within an hour drops a Warlord Core', costs: 'No trade routes or NPC convoys in the region' },
  ] },
  { id: 'survey', name: 'Deep survey', focus: 'explorer', steps: [
    { name: 'Fresh signals', gives: 'New signals every 4 h, was 6' },
    { name: 'Long chains', gives: 'Site chains of 5 to 8 steps, was 3 to 5' },
    { name: 'Heavy guardians', gives: 'Dark space site loot ×2.1', costs: 'Dark space guardians ×2.1 as strong' },
    { name: 'Open doors', gives: '2× wormholes, and expeditions start anywhere in the region' },
    { name: 'Dark sky', gives: 'Each week one hidden site holds a Dark Sky Lens', costs: 'The region’s charts go blank each week' },
  ] },
  { id: 'port', name: 'Free port', focus: 'trader', steps: [
    { name: 'Deep markets', gives: 'Markets hold 40% more stock' },
    { name: 'Wide prices', gives: 'Prices swing up to 60% from base, was 40%' },
    { name: 'Always an event', gives: 'A market event is always running' },
    { name: 'Busy lanes', gives: '2× NPC trade' },
    { name: 'One market', gives: 'One price and one shared stock in every market', costs: 'No price gaps inside the region' },
  ] },
  { id: 'forge', name: 'Great Foundry', focus: 'industrialist', steps: [
    { name: 'Hard digging', gives: 'Belts yield 25% more', costs: 'Belts run dry 25% sooner' },
    { name: 'Second line', gives: '+1 factory line at the Outpost' },
    { name: 'Big orders', gives: 'Bulk orders at 2× the size' },
    { name: 'Third trait', gives: 'Ship designs get 3 traits, was 2' },
    { name: 'Company region', gives: 'The Outpost’s factory line runs 2× as fast', costs: 'Ore mined here can only be used, not sold' },
  ] },
];

/** <summary>The quiet rules, one point each.</summary> */
export const QUIET_RULES: ReadonlyArray<{ id: QuietRule; name: string; gives: string; costs: string }> = [
  { id: 'raids', name: 'No raids', gives: 'Posts in the region are never raided', costs: '1 point' },
  { id: 'ambushes', name: 'No ambushes', gives: 'Routes and haulers are never ambushed', costs: 'No protection contracts here' },
  { id: 'guardians', name: 'No guardians', gives: 'No guarded sites', costs: 'No loot from guarded sites' },
];

/** <summary>The charters the corporation holds.</summary> */
export function chartersOf(state: GameState): readonly Charter[] {
  return pathsOf(state).charters ?? [];
}

/** <summary>The charter over a region whether or not it is in force, or null.</summary> */
export function charterOf(state: GameState, regionIndex: number): Charter | null {
  return chartersOf(state).find(charter => charter.regionIndex === regionIndex) ?? null;
}

/** <summary>Influence earned in a region and not spent.</summary> */
export function influenceIn(state: GameState, regionIndex: number): number {
  return pathsOf(state).influence?.[regionIndex] ?? 0;
}

/** <summary>The points a plan spends.</summary> */
export function planPoints(plan: CharterPlan): number {
  return Object.values(plan.steps).reduce((sum, steps) => sum + steps, 0) + plan.quiet.length;
}

/** <summary>The most points a charter can have.</summary> */
export function maxPoints(charter: Charter): number {
  return charter.capital ? CAPITAL_POINTS : CHARTER_POINTS;
}

/** <summary>What the next point of a charter costs, from how many it has.</summary> */
export function pointCost(points: number): { influence: number; credits: number } {
  return { influence: 4 + 2 * points, credits: 1_000_000 * (points + 1) };
}

/** <summary>True when a path's fifth rank has opened a branch.</summary> */
export function branchOpen(state: GameState, branch: CharterBranch): boolean {
  return pathRank(state, CHARTER_BRANCHES.find(entry => entry.id === branch)!.focus) >= 5;
}

/** <summary>The corporation's working Outpost in a region, which a charter needs, or null.</summary> */
export function outpostIn(state: GameState, regionIndex: number): string | null {
  const post = Object.values(state.systems.factions.outposts ?? {})
    .find(entry => postWorking(entry) && postTier(entry) === 3 && systemOf(state.galaxy.seed, entry.systemId)?.regionIndex === regionIndex);
  return post?.systemId ?? null;
}

/** <summary>What keeps a region from getting a charter, in plain words, or null when it can have one.</summary> */
export function charterBlocker(state: GameState, regionIndex: number): string | null {
  if (charterOf(state, regionIndex)) return 'Has a charter';
  if (pathsAtRank(state, 5) === 0) return 'Needs rank 5 in one path';
  if (chartersOf(state).length >= MAX_CHARTERS) return `${MAX_CHARTERS} charters at most`;
  return outpostIn(state, regionIndex) ? null : 'Needs a working Outpost in the region';
}

/** <summary>Opens a charter over a region.</summary> */
export function openCharter(state: GameState, regionIndex: number): GameState | null {
  const systemId = outpostIn(state, regionIndex);
  if (charterBlocker(state, regionIndex) || !systemId) return null;
  const charter: Charter = { regionIndex, systemId, openedAt: state.lastUpdatedAt, points: 0, plan: EMPTY_PLAN };
  return withPaths(state, { charters: [...chartersOf(state), charter] });
}

function withCharter(state: GameState, regionIndex: number, change: Partial<Charter>): GameState {
  return withPaths(state, { charters: chartersOf(state).map(charter => charter.regionIndex === regionIndex ? { ...charter, ...change } : charter) });
}

/** <summary>What keeps a charter from getting its next point, in plain words, or null.</summary> */
export function pointBlocker(state: GameState, charter: Charter): string | null {
  if (charter.points >= maxPoints(charter)) return 'Every point bought';
  const cost = pointCost(charter.points);
  if (influenceIn(state, charter.regionIndex) < cost.influence) return 'Not enough influence';
  return (state.resources.credits ?? 0) < cost.credits ? 'Not enough marks' : null;
}

/** <summary>Buys a charter its next point with influence and marks.</summary> */
export function buyPoint(state: GameState, regionIndex: number): GameState | null {
  const charter = charterOf(state, regionIndex);
  if (!charter || pointBlocker(state, charter)) return null;
  const cost = pointCost(charter.points);
  const paid = payIsk(state, 'charters', -cost.credits, { systemId: charter.systemId });
  const spent = withPaths(paid, { influence: { ...pathsOf(state).influence, [regionIndex]: influenceIn(state, regionIndex) - cost.influence } });
  return withCharter(spent, regionIndex, { points: charter.points + 1 });
}

/** <summary>What keeps a plan from being set, in plain words, or null when it is fine.</summary> */
export function planBlocker(state: GameState, charter: Charter, plan: CharterPlan): string | null {
  if (planPoints(plan) > charter.points) return 'More points than the charter has';
  for (const branch of CHARTER_BRANCHES) {
    const steps = plan.steps[branch.id];
    if (steps < 0 || steps > LAW_STEP) return 'No such step';
    if (steps > 0 && !branchOpen(state, branch.id)) return `${branch.name} is not open yet`;
  }
  return null;
}

/** <summary>True when a plan keeps every step and quiet rule another has.</summary> */
export function onlyAdds(from: CharterPlan, to: CharterPlan): boolean {
  return CHARTER_BRANCHES.every(({ id }) => to.steps[id] >= from.steps[id]) && from.quiet.every(rule => to.quiet.includes(rule));
}

/** <summary>True when two plans are the same.</summary> */
export function samePlan(a: CharterPlan, b: CharterPlan): boolean {
  return onlyAdds(a, b) && onlyAdds(b, a);
}

/** <summary>Sets a charter's plan. New steps count at once; a plan that takes anything back is in force after a day. Going back to the plan in force drops a waiting one.</summary> */
export function setPlan(state: GameState, regionIndex: number, plan: CharterPlan): GameState | null {
  const charter = charterOf(state, regionIndex);
  if (!charter || planBlocker(state, charter, plan)) return null;
  if (onlyAdds(charter.plan, plan)) return withCharter(state, regionIndex, { plan, next: undefined });
  return withCharter(state, regionIndex, { next: { plan, at: state.lastUpdatedAt + PLAN_DELAY_HOURS * HOUR_MS } });
}

/** <summary>Makes a chartered region the Capital, which can have 16 points. One region can be, once every path is at rank 5.</summary> */
export function nameCapital(state: GameState, regionIndex: number): GameState | null {
  if (pathsAtRank(state, 5) < 4 || !charterOf(state, regionIndex) || chartersOf(state).some(charter => charter.capital)) return null;
  return withCharter(state, regionIndex, { capital: true });
}

function blankCharts(state: GameState, regionIndex: number): GameState {
  const keep = new Set([
    state.galaxy.currentSystemId, ...Object.keys(state.systems.factions.outposts ?? {}),
    ...Object.values(state.systems.fleet.fleets).map(fleet => fleet.currentSystemId),
  ]);
  if (state.systems.factions.homeStationSystemId) keep.add(state.systems.factions.homeStationSystemId);
  const visitedSystems = { ...state.galaxy.visitedSystems };
  for (const system of regionMap(state.galaxy.seed).get(regionIndex) ?? []) if (!keep.has(system.id)) delete visitedSystems[system.id];
  return { ...state, galaxy: { ...state.galaxy, visitedSystems } };
}

/** <summary>Puts waiting plans in force, moves a charter to another Outpost when its own is gone, and blanks the charts under Dark sky once a week.</summary> */
export function tickCharters(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  let s = state;
  const news: PathNews[] = [];
  for (const { regionIndex } of chartersOf(state)) {
    let charter = charterOf(s, regionIndex)!;
    if (!s.systems.factions.outposts?.[charter.systemId]) {
      const other = outpostIn(s, regionIndex);
      if (other) s = withCharter(s, regionIndex, { systemId: other });
    }
    if (charter.next && charter.next.at <= nowMs) {
      s = withCharter(s, regionIndex, { plan: charter.next.plan, next: undefined });
      news.push({ title: `${regionName(s.galaxy.seed, regionIndex)}: new plan in force`, body: `${planPoints(charter.next.plan)} of ${charter.points} points spent.`, at: nowMs, tone: 'good', systemId: charter.systemId });
    }
    charter = charterOf(s, regionIndex)!;
    if (!hasStep(s, charter.systemId, 'survey', LAW_STEP)) continue;
    const week = weekOf(nowMs);
    const wiped = pathsOf(s).darkWiped ?? {};
    if (wiped[regionIndex] === week) continue;
    s = withPaths(blankCharts(s, regionIndex), { darkWiped: { ...wiped, [regionIndex]: week } });
    news.push({ title: `Dark sky over ${regionName(s.galaxy.seed, regionIndex)}`, body: 'The region’s charts are blank. One hidden site waits for a fresh survey.', at: nowMs, tone: 'plain', systemId: charter.systemId });
  }
  return { state: s, news };
}
