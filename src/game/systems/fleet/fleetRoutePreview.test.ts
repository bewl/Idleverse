import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { previewFleetRoute } from '@/game/systems/fleet/fleet.orders';

describe('fleet route preview', () => {
  const state = structuredClone(createInitialState());
  const fleet = Object.values(state.systems.fleet.fleets)[0];
  const galaxy = generateGalaxy(state.galaxy.seed);
  const origin = galaxy.find(system => system.id === fleet.currentSystemId)!;
  const nearest = galaxy
    .filter(system => system.id !== origin.id)
    .sort((a, b) => Math.hypot(a.x - origin.x, a.y - origin.y, a.z - origin.z) - Math.hypot(b.x - origin.x, b.y - origin.y, b.z - origin.z))[0];

  it('plans a route to a nearby system with a flight time', () => {
    const preview = previewFleetRoute(state, fleet.id, nearest.id, 'shortest', galaxy);
    expect(preview).not.toBeNull();
    expect(preview!.path[0]).toBe(origin.id);
    expect(preview!.path[preview!.path.length - 1]).toBe(nearest.id);
    expect(preview!.hops).toBe(preview!.path.length - 1);
    expect(preview!.totalSeconds).toBeGreaterThan(0);
    expect(preview!.legSecurity).toHaveLength(preview!.hops);
  });

  it('returns nothing for the system the fleet is already in', () => {
    expect(previewFleetRoute(state, fleet.id, origin.id, 'shortest', galaxy)).toBeNull();
  });

  it('does not change the game state', () => {
    const before = JSON.stringify(state.systems.fleet.fleets[fleet.id]);
    previewFleetRoute(state, fleet.id, nearest.id, 'safest', galaxy);
    expect(JSON.stringify(state.systems.fleet.fleets[fleet.id])).toBe(before);
  });
});
