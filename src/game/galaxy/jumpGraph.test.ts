import { describe, expect, it } from 'vitest';
import type { StarSystem } from '@/types/galaxy.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { jumpCounts, jumpGraph, shortestTree, systemsById } from '@/game/galaxy/jumpGraph';
import { findRoute, lyToUnits } from '@/game/galaxy/route.logic';
import { DEFAULT_GALAXY_SEED } from '@/stores/initialState';

const systems: StarSystem[] = generateGalaxy(DEFAULT_GALAXY_SEED);
const RANGE_LY = 15;
const graph = jumpGraph(systems, lyToUnits(RANGE_LY));

describe('remembered paths', () => {
  it('are as short as the jump counts say, one allowed jump at a time', () => {
    const counts = jumpCounts(graph, 'home');
    const reached = [...counts.keys()].filter((_, index) => index % 97 === 1);
    expect(reached.length).toBeGreaterThan(5);
    for (const id of reached) {
      const route = findRoute(systems, 'home', id, RANGE_LY)!;
      expect(route.hops).toBe(counts.get(id));
      expect(route.path[0]).toBe('home');
      expect(route.path[route.path.length - 1]).toBe(id);
      const steps = route.path.map(step => graph.indexById.get(step)!);
      steps.slice(1).forEach((step, index) => expect(graph.neighbours[steps[index]]).toContain(step));
    }
  });

  it('are kept between calls and stay apart for each origin', () => {
    const home = graph.indexById.get('home')!;
    const other = graph.neighbours[home][0];
    expect(shortestTree(graph, home)).toBe(shortestTree(graph, home));
    expect(shortestTree(graph, other)).not.toBe(shortestTree(graph, home));
    expect(shortestTree(graph, home)[home]).toBe(-1);
    expect(shortestTree(graph, home)[other]).toBe(home);
    expect(jumpCounts(graph, 'home')).toBe(jumpCounts(graph, 'home'));
    expect(systemsById(systems).get('home')).toBe(systems[home]);
  });
});
