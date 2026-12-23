import { describe, expect, it } from 'vitest';
import { clearMapArea, highlightPointer } from '@/ui/scene/galaxy/mapHighlight';

const LENS = { left: 12, top: 72, right: 332, bottom: 588 };

describe('map highlight', () => {
  it('needs no arrow for a system in plain view', () => {
    expect(highlightPointer({ x: 500, y: 300 }, 1000, 600, [LENS])).toBeNull();
  });

  it('points left at a system hidden behind the lens, from the edge of the clear area', () => {
    const pointer = highlightPointer({ x: 100, y: 317 }, 1000, 600, [LENS])!;
    expect(pointer.x).toBeCloseTo(clearMapArea(1000, 600, [LENS]).left);
    expect(Math.cos(pointer.angle)).toBeCloseTo(-1);
  });

  it('keeps the arrow inside the clear area for a system far off the map', () => {
    const area = clearMapArea(1000, 600, [LENS]);
    for (const point of [{ x: 9000, y: -4000 }, { x: -500, y: 9000 }, { x: 600, y: -50 }]) {
      const pointer = highlightPointer(point, 1000, 600, [LENS])!;
      expect(pointer.x).toBeGreaterThanOrEqual(area.left - 0.01);
      expect(pointer.x).toBeLessThanOrEqual(area.right + 0.01);
      expect(pointer.y).toBeGreaterThanOrEqual(area.top - 0.01);
      expect(pointer.y).toBeLessThanOrEqual(area.bottom + 0.01);
    }
  });

  it('does not let a short panel narrow the map, and lifts an arrow that would land on it', () => {
    const moves = { left: 344, top: 480, right: 664, bottom: 588 };
    expect(clearMapArea(1000, 600, [LENS, moves])).toEqual(clearMapArea(1000, 600, [LENS]));
    const pointer = highlightPointer({ x: 300, y: 5000 }, 1000, 600, [LENS, moves])!;
    expect(pointer.y).toBeLessThan(moves.top);
  });

  it('uses the whole map when panels leave almost no room between them', () => {
    const area = clearMapArea(700, 600, [LENS, { left: 400, top: 12, right: 688, bottom: 588 }]);
    expect(area.right - area.left).toBeGreaterThan(500);
  });
});
