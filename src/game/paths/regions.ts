import type { GameState } from '@/types/game.types';
import { baseSystemId, systemOf } from '@/game/paths/places';
import { chartersOf } from '@/game/paths/charters';

/** <summary>The most regions the Paths panel lists.</summary> */
export const REGIONS_LISTED = 8;

const known = new WeakMap<object, readonly number[]>();

function chartedRegions(state: GameState): readonly number[] {
  const charted = state.galaxy.visitedSystems ?? {};
  let regions = known.get(charted);
  if (!regions) {
    const counts = new Map<number, number>();
    for (const id of Object.keys(charted)) {
      const region = systemOf(state.galaxy.seed, id)?.regionIndex;
      if (region !== undefined) counts.set(region, (counts.get(region) ?? 0) + 1);
    }
    known.set(charted, regions = [...counts].sort((a, b) => b[1] - a[1]).map(([region]) => region));
  }
  return regions;
}

/** <summary>The regions the corporation works in: HQ's first, then chartered ones, ones with a post, and those with the most charted systems.</summary> */
export function workingRegions(state: GameState): number[] {
  const home = systemOf(state.galaxy.seed, baseSystemId(state))?.regionIndex;
  const posts = Object.keys(state.systems.factions.outposts ?? {}).map(id => systemOf(state.galaxy.seed, id)?.regionIndex);
  const all = [home, ...chartersOf(state).map(charter => charter.regionIndex), ...posts, ...chartedRegions(state)];
  return [...new Set(all.filter((region): region is number => region !== undefined))].slice(0, REGIONS_LISTED);
}
