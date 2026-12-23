import type { DiscoveryEntry, GameState } from '@/types/game.types';
import type { PathNews } from '@/types/paths.types';
import { FOCUS_DEFINITIONS, FOCUS_IDS } from '@/game/focus/focus.config';
import { RANK_STEPS, countPath, pathCount, pathRank, pathsOf, withPaths } from '@/game/paths/ranks';
import { settleBought } from '@/game/tree/industrialistRules';
import { tickLoans } from '@/game/paths/credit';
import { tickContracts } from '@/game/paths/contracts';
import { followChains } from '@/game/paths/chains';
import { tickCharts } from '@/game/paths/charts';
import { tickStrongholds } from '@/game/paths/strongholds';
import { tickExpeditions } from '@/game/paths/expeditions';
import { tickPartners } from '@/game/paths/partners';
import { settleBound } from '@/game/paths/bound';
import { tickCharters } from '@/game/paths/charters';
import { tickClaims } from '@/game/paths/pairs';
import { systemOf } from '@/game/paths/places';
import { weekOf } from '@/game/paths/signal.rules';
import { feedSupplyLines } from '@/game/paths/supplyLines';
import { earnInfluence } from '@/game/paths/charter.rules';
import { isLeaderId, leadersInRegion } from '@/game/paths/leaders';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { SIGNAL_XP, SITE_XP, earnCountXp, earnXp, tellPoints } from '@/game/tree/build';
import { TREE_PATHS } from '@/game/tree/nodes';

function newDiscoveries(before: GameState, after: GameState): readonly DiscoveryEntry[] {
  const log = after.systems.fleet.discoveries ?? [];
  const lastId = pathsOf(after).lastDiscoveryId ?? before.systems.fleet.discoveries?.[0]?.id;
  const at = lastId === undefined ? -1 : log.findIndex(entry => entry.id === lastId);
  return at < 0 ? log : log.slice(0, at);
}

function newlyWorked(before: GameState, after: GameState): Array<{ id: string; systemId: string }> {
  return newDiscoveries(before, after).filter(entry => entry.id.startsWith('work-')).map(entry => ({ id: entry.id.slice('work-'.length), systemId: entry.systemId })).reverse();
}

function beatenLeaders(before: GameState, after: GameState): string[] {
  const { npcGroupStates } = after.galaxy;
  if (npcGroupStates === before.galaxy.npcGroupStates) return [];
  return Object.keys(npcGroupStates).filter(id => isLeaderId(id) && !before.galaxy.npcGroupStates[id]);
}

function markDarkSites(state: GameState, worked: ReadonlyArray<{ id: string; systemId: string }>): GameState {
  let s = state;
  for (const site of worked) {
    const region = site.id.startsWith('dark-') ? systemOf(s.galaxy.seed, site.systemId)?.regionIndex : undefined;
    if (region !== undefined) s = withPaths(s, { darkFound: { ...pathsOf(s).darkFound, [region]: weekOf(s.lastUpdatedAt) } });
  }
  return s;
}

function creditLeaders(before: GameState, state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  let s = state;
  const news: PathNews[] = [];
  for (const id of beatenLeaders(before, state)) {
    const leader = leadersInRegion(state, Number(id.split('-')[1]), nowMs).find(entry => entry.id === id)
      ?? leadersInRegion(before, Number(id.split('-')[1]), before.lastUpdatedAt).find(entry => entry.id === id);
    s = countPath(s, 'leadersBeaten');
    if (!leader) continue;
    s = earnInfluence(s, leader.systemId, LEADER_INFLUENCE);
    const beatenAt = { ...pathsOf(s).leaderWins, [id]: nowMs };
    s = withPaths(s, { leaderWins: Object.fromEntries(Object.entries(beatenAt).filter(([, at]) => nowMs - at <= PAIR_WINDOW_MS)) });
    const pair = !!leader.partnerId && beatenAt[leader.partnerId] !== undefined && nowMs - beatenAt[leader.partnerId] <= PAIR_WINDOW_MS;
    if (pair) s = { ...s, resources: { ...s.resources, 'warlord-core': (s.resources['warlord-core'] ?? 0) + 1 } };
    const paid = (state.systems.fleet.combatLog ?? []).find(entry => entry.victory && entry.timestamp === nowMs && entry.npcName === leader.name)?.bountyEarned ?? leader.bounty;
    news.push({ title: `${leader.name} beaten`, body: `Bounty: ${formatCredits(paid)}.${pair ? ' Both of the pair fell within an hour: a Warlord Core was taken.' : ''}`, at: nowMs, tone: 'good', toast: true, systemId: leader.systemId });
  }
  return { state: s, news };
}

/** <summary>Influence a beaten leader earns in the region.</summary> */
export const LEADER_INFLUENCE = 3;

const PAIR_WINDOW_MS = 3_600_000;

/** <summary>How many won fights teach in full. Past them each one teaches less: about a third at twice as many.</summary> */
export const FULL_LESSONS = 750;

/** <summary>What the strengths of beaten pirate groups are worth as fight lessons: more for strong ones, and less for a corporation that has seen it all.</summary> */
function fightLessons(state: GameState, strengths: readonly number[]): number {
  const fresh = Math.min(1, FULL_LESSONS / Math.max(1, pathCount(state, 'fightsWon'))) ** 1.5;
  return Math.round(strengths.reduce((sum, strength) => sum + 14 + strength * 0.34, 0) * fresh);
}

/** <summary>Counts what the corporation did between two states toward its rank goals: fights won, sites worked, trade profits, factory jobs and the seconds of work in them.</summary> */
export function countWork(before: GameState, after: GameState, jobsFinished: number, factorySeconds = 0): GameState {
  const fights = new Set((before.systems.fleet.combatLog ?? []).map(entry => entry.id));
  const won = (after.systems.fleet.combatLog ?? []).filter(entry => entry.victory && entry.id.startsWith('combat-') && !fights.has(entry.id));
  const worked = newlyWorked(before, after).length;
  const runs = new Map((before.systems.fleet.tradeRoutes ?? []).map(route => [route.id, route.totalRunsCompleted]));
  const earned = (after.systems.fleet.tradeRoutes ?? [])
    .filter(route => route.totalRunsCompleted > (runs.get(route.id) ?? 0))
    .reduce((sum, route) => sum + Math.max(0, route.lastRunProfit ?? 0), 0);
  const learned = countPath(after, 'fightLessons', fightLessons(after, won.map(entry => entry.strength ?? 0)));
  return countPath(countPath(countPath(countPath(countPath(learned, 'fightsWon', won.length), 'sitesWorked', worked), 'tradeEarned', Math.round(earned)), 'jobsFinished', jobsFinished), 'factorySeconds', factorySeconds);
}

function tellRanks(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  const told = pathsOf(state).toldRanks ?? {};
  const news: PathNews[] = [];
  let next = told;
  for (const focus of FOCUS_IDS) {
    const rank = pathRank(state, focus);
    const was = told[focus] ?? 1;
    if (rank <= was) continue;
    for (const step of RANK_STEPS[focus]) {
      if (step.rank > was && step.rank <= rank) news.push({ title: `${FOCUS_DEFINITIONS[focus].name} rank ${step.rank}: ${step.unlockName}`, body: step.unlockText, at: nowMs, tone: 'good', toast: true });
    }
    next = { ...next, [focus]: rank };
  }
  return next === told ? { state, news } : { state: withPaths(state, { toldRanks: next }), news };
}

/**
 * <summary>Moves everything the four paths opened forward by one tick, then tells of ranks reached.</summary>
 * <param name="before">The state the tick began with, to measure what was done.</param>
 * <param name="state">The state now, still carrying the time the tick began.</param>
 * <param name="nowMs">The end of the tick.</param>
 * <param name="jobsFinished">Factory jobs finished in this tick.</param>
 * <param name="factorySeconds">The seconds of work in those jobs, before any bonus to speed.</param>
 */
export function tickPaths(before: GameState, state: GameState, nowMs: number, jobsFinished: number, factorySeconds = 0): { state: GameState; news: PathNews[] } {
  const worked = newlyWorked(before, state);
  let s = markDarkSites(countWork(before, state, jobsFinished, factorySeconds), worked);
  const newest = s.systems.fleet.discoveries?.[0]?.id;
  if (newest && newest !== pathsOf(s).lastDiscoveryId) s = withPaths(s, { lastDiscoveryId: newest });
  const news: PathNews[] = [];
  for (const step of [
    (now: GameState) => creditLeaders(before, now, nowMs),
    (now: GameState) => followChains(now, worked, nowMs),
  ]) {
    const result = step(s);
    s = result.state;
    news.push(...result.news);
  }
  for (const step of [tickLoans, tickContracts, tickCharts, tickStrongholds, tickExpeditions, tickPartners, tickClaims, tickCharters]) {
    const result = step(s, nowMs);
    s = result.state;
    news.push(...result.news);
  }
  s = feedSupplyLines(settleBought(settleBound(s)));
  const found = newDiscoveries(before, state).filter(entry => entry.id.startsWith('disc-')).length;
  const workXp = worked.reduce((sum, site) => sum + SITE_XP[systemOf(s.galaxy.seed, site.systemId)?.security ?? 'highsec'], 0);
  const ranks = tellRanks(earnXp(s, 'explorer', found * SIGNAL_XP + workXp), nowMs);
  s = earnCountXp(ranks.state);
  news.push(...ranks.news);
  for (const path of TREE_PATHS) {
    const points = tellPoints(s, path, nowMs);
    s = points.state;
    news.push(...points.news);
  }
  return { state: s, news };
}
