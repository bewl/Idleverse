import type { ChartPoint } from '@/ui/scene/system/chartModel';
import type { MapCamera } from '@/ui/scene/mapFlight';

/** <summary>The chart's camera: how it is turned, how far away it is, and the point it looks at.</summary> */
export type ChartCamera = MapCamera;

/** <summary>A place on the chart as seen on screen.</summary> */
export interface ScreenPoint {
  x: number;
  y: number;
  scale: number;
  /** <summary>How close it is to the viewer, from 0.4 at the back to 1 at the front.</summary> */
  near: number;
}

/** <summary>The camera a system opens with.</summary> */
export const CHART_HOME: ChartCamera = { theta: 0.5, phi: 0.92, dist: 1200, tx: 0, ty: 0, tz: 0 };

/** <summary>The closest the player can zoom, and how far a zoom may head out before the galaxy takes over.</summary> */
export const CHART_NEAR = 380;
export const CHART_FAR = 5200;

/** <summary>The lowest and highest the player can tilt, in radians from straight above.</summary> */
export const CHART_STEEP = 0.08;
export const CHART_FLAT = 1.45;

const NEAR_PLANE = 30;

/** <summary>The view from a camera onto a canvas. It turns the same way as the galaxy map's camera, so directions match between the two.</summary> */
export interface ChartView {
  width: number;
  height: number;
  camera: ChartCamera;
  project: (point: ChartPoint) => ScreenPoint | null;
  /** <summary>The point in the orbit plane under a place on screen, or null when it looks past the plane.</summary> */
  ground: (x: number, y: number) => { x: number; z: number } | null;
  /** <summary>The camera moved so the chart follows a drag across the screen, in pixels.</summary> */
  pan: (dx: number, dy: number) => ChartCamera;
}

/** <summary>How far the chart's lens reaches for a canvas size.</summary> */
export function chartFocal(width: number, height: number): number {
  return Math.min(width * 1.02, height * 1.4);
}

/** <summary>Sets up the view for a camera and canvas size.</summary> */
export function chartView(camera: ChartCamera, width: number, height: number): ChartView {
  const focal = chartFocal(width, height);
  const centreX = width / 2;
  const centreY = height / 2;
  const sinP = Math.sin(camera.phi);
  const cosP = Math.cos(camera.phi);
  const sinT = Math.sin(camera.theta);
  const cosT = Math.cos(camera.theta);
  const turn = (x: number, y: number, z: number) => ({
    right: -x * cosT + z * sinT,
    up: -x * cosP * sinT + y * sinP - z * cosP * cosT,
    ahead: -x * sinP * sinT - y * cosP - z * sinP * cosT,
  });
  return {
    width,
    height,
    camera,
    project: ([x, y, z]) => {
      const { right, up, ahead } = turn(x - camera.tx, y - camera.ty, z - camera.tz);
      const depth = camera.dist + ahead;
      if (depth < NEAR_PLANE) return null;
      const scale = focal / depth;
      return { x: centreX + right * scale, y: centreY - up * scale, scale, near: Math.max(0.4, Math.min(1, 1.05 - ahead / 1100)) };
    },
    ground: (px, py) => {
      const right = (px - centreX) / focal;
      const up = -(py - centreY) / focal;
      const rayX = -right * cosT - up * cosP * sinT - sinP * sinT;
      const rayY = up * sinP - cosP;
      const rayZ = right * sinT - up * cosP * cosT - sinP * cosT;
      if (rayY > -0.05) return null;
      const height = camera.ty + camera.dist * cosP;
      if (height <= 0) return null;
      const reach = height / -rayY;
      return { x: camera.tx + camera.dist * sinP * sinT + rayX * reach, z: camera.tz + camera.dist * sinP * cosT + rayZ * reach };
    },
    pan: (dx, dy) => {
      const perPixel = camera.dist / focal;
      const right = -dx * perPixel;
      const up = dy * perPixel;
      return {
        ...camera,
        tx: camera.tx - right * cosT - up * cosP * sinT,
        ty: camera.ty + up * sinP,
        tz: camera.tz + right * sinT - up * cosP * cosT,
      };
    },
  };
}

/** <summary>Keeps a camera within what the player may reach, never looking past the edge of the system.</summary> */
export function clampCamera(camera: ChartCamera, reach: number): ChartCamera {
  const off = Math.hypot(camera.tx, camera.ty, camera.tz);
  const pull = off > reach ? reach / off : 1;
  return {
    theta: camera.theta,
    phi: Math.max(CHART_STEEP, Math.min(CHART_FLAT, camera.phi)),
    dist: Math.max(CHART_NEAR, Math.min(CHART_FAR, camera.dist)),
    tx: camera.tx * pull,
    ty: camera.ty * pull,
    tz: camera.tz * pull,
  };
}

/** <summary>Zooms by a factor while the given point in the orbit plane stays where it is on screen.</summary> */
export function zoomAt(camera: ChartCamera, factor: number, point: { x: number; z: number } | null, reach: number): ChartCamera {
  const dist = Math.max(CHART_NEAR, Math.min(CHART_FAR, camera.dist * factor));
  const kept = dist / camera.dist;
  const towards = point ? { x: point.x, y: 0, z: point.z } : { x: camera.tx, y: camera.ty, z: camera.tz };
  return clampCamera({ ...camera, dist, tx: towards.x + (camera.tx - towards.x) * kept, ty: towards.y + (camera.ty - towards.y) * kept, tz: towards.z + (camera.tz - towards.z) * kept }, reach);
}

/** <summary>A camera part of the way between two others. Distance changes evenly by ratio, so a long dive feels steady.</summary> */
export function mixCameras(from: ChartCamera, to: ChartCamera, share: number): ChartCamera {
  const mix = (a: number, b: number) => a + (b - a) * share;
  return {
    theta: mix(from.theta, to.theta),
    phi: mix(from.phi, to.phi),
    dist: Math.exp(mix(Math.log(from.dist), Math.log(to.dist))),
    tx: mix(from.tx, to.tx),
    ty: mix(from.ty, to.ty),
    tz: mix(from.tz, to.tz),
  };
}
