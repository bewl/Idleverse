import { chartFocal } from '@/ui/scene/system/chartCamera';
import { mapFocal } from '@/ui/scene/galaxy/galaxyMap.model';
import type { MapCamera } from '@/ui/scene/mapFlight';

/** <summary>The galaxy and a system are one zoom: while the camera passes between them both are drawn from matching cameras, and only one of them takes the player's input.</summary> */
export interface ZoomLink {
  /** <summary>Which map the player is steering.</summary> */
  owner: 'map' | 'system';
  /** <summary>True while a system hides the galaxy completely, so the galaxy need not be drawn.</summary> */
  covered: boolean;
  /** <summary>The system chart, while one is on the page.</summary> */
  chart: {
    /** <summary>Draws the chart from a camera the galaxy map holds.</summary> */
    follow(camera: MapCamera): void;
    /** <summary>Starts steering from the last camera followed, heading for a goal's distance with the star in the middle, or for the opening view when there is none.</summary> */
    takeOver(goal: MapCamera | null): void;
    wheel(event: WheelEvent): void;
  } | null;
  /** <summary>The galaxy map, while it is on the page.</summary> */
  map: {
    /** <summary>Draws the galaxy from a camera the chart of a system holds.</summary> */
    follow(systemId: string, camera: MapCamera): void;
    /** <summary>Starts steering from the last camera followed, heading for a chart distance, or flying well clear of the system when there is none.</summary> */
    takeOver(goalDist: number | null): void;
    wheel(event: WheelEvent): void;
  } | null;
  /** <summary>The last camera the galaxy map sent, for a chart that has only just been put on the page.</summary> */
  last: MapCamera | null;
}

export const zoomLink: ZoomLink = { owner: 'map', covered: false, chart: null, map: null, last: null };

/** <summary>How much chart distance one light-year of galaxy camera distance is.</summary> */
export const CHART_PER_LY = 1000;

/** <summary>The chart distances where steering passes to the system on the way in, and back to the galaxy on the way out. They differ so a small wobble never swaps back and forth.</summary> */
export const CROSS_IN = 2400;
export const CROSS_OUT = 2900;

const SYSTEM_SEEN = 7600;

/** <summary>The galaxy camera distance, in light-years, where a system starts to show around its star.</summary> */
export const SYSTEM_SEEN_LY = SYSTEM_SEEN / CHART_PER_LY;

const SYSTEM_CLEAR = 4600;
const GALAXY_FADES = 4200;
const GALAXY_GONE = 2100;

function smooth(value: number): number {
  const at = Math.max(0, Math.min(1, value));
  return at * at * (3 - 2 * at);
}

/** <summary>How clearly a system shows at a chart distance, from 0 to 1.</summary> */
export function systemShown(dist: number): number {
  return smooth((SYSTEM_SEEN - dist) / (SYSTEM_SEEN - SYSTEM_CLEAR));
}

/** <summary>How much of the galaxy a system hides at a chart distance, from 0 to 1.</summary> */
export function galaxyCovered(dist: number): number {
  return smooth((GALAXY_FADES - dist) / (GALAXY_FADES - GALAXY_GONE));
}

type Place = readonly [number, number, number];

function unitsPerLy(width: number, height: number): number {
  return (CHART_PER_LY * mapFocal(width, height)) / chartFocal(width, height);
}

/** <summary>The chart camera that puts a star exactly where a galaxy camera shows it.</summary> */
export function toChartCamera(camera: MapCamera, star: Place, width: number, height: number): MapCamera {
  const units = unitsPerLy(width, height);
  return { theta: camera.theta, phi: camera.phi, dist: camera.dist * CHART_PER_LY, tx: (camera.tx - star[0]) * units, ty: (camera.ty - star[1]) * units, tz: (camera.tz - star[2]) * units };
}

/** <summary>The galaxy camera that puts a star exactly where a chart camera shows it.</summary> */
export function toGalaxyCamera(camera: MapCamera, star: Place, width: number, height: number): MapCamera {
  const units = unitsPerLy(width, height);
  return { theta: camera.theta, phi: camera.phi, dist: camera.dist / CHART_PER_LY, tx: star[0] + camera.tx / units, ty: star[1] + camera.ty / units, tz: star[2] + camera.tz / units };
}
