import { describe, expect, it } from 'vitest';
import { easeZoom, flightCamera, type ZoomGoal } from '@/ui/scene/mapFlight';
import { CHART_PER_LY, CROSS_IN, CROSS_OUT, SYSTEM_SEEN_LY, galaxyCovered, systemShown, toChartCamera, toGalaxyCamera } from '@/ui/scene/zoomLink';
import { chartView } from '@/ui/scene/system/chartCamera';
import { buildCam3 } from '@/ui/scene/galaxy/galaxyMap.model';

const star = [12, -3, 40] as const;
const camera = { theta: 0.7, phi: 1.05, dist: 6, tx: 13, ty: -2.6, tz: 41 };

describe('one zoom across both maps', () => {
  it('puts the star at the same place on screen on both maps, at any window size', () => {
    for (const [width, height] of [[1300, 800], [700, 900], [2400, 1000]]) {
      const galaxy = buildCam3(camera.theta, camera.phi, camera.dist, camera.tx, camera.ty, camera.tz, width, height).project(...star)!;
      const chart = chartView(toChartCamera(camera, star, width, height), width, height).project([0, 0, 0])!;
      expect(Math.abs(chart.x - galaxy.sx)).toBeLessThan(6);
      expect(Math.abs(chart.y - galaxy.sy)).toBeLessThan(6);
    }
  });

  it('comes back to the camera it left', () => {
    const back = toGalaxyCamera(toChartCamera(camera, star, 1300, 800), star, 1300, 800);
    for (const key of ['theta', 'phi', 'dist', 'tx', 'ty', 'tz'] as const) expect(back[key]).toBeCloseTo(camera[key], 8);
  });

  it('shows the system before the galaxy fades, and hides the galaxy only inside the system', () => {
    expect(systemShown(SYSTEM_SEEN_LY * CHART_PER_LY)).toBe(0);
    expect(systemShown(CROSS_OUT)).toBe(1);
    expect(galaxyCovered(5000)).toBe(0);
    expect(galaxyCovered(CROSS_OUT)).toBeGreaterThan(0);
    expect(galaxyCovered(1800)).toBe(1);
    expect(CROSS_OUT).toBeGreaterThan(CROSS_IN);
  });
});

describe('easeZoom', () => {
  const goal: ZoomGoal = { dist: 3, anchor: [...star], closing: true };

  it('arrives at the goal in small even steps, bringing the star to the middle', () => {
    let now = { ...camera, dist: 28, tx: 24, tz: 30 };
    const start = Math.hypot(now.tx - star[0], now.ty - star[1], now.tz - star[2]) / now.dist;
    let done = false;
    for (let frame = 0; frame < 200 && !done; frame += 1) {
      const next = easeZoom(now, goal, 1 / 60);
      expect(next.camera.dist).toBeLessThanOrEqual(now.dist);
      expect(now.dist / next.camera.dist).toBeLessThan(1.5);
      now = next.camera;
      done = next.done;
    }
    expect(done).toBe(true);
    expect(now.dist).toBe(3);
    expect(Math.hypot(now.tx - star[0], now.ty - star[1], now.tz - star[2]) / now.dist).toBeLessThan(start * 0.5);
  });

  it('arrives at once when asked to, and keeps the middle without an anchor', () => {
    const next = easeZoom(camera, { dist: 20, anchor: null, closing: false }, Infinity);
    expect(next.done).toBe(true);
    expect(next.camera).toEqual({ ...camera, dist: 20 });
  });
});

describe('flightCamera', () => {
  const far = { theta: 0.2, phi: 1, dist: 80, tx: 10, ty: 0, tz: -4 };
  const near = { theta: 0.2, phi: 1, dist: 4, tx: 0, ty: 1, tz: 0 };

  it('starts and ends on its two cameras and is fastest where the maps meet', () => {
    const speed = (from: typeof far, to: typeof far, time: number, direction: 'in' | 'out') => Math.abs(Math.log(flightCamera(from, to, time + 0.01, direction).dist / flightCamera(from, to, time, direction).dist));
    expect(flightCamera(far, near, 0, 'in').dist).toBeCloseTo(80);
    expect(flightCamera(far, near, 1, 'in').dist).toBeCloseTo(4);
    expect(speed(far, near, 0.98, 'in')).toBeGreaterThan(speed(far, near, 0.3, 'in') * 2);
    expect(speed(near, far, 0, 'out')).toBeGreaterThan(speed(near, far, 0.7, 'out') * 2);
  });
});
