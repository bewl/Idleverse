import { describe, expect, it } from 'vitest';
import type { FleetHullCount } from '@/game/selectors/fleets';
import { FORMATION_HEIGHT, FORMATION_MAX_SHIPS, FORMATION_WIDTH, layoutFormation, pickShips } from '@/ui/features/fleets/formation';

const FLEETS: Record<string, FleetHullCount[]> = {
  hauler: [{ shipClass: 'hauler', count: 1 }],
  patrol: [{ shipClass: 'cruiser', count: 1 }, { shipClass: 'destroyer', count: 2 }, { shipClass: 'frigate', count: 2 }],
  swarm: [{ shipClass: 'destroyer', count: 2 }, { shipClass: 'frigate', count: 7 }],
  capitals: [{ shipClass: 'battleship', count: 9 }],
  everything: [
    { shipClass: 'battleship', count: 3 }, { shipClass: 'cruiser', count: 3 }, { shipClass: 'exhumer', count: 3 }, { shipClass: 'destroyer', count: 3 },
    { shipClass: 'mining-frigate', count: 3 }, { shipClass: 'hauler', count: 3 }, { shipClass: 'frigate', count: 3 }, { shipClass: 'shuttle', count: 3 },
  ],
};

describe('pickShips', () => {
  it('keeps every ship while they fit', () => {
    expect(pickShips(FLEETS.patrol, 9)).toEqual(['cruiser', 'destroyer', 'destroyer', 'frigate', 'frigate']);
  });

  it('shows one of each class before repeating the largest', () => {
    expect(pickShips([{ shipClass: 'cruiser', count: 8 }, { shipClass: 'frigate', count: 4 }], 4)).toEqual(['cruiser', 'cruiser', 'cruiser', 'frigate']);
  });
});

describe('layoutFormation', () => {
  it.each(Object.entries(FLEETS))('keeps the %s fleet inside the picture', (_, hulls) => {
    const { ships } = layoutFormation(hulls);
    for (const ship of ships) {
      expect(ship.x).toBeGreaterThanOrEqual(0);
      expect(ship.y).toBeGreaterThanOrEqual(0);
      expect(ship.x + ship.width).toBeLessThanOrEqual(FORMATION_WIDTH);
      expect(ship.y + ship.height).toBeLessThanOrEqual(FORMATION_HEIGHT);
    }
  });

  it('draws every ship up to the limit and counts the rest', () => {
    expect(layoutFormation(FLEETS.swarm)).toMatchObject({ hidden: 0 });
    const large = layoutFormation(FLEETS.everything);
    expect(large.ships).toHaveLength(FORMATION_MAX_SHIPS);
    expect(large.hidden).toBe(24 - FORMATION_MAX_SHIPS);
  });

  it('draws nothing for an empty fleet', () => {
    expect(layoutFormation([])).toEqual({ ships: [], hidden: 0 });
  });

  it('draws a class larger the fewer ships there are', () => {
    const alone = layoutFormation([{ shipClass: 'cruiser', count: 1 }]).ships[0].width;
    const crowded = layoutFormation([{ shipClass: 'cruiser', count: 6 }]).ships[0].width;
    expect(alone).toBeGreaterThan(crowded);
  });
});
