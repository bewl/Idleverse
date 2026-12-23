import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import type { FactionId } from '@/types/faction.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { jumpCounts, jumpGraph, systemById } from '@/game/galaxy/jumpGraph';
import { lyToUnits } from '@/game/galaxy/route.logic';

/** <summary>The jump range jobs are measured with, in light-years: what an ordinary fleet flies.</summary> */
export const JOB_JUMP_RANGE_LY = 20;

const near = new WeakMap<readonly StarSystem[], Map<string, ReadonlyMap<string, number>>>();
const regions = new WeakMap<readonly StarSystem[], ReadonlyMap<number, readonly StarSystem[]>>();

/** <summary>The system the corporation works from: HQ, or where it is when it has none.</summary> */
export function baseSystemId(state: GameState): string {
  return state.systems.factions?.homeStationSystemId ?? state.galaxy.currentSystemId;
}

/** <summary>Jumps from a system to every system an ordinary fleet can reach, nearest first.</summary> */
export function hopsFrom(seed: number, systemId: string): ReadonlyMap<string, number> {
  const systems = generateGalaxy(seed);
  let known = near.get(systems);
  if (!known) near.set(systems, known = new Map());
  let hops = known.get(systemId);
  if (!hops) {
    if (known.size > 24) known.clear();
    known.set(systemId, hops = jumpCounts(jumpGraph(systems, lyToUnits(JOB_JUMP_RANGE_LY)), systemId));
  }
  return hops;
}

/** <summary>The systems within a number of jumps of another, that one included, nearest first.</summary> */
export function systemsWithin(seed: number, systemId: string, jumps: number): StarSystem[] {
  const systems = generateGalaxy(seed);
  const found: StarSystem[] = [];
  for (const [id, hops] of hopsFrom(seed, systemId)) {
    if (hops > jumps) break;
    const system = systemById(systems, id);
    if (system) found.push(system);
  }
  return found;
}

/** <summary>A system by id.</summary> */
export function systemOf(seed: number, systemId: string): StarSystem | undefined {
  return systemById(generateGalaxy(seed), systemId);
}

/** <summary>The faction that holds a system now, counting border systems taken with warships the corporation supplied.</summary> */
export function holderOf(state: Pick<GameState, 'paths'>, system: StarSystem): FactionId | null {
  return (state.paths?.ground?.[system.id] as FactionId | undefined) ?? system.factionId ?? null;
}

/** <summary>The systems of every region, by region index.</summary> */
export function regionMap(seed: number): ReadonlyMap<number, readonly StarSystem[]> {
  const systems = generateGalaxy(seed);
  let map = regions.get(systems);
  if (!map) {
    const lists = new Map<number, StarSystem[]>();
    for (const system of systems) {
      const list = lists.get(system.regionIndex);
      if (list) list.push(system);
      else lists.set(system.regionIndex, [system]);
    }
    regions.set(systems, map = lists);
  }
  return map;
}

/** <summary>The name of a region.</summary> */
export function regionName(seed: number, regionIndex: number): string {
  return regionMap(seed).get(regionIndex)?.[0]?.regionName ?? 'Unknown region';
}
