import type { StarSystem } from '@/types/galaxy.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';

/** <summary>The name shown for a system the player has not charted yet.</summary> */
export const UNCHARTED_SYSTEM_NAME = 'Uncharted system';

/** <summary>The parts of the galaxy state that say which systems the player knows.</summary> */
export interface ChartKnowledge {
  /** <summary>Systems the player or a fleet has been to, keyed by id.</summary> */
  visitedSystems: Record<string, boolean>;
  /** <summary>The system the player is in now.</summary> */
  currentSystemId: string;
}

/**
 * <summary>Whether the player knows a system: they or one of their fleets has been there, or they are there now. Only charted systems show their name and details.</summary>
 * <param name="knowledge">Which systems the player has visited and where they are.</param>
 * <param name="systemId">The system to check.</param>
 * <returns>True when the system is charted.</returns>
 */
export function isCharted(knowledge: ChartKnowledge, systemId: string): boolean {
  return systemId === knowledge.currentSystemId || !!knowledge.visitedSystems[systemId];
}

/**
 * <summary>The name the player sees for a system: its real name once charted, otherwise a placeholder.</summary>
 * <param name="knowledge">Which systems the player has visited and where they are.</param>
 * <param name="system">The system to name.</param>
 * <returns>The name to show.</returns>
 */
export function chartedName(knowledge: ChartKnowledge, system: StarSystem): string {
  return isCharted(knowledge, system.id) ? system.name : UNCHARTED_SYSTEM_NAME;
}

/** <summary>The system every corporation starts in.</summary> */
export const STARTING_SYSTEM_ID = 'home';

/**
 * <summary>The Lit systems of the starting constellation, which every corporation knows from public star charts before it flies anywhere.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <returns>The ids of those systems, the starting system included.</returns>
 */
export function homeConstellationIds(seed: number): string[] {
  const systems = generateGalaxy(seed);
  const start = systems.find(system => system.id === STARTING_SYSTEM_ID);
  if (!start) return [STARTING_SYSTEM_ID];
  return systems
    .filter(system => system.id === STARTING_SYSTEM_ID || (
      system.security === 'highsec'
      && system.regionName === start.regionName
      && system.constellationIndex === start.constellationIndex
    ))
    .map(system => system.id);
}

/**
 * <summary>Adds the starting constellation's public charts to a set of charted systems. Safe to call more than once.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <param name="visitedSystems">The systems already charted.</param>
 * <returns>A copy with every starting-constellation system charted.</returns>
 */
export function withPublicCharts(seed: number, visitedSystems: Record<string, boolean>): Record<string, boolean> {
  const charted = { ...visitedSystems };
  for (const id of homeConstellationIds(seed)) charted[id] = true;
  return charted;
}
