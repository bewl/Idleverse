import { describe, expect, it } from 'vitest';
import { chartScale, layoutFlow, placeOn } from '@/ui/primitives/charts/scale';

describe('chartScale', () => {
  it('covers the values with round marks', () => {
    expect(chartScale(0, 940)).toEqual({ low: 0, high: 1000, ticks: [0, 500, 1000] });
    expect(chartScale(-120, 300).ticks).toContain(0);
  });

  it('copes with no spread', () => {
    const scale = chartScale(0, 0);
    expect(scale.high).toBeGreaterThan(scale.low);
    expect(placeOn(scale, scale.low)).toBe(100);
  });
});

describe('layoutFlow', () => {
  it('keeps labels apart and inside the chart', () => {
    const { left, right } = layoutFlow([{ id: 'a', value: 900 }, { id: 'b', value: 1 }], Array.from({ length: 8 }, (_, index) => ({ id: String(index), value: index === 0 ? 800 : 14 })));
    for (const side of [left, right]) {
      side.forEach((band, index) => { if (index > 0) expect(band.middle - side[index - 1].middle).toBeGreaterThan(11); });
      expect(Math.min(...side.map(band => band.outer))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...side.map(band => band.outer + band.height))).toBeLessThanOrEqual(100.5);
    }
  });

  it('gives both sides the same amount at the middle', () => {
    const { left, right } = layoutFlow([{ id: 'a', value: 60 }, { id: 'b', value: 40 }], [{ id: 'c', value: 100 }]);
    const end = (side: typeof left) => side[side.length - 1].inner + side[side.length - 1].height;
    expect(end(left)).toBeCloseTo(end(right));
  });
});
