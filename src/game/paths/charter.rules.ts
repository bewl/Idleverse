import { noteAmounts } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { Charter, CharterBranch, CharterPlan, QuietRule } from '@/types/paths.types';
import type { StarSystem } from '@/types/galaxy.types';
import { systemOf } from '@/game/paths/places';
import { pathsOf, withPaths } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';

/** <summary>The last step of a branch, which is a law.</summary> */
export const LAW_STEP = 5;

/** <summary>What the first Great Foundry step multiplies belt yield by. A belt's ore is gone that much sooner too.</summary> */
export const FORGE_BELT_YIELD = 1.25;

/** <summary>A plan with no points spent.</summary> */
export const EMPTY_PLAN: CharterPlan = { steps: { war: 0, survey: 0, port: 0, forge: 0 }, quiet: [] };

/** <summary>The charter in force over a region: opened, with its Outpost standing and undamaged; null otherwise.</summary> */
export function charterInForce(state: GameState, regionIndex: number): Charter | null {
  const charters = state.paths?.charters;
  if (!charters || charters.length === 0) return null;
  const charter = charters.find(entry => entry.regionIndex === regionIndex);
  if (!charter) return null;
  const post = state.systems.factions.outposts?.[charter.systemId];
  return post && !post.damagedAt && (post.tier ?? 3) === 3 ? charter : null;
}

function charterAt(state: GameState, place: string | StarSystem): Charter | null {
  if (!state.paths?.charters?.length) return null;
  const system = typeof place === 'string' ? systemOf(state.galaxy.seed, place) : place;
  return system ? charterInForce(state, system.regionIndex) : null;
}

/** <summary>True when the charter over a system's region has taken a step of a branch.</summary> */
export function hasStep(state: GameState, place: string | StarSystem, branch: CharterBranch, step: number): boolean {
  return (charterAt(state, place)?.plan.steps[branch] ?? 0) >= step;
}

/** <summary>True when the charter over a region has taken a step of a branch.</summary> */
export function regionHasStep(state: GameState, regionIndex: number, branch: CharterBranch, step: number): boolean {
  return (charterInForce(state, regionIndex)?.plan.steps[branch] ?? 0) >= step;
}

/** <summary>True when the charter over a system's region turns something off.</summary> */
export function isQuiet(state: GameState, place: string | StarSystem, rule: QuietRule): boolean {
  return charterAt(state, place)?.plan.quiet.includes(rule) ?? false;
}

/** <summary>How far prices swing from base in a system's markets, as a share: 0.4, or 0.6 where the second Free port step is taken, and what skills add.</summary> */
export function priceSpan(state: GameState, systemId: string): number {
  return Math.max(0.1, (hasStep(state, systemId, 'port', 2) ? 0.6 : 0.4) + treeValue(state, 'swing'));
}

/** <summary>The system whose stock and price a system's markets use: its own, or the Outpost's under the One market law.</summary> */
export function poolSystem(state: GameState, systemId: string): string {
  const charter = charterAt(state, systemId);
  return charter && charter.plan.steps.port >= LAW_STEP ? charter.systemId : systemId;
}

/** <summary>True where the Open war law keeps the corporation's trade routes out.</summary> */
export function closedToTrade(state: GameState, systemId: string): boolean {
  return hasStep(state, systemId, 'war', LAW_STEP);
}

const eventRegionLists = new WeakMap<readonly Charter[], { key: string; regions: readonly number[] }>();
const NO_REGIONS: readonly number[] = [];

/** <summary>The regions where a market event is always running.</summary> */
export function eventRegions(state: GameState): readonly number[] {
  const charters = state.paths?.charters;
  if (!charters?.length) return NO_REGIONS;
  const regions = charters.filter(charter => regionHasStep(state, charter.regionIndex, 'port', 3)).map(charter => charter.regionIndex);
  const key = regions.join();
  const known = eventRegionLists.get(charters);
  if (known?.key === key) return known.regions;
  eventRegionLists.set(charters, { key, regions });
  return regions;
}

/** <summary>Adds influence in a system's region for work done there, with what skills add.</summary> */
export function earnInfluence(state: GameState, systemId: string, amount: number): GameState {
  const system = systemOf(state.galaxy.seed, systemId);
  if (!system || amount <= 0) return state;
  const earned = Math.max(0, amount * (1 + treeValue(state, 'influence')));
  const influence = pathsOf(state).influence ?? {};
  return withPaths(noteAmounts(state, { [`i:${system.regionIndex}`]: earned }), { influence: { ...influence, [system.regionIndex]: (influence[system.regionIndex] ?? 0) + earned } });
}
