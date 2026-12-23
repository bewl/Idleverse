import { describe, expect, it } from 'vitest';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { createInitialState } from '@/stores/initialState';
import { CHART_EDGE, anomalyPoint, buildSystemChart, chartOrbits, fleetPoint } from '@/ui/scene/system/chartModel';
import { CHART_FAR, CHART_HOME, CHART_NEAR, chartView, clampCamera, mixCameras, zoomAt } from '@/ui/scene/system/chartCamera';
import { hitAt, type ChartHit } from '@/ui/scene/system/chartPaint';
import { CAM3_DEFAULT, buildCam3 } from '@/ui/scene/galaxy/galaxyMap.model';

const { seed } = createInitialState().galaxy;
const home = getSystemById(seed, 'home');

describe('buildSystemChart', () => {
  it('draws a system the same way every time', () => {
    const first = buildSystemChart(home);
    const second = buildSystemChart(home);
    expect(second.planets.map(planet => planet.at)).toEqual(first.planets.map(planet => planet.at));
    expect([...second.belts[0].bands[0].rocks]).toEqual([...first.belts[0].bands[0].rocks]);
  });

  it('keeps every body in order, apart and inside the edge, in every system', () => {
    for (const system of generateGalaxy(seed)) {
      const chart = buildSystemChart(system);
      const orbits = [...chart.planets.map(entry => entry.orbit), ...chart.belts.map(entry => entry.orbit)];
      for (const orbit of orbits) {
        expect(orbit).toBeGreaterThan(80);
        expect(orbit).toBeLessThan(CHART_EDGE);
      }
      for (const belt of chart.belts) {
        expect(belt.bands.length).toBe(belt.body.beltIds.length);
        for (const planet of chart.planets) expect(Math.abs(planet.orbit - belt.orbit)).toBeGreaterThan(belt.halfWidth);
      }
    }
  });

  it('spreads close orbits without changing their order', () => {
    const spread = chartOrbits([400, 100, 105, 110]);
    const places = [100, 105, 110, 400].map(radius => spread.get(radius)!);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places[1] - places[0]).toBeGreaterThan(30);
    expect(chartOrbits([200]).size).toBe(1);
  });

  it('puts a mining fleet on its belt and a scanning fleet beside its signal', () => {
    const chart = buildSystemChart(home);
    const belt = chart.belts[0];
    const miner = fleetPoint(chart, belt.body.id, null, 0);
    expect(Math.hypot(miner[0], miner[2])).toBeCloseTo(belt.orbit);
    const signal = anomalyPoint('s1');
    const scout = fleetPoint(chart, null, 's1', 0);
    expect(Math.hypot(scout[0] - signal[0], scout[2] - signal[2])).toBeLessThan(110);
  });
});

describe('chart camera', () => {
  it('turns the same way as the galaxy map', () => {
    const view = chartView({ theta: CAM3_DEFAULT.theta, phi: CAM3_DEFAULT.phi, dist: 1200, tx: 0, ty: 0, tz: 0 }, 1000, 800);
    const galaxy = buildCam3(CAM3_DEFAULT.theta, CAM3_DEFAULT.phi, 1200, 0, 0, 0, 1000, 800);
    const middle = view.project([0, 0, 0])!;
    for (const [x, z] of [[100, 0], [0, 100], [-80, 60]]) {
      const mine = view.project([x, 0, z])!;
      const theirs = galaxy.project(x, 0, z)!;
      expect(Math.atan2(mine.y - middle.y, mine.x - middle.x)).toBeCloseTo(Math.atan2(theirs.sy - 400, theirs.sx - 500), 5);
    }
  });

  it('finds the point in the orbit plane under the pointer', () => {
    const view = chartView({ ...CHART_HOME, tx: 40, ty: 30, tz: -25 }, 1000, 800);
    const seen = view.project([120, 0, -60])!;
    const ground = view.ground(seen.x, seen.y)!;
    expect(ground.x).toBeCloseTo(120, 3);
    expect(ground.z).toBeCloseTo(-60, 3);
  });

  it('moves the chart with the pointer, whatever the tilt', () => {
    for (const phi of [0.2, 0.92, 1.4]) {
      const camera = { ...CHART_HOME, phi };
      const before = chartView(camera, 1000, 800).project([0, 0, 0])!;
      const after = chartView(chartView(camera, 1000, 800).pan(120, -70), 1000, 800).project([0, 0, 0])!;
      expect(after.x - before.x).toBeCloseTo(120, 3);
      expect(after.y - before.y).toBeCloseTo(-70, 3);
    }
  });

  it('zooms towards a point and stays within reach', () => {
    const point = { x: 200, z: 100 };
    const before = chartView(CHART_HOME, 1000, 800).project([point.x, 0, point.z])!;
    const closer = zoomAt(CHART_HOME, 0.8, point, CHART_EDGE);
    const after = chartView(closer, 1000, 800).project([point.x, 0, point.z])!;
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
    expect(zoomAt(CHART_HOME, 0.001, null, CHART_EDGE).dist).toBe(CHART_NEAR);
    expect(zoomAt(CHART_HOME, 1000, null, CHART_EDGE).dist).toBe(CHART_FAR);
    const far = clampCamera({ ...CHART_HOME, tx: 3000, tz: 4000 }, CHART_EDGE);
    expect(Math.hypot(far.tx, far.tz)).toBeCloseTo(CHART_EDGE);
    expect(mixCameras(CHART_HOME, far, 0).dist).toBeCloseTo(CHART_HOME.dist);
  });
});

describe('hitAt', () => {
  it('prefers a small thing over the belt behind it', () => {
    const hits: ChartHit[] = [
      { key: 'body:belt', selection: { kind: 'body', id: 'belt' }, x: 100, y: 100, radius: 30, soft: true },
      { key: 'fleet:f1', selection: { kind: 'fleet', id: 'f1' }, x: 110, y: 100, radius: 16, soft: false },
    ];
    expect(hitAt(hits, 101, 100)?.key).toBe('fleet:f1');
    expect(hitAt(hits, 80, 100)?.key).toBe('body:belt');
    expect(hitAt(hits, 300, 300)).toBeNull();
  });

  it('picks a star in the sky over a belt, but under anything inside the system', () => {
    const star: ChartHit = { key: 'gate:far', selection: { kind: 'gate', id: 'far' }, x: 100, y: 100, radius: 11, soft: false, sky: true };
    const belt: ChartHit = { key: 'body:belt', selection: { kind: 'body', id: 'belt' }, x: 100, y: 100, radius: 30, soft: true };
    const fleet: ChartHit = { key: 'fleet:f1', selection: { kind: 'fleet', id: 'f1' }, x: 110, y: 100, radius: 16, soft: false };
    expect(hitAt([belt, star], 100, 100)?.key).toBe('gate:far');
    expect(hitAt([star, belt, fleet], 100, 100)?.key).toBe('fleet:f1');
  });
});
