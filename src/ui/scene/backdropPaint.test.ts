import { describe, expect, it } from 'vitest';
import { nebulaHaze } from '@/ui/scene/backdropPaint';

const project = (wx: number, wy: number) => ({ sx: wx, sy: wy, depth: 1, scale: 1 });
const cloud = { wx: 204, wy: 100, wz: 0, r: 80, rgb: [60, 20, 140] as [number, number, number], a: 0.1 };

describe('nebulaHaze', () => {
  it('is strongest in the middle of a cloud, keeps its colour, and is clear outside it', () => {
    const { wide, pixels } = nebulaHaze([cloud], project, 400, 200);
    const at = (x: number, y: number) => [...pixels.slice((y * wide + x) * 4, (y * wide + x) * 4 + 4)];
    expect(at(25, 12)).toEqual([60, 20, 140, 26]);
    expect(at(30, 12)[3]).toBeLessThan(at(25, 12)[3]);
    expect(at(2, 12)[3]).toBe(0);
  });

  it('builds up where clouds overlap without a jump between neighbours', () => {
    const { wide, pixels } = nebulaHaze(Array.from({ length: 60 }, () => ({ ...cloud, r: 300, a: 0.03 })), project, 400, 200);
    const row = Array.from({ length: wide }, (_, x) => pixels[(12 * wide + x) * 4 + 3]);
    expect(Math.max(...row)).toBeGreaterThan(190);
    for (let x = 1; x < wide; x += 1) expect(Math.abs(row[x] - row[x - 1])).toBeLessThan(12);
  });
});
