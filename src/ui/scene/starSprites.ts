import type { StarSystem } from '@/types/galaxy.types';
import { starOrbScale } from '@/game/galaxy/starProfile';

const ORB_MIN_PX = 1;
const ORB_MAX_PX = 10;
const PLAIN_SPRITE_LIMIT = 256;
const CORE_SPRITE_PX = 32;

/** <summary>The width of a glow sprite, in pixels.</summary> */
export const GLOW_SPRITE_PX = 64;

/** <summary>How many sprites of one kind are kept before starting over.</summary> */
export const GLOW_SPRITE_LIMIT = 96;

const glowSprites = new Map<string, HTMLCanvasElement>();
const coreSprites = new Map<string, HTMLCanvasElement>();
const plainSprites = new Map<string, HTMLCanvasElement>();

/** <summary>How large a system's star is drawn, in pixels, where one light-year covers the given number of pixels.</summary> */
export function orbRadius(system: StarSystem, scale: number): number {
  return Math.max(ORB_MIN_PX, Math.min(ORB_MAX_PX, (scale * 0.07 + 1.4) * starOrbScale(system)));
}

/**
 * <summary>A soft round glow in one colour, drawn once and reused, so each star's halo is a quick image copy instead of a new gradient every frame.</summary>
 * <param name="color">The glow colour as a six-digit hex string.</param>
 * <returns>A square canvas holding the glow, fading to clear at its edge.</returns>
 */
export function glowSprite(color: string): HTMLCanvasElement {
  const cached = glowSprites.get(color);
  if (cached) return cached;
  if (glowSprites.size >= GLOW_SPRITE_LIMIT) glowSprites.clear();
  const sprite = document.createElement('canvas');
  sprite.width = GLOW_SPRITE_PX;
  sprite.height = GLOW_SPRITE_PX;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const half = GLOW_SPRITE_PX / 2;
    const grd = sctx.createRadialGradient(half, half, 0, half, half, half);
    grd.addColorStop(0, color + 'cc');
    grd.addColorStop(0.35, color + '55');
    grd.addColorStop(1, color + '00');
    sctx.fillStyle = grd;
    sctx.fillRect(0, 0, GLOW_SPRITE_PX, GLOW_SPRITE_PX);
  }
  glowSprites.set(color, sprite);
  return sprite;
}

/**
 * <summary>A star's solid core with its small white highlight, drawn once per colour and reused.</summary>
 * <param name="color">The star colour as a six-digit hex string.</param>
 * <returns>A square canvas whose width is twice the core's radius.</returns>
 */
export function coreSprite(color: string): HTMLCanvasElement {
  const cached = coreSprites.get(color);
  if (cached) return cached;
  if (coreSprites.size >= GLOW_SPRITE_LIMIT) coreSprites.clear();
  const size = CORE_SPRITE_PX;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const half = size / 2;
    sctx.fillStyle = color;
    sctx.beginPath(); sctx.arc(half, half, half, 0, Math.PI * 2); sctx.fill();
    sctx.globalAlpha = 0.65;
    sctx.fillStyle = '#ffffff';
    sctx.beginPath(); sctx.arc(half, half, half * 0.38, 0, Math.PI * 2); sctx.fill();
  }
  coreSprites.set(color, sprite);
  return sprite;
}

/**
 * <summary>A distant star drawn once and reused: its glow, its solid core and a small white highlight in one image, so a plain system costs a single image copy.</summary>
 * <param name="color">The star colour as a six-digit hex string.</param>
 * <param name="glowRatio">How many times wider the glow is than the core.</param>
 * <returns>A square canvas sized so the glow fills it and the core is the glow's radius divided by the ratio.</returns>
 */
export function plainStarSprite(color: string, glowRatio = 3.8): HTMLCanvasElement {
  const key = `${color}|${glowRatio}`;
  const cached = plainSprites.get(key);
  if (cached) return cached;
  if (plainSprites.size >= PLAIN_SPRITE_LIMIT) plainSprites.clear();
  const sprite = document.createElement('canvas');
  sprite.width = GLOW_SPRITE_PX;
  sprite.height = GLOW_SPRITE_PX;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const half = GLOW_SPRITE_PX / 2;
    sctx.drawImage(glowSprite(color), 0, 0);
    const core = half / glowRatio;
    sctx.fillStyle = color;
    sctx.beginPath(); sctx.arc(half, half, core, 0, Math.PI * 2); sctx.fill();
    sctx.globalAlpha = 0.65;
    sctx.fillStyle = '#ffffff';
    sctx.beginPath(); sctx.arc(half, half, core * 0.38, 0, Math.PI * 2); sctx.fill();
  }
  plainSprites.set(key, sprite);
  return sprite;
}
