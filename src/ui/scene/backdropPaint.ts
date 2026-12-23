import { isCharted, type ChartKnowledge } from '@/game/galaxy/charted';
import { systemSeenFrom, type SystemNeighbour } from '@/game/selectors/systemLanes';
import type { StarSystem } from '@/types/galaxy.types';
import { BG_COLS_3D, STAR_COL, buildCam3, galaxyBackdrop, sysToWorld, type BgStar3D, type NebBlob } from '@/ui/scene/galaxy/galaxyMap.model';
import type { MapCamera } from '@/ui/scene/mapFlight';
import { coreSprite, glowSprite, orbRadius, plainStarSprite } from '@/ui/scene/starSprites';
import { toGalaxyCamera } from '@/ui/scene/zoomLink';

type Project = ReturnType<typeof buildCam3>['project'];

const BG_RGB = BG_COLS_3D.map(hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]);
const HAZE_CELL_PX = 8;
const HAZE_KNEE = 0.55;
const HAZE_KNEE_SHARE = 0.28;
let starPixels: ImageData | null = null;
let hazeCanvas: HTMLCanvasElement | null = null;

/** <summary>A small picture of the nebulae, one pixel for every few on screen. Colours are not premultiplied.</summary> */
export interface Haze {
  wide: number;
  high: number;
  pixels: Uint8ClampedArray;
}

/**
 * <summary>Blends the nebulae into a small picture with exact arithmetic. Drawing each one as a canvas gradient leaves a dot pattern that adds up into a visible grid where many overlap.</summary>
 * <param name="nebulas">The nebulae, back to front.</param>
 * <param name="project">Turns a point in the galaxy into a screen position, or null when it is behind the camera.</param>
 * <param name="width">Canvas width in CSS pixels.</param>
 * <param name="height">Canvas height in CSS pixels.</param>
 * <returns>The picture, to be stretched over the canvas.</returns>
 */
export function nebulaHaze(nebulas: readonly NebBlob[], project: Project, width: number, height: number): Haze {
  const wide = Math.max(1, Math.ceil(width / HAZE_CELL_PX));
  const high = Math.max(1, Math.ceil(height / HAZE_CELL_PX));
  const light = new Float32Array(wide * high * 4);
  for (const neb of nebulas) {
    const p = project(neb.wx, neb.wy, neb.wz);
    if (!p) continue;
    const cx = p.sx / HAZE_CELL_PX - 0.5, cy = p.sy / HAZE_CELL_PX - 0.5, reach = (neb.r * p.scale) / HAZE_CELL_PX;
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(reach) || reach <= 0) continue;
    const [r, g, b] = neb.rgb;
    const left = Math.max(0, Math.ceil(cx - reach)), right = Math.min(wide - 1, Math.floor(cx + reach));
    const top = Math.max(0, Math.ceil(cy - reach)), bottom = Math.min(high - 1, Math.floor(cy + reach));
    for (let y = top; y <= bottom; y += 1) {
      const dy = (y - cy) / reach;
      for (let x = left; x <= right; x += 1) {
        const dx = (x - cx) / reach;
        const away = Math.sqrt(dx * dx + dy * dy);
        if (away >= 1) continue;
        const a = neb.a * (away < HAZE_KNEE ? 1 - (away / HAZE_KNEE) * (1 - HAZE_KNEE_SHARE) : ((1 - away) / (1 - HAZE_KNEE)) * HAZE_KNEE_SHARE);
        const i = (y * wide + x) * 4;
        light[i] += (r - light[i]) * a;
        light[i + 1] += (g - light[i + 1]) * a;
        light[i + 2] += (b - light[i + 2]) * a;
        light[i + 3] += (1 - light[i + 3]) * a;
      }
    }
  }
  const pixels = new Uint8ClampedArray(light.length);
  for (let i = 0; i < light.length; i += 4) {
    const a = light[i + 3];
    if (a <= 0) continue;
    pixels[i] = light[i] / a;
    pixels[i + 1] = light[i + 1] / a;
    pixels[i + 2] = light[i + 2] / a;
    pixels[i + 3] = a * 255;
  }
  return { wide, high, pixels };
}

function paintHaze(ctx: CanvasRenderingContext2D, haze: Haze, ratio: number): void {
  hazeCanvas ??= document.createElement('canvas');
  if (hazeCanvas.width !== haze.wide || hazeCanvas.height !== haze.high) {
    hazeCanvas.width = haze.wide;
    hazeCanvas.height = haze.high;
  }
  const small = hazeCanvas.getContext('2d');
  if (!small) return;
  const image = small.createImageData(haze.wide, haze.high);
  image.data.set(haze.pixels);
  small.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(hazeCanvas, 0, 0, haze.wide * HAZE_CELL_PX * ratio, haze.high * HAZE_CELL_PX * ratio);
}

function paintStars(ctx: CanvasRenderingContext2D, stars: readonly BgStar3D[], project: Project, width: number, height: number, ratio: number): void {
  const pw = ctx.canvas.width, ph = ctx.canvas.height;
  if (!starPixels || starPixels.width !== pw || starPixels.height !== ph) starPixels = ctx.createImageData(pw, ph);
  const data = starPixels.data;
  new Uint32Array(data.buffer).fill(0xff080000);
  for (const s of stars) {
    const p = project(s.wx, s.wy, s.wz);
    if (!p || p.sx < -4 || p.sx > width + 4 || p.sy < -4 || p.sy > height + 4) continue;
    const size = Math.max(1, Math.round(s.r * 2 * ratio * 0.85));
    const x0 = Math.round(p.sx * ratio - size / 2), y0 = Math.round(p.sy * ratio - size / 2);
    const [r, g, b] = BG_RGB[s.ci];
    const a = s.a;
    for (let y = Math.max(0, y0); y < Math.min(ph, y0 + size); y++) {
      for (let x = Math.max(0, x0); x < Math.min(pw, x0 + size); x++) {
        const i = (y * pw + x) * 4;
        data[i] += (r - data[i]) * a;
        data[i + 1] += (g - data[i + 1]) * a;
        data[i + 2] += (b - data[i + 2]) * a;
      }
    }
  }
  ctx.putImageData(starPixels, 0, 0);
}

/**
 * <summary>Paints the night sky behind a map: the black, the faint background stars and the nebulae, each at its real place in the galaxy. Both maps use it, so the sky stays put when the camera passes between them.</summary>
 * <param name="ctx">The canvas to paint. Everything on it is replaced.</param>
 * <param name="systems">The galaxy's systems, which shape the sky.</param>
 * <param name="project">Turns a point in the galaxy into a screen position, or null when it is behind the camera.</param>
 * <param name="width">Canvas width in CSS pixels.</param>
 * <param name="height">Canvas height in CSS pixels.</param>
 * <param name="ratio">Device pixels per CSS pixel.</param>
 */
export function paintBackdrop(ctx: CanvasRenderingContext2D, systems: readonly StarSystem[], project: Project, width: number, height: number, ratio: number): void {
  const backdrop = galaxyBackdrop(systems);
  paintStars(ctx, backdrop.stars, project, width, height, ratio);
  ctx.save();
  paintHaze(ctx, nebulaHaze(backdrop.nebulas, project, width, height), ratio);
  ctx.restore();
}

const STAR_GLOW_RATIO = 3.8;
const UNCHARTED_ALPHA = 0.18;

/** <summary>A star in a system's sky that the player can point at.</summary> */
export interface SkyStar {
  system: SystemNeighbour;
  x: number;
  y: number;
  radius: number;
}

/** <summary>The sky behind a system chart: the picture, and the stars in it that can be pointed at, nearest first.</summary> */
export interface SkyView {
  picture: HTMLCanvasElement;
  stars: SkyStar[];
}

/** <summary>What a system's sky is painted from.</summary> */
export interface SkyScene {
  systems: readonly StarSystem[];
  system: StarSystem;
  known: ChartKnowledge;
  /** <summary>The chart's camera.</summary> */
  camera: MapCamera;
  width: number;
  height: number;
  /** <summary>Device pixels per CSS pixel.</summary> */
  ratio: number;
  /** <summary>How large stars are drawn against the galaxy map, where 1 is the same. Charted ones dim along with it.</summary> */
  starScale: number;
}

/** <summary>The galaxy as seen from inside one system: its sky, and every other system's star at its real place, charted ones bright and the rest faint as on the galaxy map. It is painted again only when something in it changes.</summary> */
export class SystemSky {
  private readonly view: SkyView = { picture: document.createElement('canvas'), stars: [] };
  private readonly seen = new Map<string, SystemNeighbour>();
  private seenFrom = '';
  private painted = '';

  /** <summary>The sky for a chart camera.</summary> */
  at({ systems, system, known, camera, width, height, ratio, starScale }: SkyScene): SkyView {
    const from = [system.id, known.currentSystemId, Object.keys(known.visitedSystems).length].join('|');
    const key = [from, width, height, ratio, starScale, camera.theta, camera.phi, camera.dist, camera.tx, camera.ty, camera.tz].join('|');
    const { picture } = this.view;
    if (key === this.painted) return this.view;
    if (from !== this.seenFrom) {
      this.seen.clear();
      this.seenFrom = from;
      for (const other of systems) {
        if (other.id === system.id) continue;
        const entry = systemSeenFrom(known, system, other);
        if (entry.charted || entry.oneJump) this.seen.set(other.id, entry);
      }
    }
    const wide = Math.round(width * ratio);
    const high = Math.round(height * ratio);
    if (picture.width !== wide || picture.height !== high) {
      picture.width = wide;
      picture.height = high;
    }
    const ctx = picture.getContext('2d');
    if (!ctx) return this.view;
    const at = toGalaxyCamera(camera, sysToWorld(system), width, height);
    const { project } = buildCam3(at.theta, at.phi, at.dist, at.tx, at.ty, at.tz, width, height);
    paintBackdrop(ctx, systems, project, width, height, ratio);
    ctx.save();
    ctx.scale(ratio, ratio);
    const bright: Array<{ x: number; y: number; radius: number; color: string }> = [];
    this.view.stars = [];
    ctx.globalAlpha = UNCHARTED_ALPHA;
    for (const other of systems) {
      if (other.id === system.id) continue;
      const point = project(...sysToWorld(other));
      if (!point) continue;
      const radius = Math.max(1, orbRadius(other, point.scale) * starScale);
      const entry = this.seen.get(other.id);
      if (entry) this.view.stars.push({ system: entry, x: point.sx, y: point.sy, radius });
      if (point.sx < -40 || point.sx > width + 40 || point.sy < -40 || point.sy > height + 40) continue;
      const color = STAR_COL[other.starType] ?? '#fff4e8';
      if (isCharted(known, other.id)) {
        bright.push({ x: point.sx, y: point.sy, radius, color });
        continue;
      }
      const glow = radius * STAR_GLOW_RATIO;
      ctx.drawImage(plainStarSprite(color), point.sx - glow, point.sy - glow, glow * 2, glow * 2);
    }
    ctx.globalAlpha = 0.4 + 0.6 * starScale;
    for (const { x, y, radius, color } of bright) {
      const glow = radius * STAR_GLOW_RATIO;
      ctx.drawImage(glowSprite(color), x - glow, y - glow, glow * 2, glow * 2);
      ctx.drawImage(coreSprite(color), x - radius, y - radius, radius * 2, radius * 2);
    }
    ctx.restore();
    this.view.stars.sort((a, b) => a.system.distanceLy - b.system.distanceLy);
    this.painted = key;
    return this.view;
  }
}
