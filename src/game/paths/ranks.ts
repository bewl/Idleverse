import type { GameState } from '@/types/game.types';
import type { PathCounter, PathsState } from '@/types/paths.types';
import { FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';

/** <summary>The things ranks open.</summary> */
export type PathUnlock =
  | 'leaders' | 'protection' | 'strongholds' | 'war-branch'
  | 'chains' | 'charts' | 'expeditions' | 'survey-branch'
  | 'credit' | 'supply' | 'partners' | 'port-branch'
  | 'bulk' | 'tech' | 'designs' | 'forge-branch';

/** <summary>One rank above the first: what reaches it and what it opens.</summary> */
export interface RankStep {
  rank: 2 | 3 | 4 | 5;
  counter: PathCounter;
  goal: number;
  /** <summary>The goal in words, such as "Win 10 fights".</summary> */
  goalText: string;
  unlock: PathUnlock;
  unlockName: string;
  /** <summary>What the unlock lets the player do, in one sentence.</summary> */
  unlockText: string;
}

/** <summary>The highest rank in a path.</summary> */
export const TOP_RANK = 5;

/** <summary>What each path does from its first rank.</summary> */
export const FIRST_RANK_NAME: Readonly<Record<FocusId, string>> = {
  mercenary: 'Patrols',
  explorer: 'Scanning',
  trader: 'Trade routes',
  industrialist: 'Refining and building',
};

/** <summary>Every rank of every path, lowest first.</summary> */
export const RANK_STEPS: Readonly<Record<FocusId, readonly RankStep[]>> = {
  mercenary: [
    { rank: 2, counter: 'fightsWon', goal: 10, goalText: 'Win 10 fights', unlock: 'leaders', unlockName: 'Named leaders', unlockText: 'One roams each region with a known strength and a large bounty.' },
    { rank: 3, counter: 'leadersBeaten', goal: 3, goalText: 'Beat 3 named leaders', unlock: 'protection', unlockName: 'Protection contracts', unlockText: 'Corporations pay by the hour for a fleet that guards a system.' },
    { rank: 4, counter: 'protectionDone', goal: 12, goalText: 'Complete 12 protection contracts', unlock: 'strongholds', unlockName: 'Strongholds', unlockText: 'Pirate bases fought in stages. Any fleet can fight any stage, and damage stays.' },
    { rank: 5, counter: 'strongholdsTaken', goal: 4, goalText: 'Take 4 strongholds', unlock: 'war-branch', unlockName: 'Pirate war branch', unlockText: 'Opens in every region charter.' },
  ],
  explorer: [
    { rank: 2, counter: 'sitesWorked', goal: 10, goalText: 'Work 10 sites', unlock: 'chains', unlockName: 'Site chains', unlockText: 'Some sites point to another, with better loot in worse space at each step.' },
    { rank: 3, counter: 'chainsFinished', goal: 8, goalText: 'Finish 8 site chains', unlock: 'charts', unlockName: 'Star charts', unlockText: 'Chart a whole constellation, then sell the chart or keep it.' },
    { rank: 4, counter: 'chartsDone', goal: 25, goalText: 'Complete 25 star charts', unlock: 'expeditions', unlockName: 'Expeditions', unlockText: 'Send a fleet through wormholes for one to three days.' },
    { rank: 5, counter: 'deepExpeditions', goal: 3, goalText: 'Bring 3 expeditions home from Dark space', unlock: 'survey-branch', unlockName: 'Deep survey branch', unlockText: 'Opens in every region charter.' },
  ],
  trader: [
    { rank: 2, counter: 'tradeEarned', goal: 25_000, goalText: 'Earn 25K mk from trade runs', unlock: 'credit', unlockName: 'Credit', unlockText: 'Borrow against your ships and stock at a stated fee and date.' },
    { rank: 3, counter: 'loansRepaid', goal: 4, goalText: 'Repay 4 loans on time, held an hour or more', unlock: 'supply', unlockName: 'Supply contracts', unlockText: 'Deliver a set amount by a set time for a fixed price.' },
    { rank: 4, counter: 'supplyFilled', goal: 25, goalText: 'Fill 25 supply contracts', unlock: 'partners', unlockName: 'Trading partners', unlockText: 'Partners pay a share of their trade for daily deliveries. Routes can make several stops.' },
    { rank: 5, counter: 'partnersAtOnce', goal: 3, goalText: 'Keep 3 partners at once', unlock: 'port-branch', unlockName: 'Free port branch', unlockText: 'Opens in every region charter.' },
  ],
  industrialist: [
    { rank: 2, counter: 'jobsFinished', goal: 10, goalText: 'Finish 10 factory jobs', unlock: 'bulk', unlockName: 'Bulk orders', unlockText: 'Corporations order a large batch of goods by a date.' },
    { rank: 3, counter: 'bulkDelivered', goal: 5, goalText: 'Deliver 5 bulk orders', unlock: 'tech', unlockName: 'Advanced orders', unlockText: 'Orders for advanced parts, at a higher price over market.' },
    { rank: 4, counter: 'techDelivered', goal: 5, goalText: 'Deliver 5 Advanced orders', unlock: 'designs', unlockName: 'Ship designs', unlockText: 'Pick a hull and two traits, name it, then fly it or sell it.' },
    { rank: 5, counter: 'designsSold', goal: 10, goalText: 'Sell 10 ships of your own design', unlock: 'forge-branch', unlockName: 'Great Foundry branch', unlockText: 'Opens in every region charter.' },
  ],
};

const HOME_OF_UNLOCK = new Map<PathUnlock, { focus: FocusId; rank: number }>(
  FOCUS_IDS.flatMap(focus => RANK_STEPS[focus].map(step => [step.unlock, { focus, rank: step.rank }] as const)),
);

const NO_PATHS: PathsState = { counts: {} };

/** <summary>What the four paths have saved; empty for a corporation that has done nothing yet.</summary> */
export function pathsOf(state: GameState): PathsState {
  return state.paths ?? NO_PATHS;
}

/** <summary>The state with some of its saved path data replaced.</summary> */
export function withPaths(state: GameState, change: Partial<PathsState>): GameState {
  return { ...state, paths: { ...pathsOf(state), ...change } };
}

/** <summary>How much of something the corporation has done.</summary> */
export function pathCount(state: GameState, counter: PathCounter): number {
  return pathsOf(state).counts[counter] ?? 0;
}

/** <summary>Adds to what a rank goal counts.</summary> */
export function countPath(state: GameState, counter: PathCounter, amount = 1): GameState {
  if (amount <= 0) return state;
  const { counts } = pathsOf(state);
  return withPaths(state, { counts: { ...counts, [counter]: (counts[counter] ?? 0) + amount } });
}

/** <summary>Raises a count to a value if it is not there yet, for goals about how many at once.</summary> */
export function raisePath(state: GameState, counter: PathCounter, value: number): GameState {
  return countPath(state, counter, value - pathCount(state, counter));
}

/** <summary>The corporation's rank in a path, 1 to 5. Each rank needs the one below it.</summary> */
export function pathRank(state: GameState, focus: FocusId): number {
  let rank = 1;
  for (const step of RANK_STEPS[focus]) {
    if (pathCount(state, step.counter) < step.goal) break;
    rank = step.rank;
  }
  return rank;
}

/** <summary>The next rank to reach in a path, or null at the top.</summary> */
export function nextRankStep(state: GameState, focus: FocusId): RankStep | null {
  return RANK_STEPS[focus].find(step => step.rank === pathRank(state, focus) + 1) ?? null;
}

/** <summary>True once the corporation's rank opens something.</summary> */
export function rankOpens(state: GameState, unlock: PathUnlock): boolean {
  const home = HOME_OF_UNLOCK.get(unlock);
  return !!home && pathRank(state, home.focus) >= home.rank;
}

/** <summary>How many paths have reached a rank.</summary> */
export function pathsAtRank(state: GameState, rank: number): number {
  return FOCUS_IDS.filter(focus => pathRank(state, focus) >= rank).length;
}
