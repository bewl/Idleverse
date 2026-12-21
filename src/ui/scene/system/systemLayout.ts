import type { CelestialBody, StarSystem } from '@/types/galaxy.types';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';

/** <summary>How far the orbital plane is squashed to look tilted: vertical radius over horizontal radius.</summary> */
export const TILT = 0.38;

/** <summary>A point on the scene in pixels, with whether it sits in front of the star.</summary> */
export interface ScenePoint {
  x: number;
  y: number;
  front: boolean;
}

/** <summary>A planet or moon placed on the scene.</summary> */
export interface PlacedBody extends ScenePoint {
  body: CelestialBody;
  radius: number;
  orbitRx: number;
}

/** <summary>An asteroid belt placed on the scene, with its rocks split into shade layers behind and in front of the star.</summary> */
export interface PlacedBelt {
  body: CelestialBody;
  rx: number;
  ry: number;
  width: number;
  palette: readonly string[];
  back: string[];
  front: string[];
  labelPoint: ScenePoint;
}

/** <summary>Everything needed to draw one system at one size. Nothing in it moves over time.</summary> */
export interface SystemLayout {
  width: number;
  height: number;
  cx: number;
  cy: number;
  starRadius: number;
  orbits: Array<{ rx: number; ry: number }>;
  bodies: PlacedBody[];
  belts: PlacedBelt[];
  stars: { dim: string; mid: string; bright: string };
  stationPoint: ScenePoint;
  outpostPoint: ScenePoint;
  outerRx: number;
  innerRx: number;
}

const GREY = ['#2d313a', '#474c57', '#5b616d', '#8b919c', '#c4c8cf'] as const;
const WARM = ['#4a3a22', '#7a6036', '#8a6a3a', '#c49a58', '#f1cf8e'] as const;
const COLD = ['#1f2d3a', '#33495c', '#3f5b70', '#6f8fa8', '#b9d3e6'] as const;

function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seeded(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** <summary>A stable number between 0 and 1 for any text, so the same system always looks the same.</summary> */
export function stableUnit(text: string): number {
  return seeded(hashString(text))();
}

const fixed = (value: number) => value.toFixed(1);

function dot(x: number, y: number, r: number): string {
  return `M${fixed(x - r)} ${fixed(y)}a${fixed(r)} ${fixed(r)} 0 1 0 ${fixed(2 * r)} 0a${fixed(r)} ${fixed(r)} 0 1 0 ${fixed(-2 * r)} 0`;
}

function rock(rng: () => number, x: number, y: number, size: number): string {
  let path = '';
  for (let corner = 0; corner < 5; corner += 1) {
    const angle = (corner / 5) * Math.PI * 2 + rng() * 0.6;
    const reach = size * (0.65 + rng() * 0.5);
    path += `${corner ? 'L' : 'M'}${fixed(x + Math.cos(angle) * reach)} ${fixed(y + Math.sin(angle) * reach * 0.8)}`;
  }
  return `${path}Z`;
}

function paletteFor(body: CelestialBody): readonly string[] {
  const tiers = body.beltIds.map(beltId => ORE_BELTS[beltId]?.securityTier ?? 'highsec');
  if (tiers.includes('nullsec')) return COLD;
  if (tiers.includes('lowsec')) return WARM;
  return GREY;
}

/** <summary>A point on an orbit at an angle; the lower half of the ellipse is nearer the viewer.</summary> */
export function onOrbit(cx: number, cy: number, rx: number, angle: number): ScenePoint {
  return { x: cx + rx * Math.cos(angle), y: cy + rx * TILT * Math.sin(angle), front: Math.sin(angle) > -0.15 };
}

/** <summary>Lays a system out for a scene of the given size. The result depends only on the system and the size.</summary> */
export function layoutSystem(system: StarSystem, width: number, height: number): SystemLayout {
  const cx = width / 2;
  const cy = height * 0.52;
  const outerRx = Math.max(120, Math.min(width * 0.47, (height * 0.42) / TILT));
  const innerRx = outerRx * 0.27;
  const scale = Math.max(0.7, Math.min(1.15, outerRx / 560));
  const radii = system.bodies.map(body => body.orbitRadius);
  const minOrbit = Math.min(...radii, 100);
  const maxOrbit = Math.max(...radii, minOrbit + 1);
  const rxFor = (orbitRadius: number) => innerRx + ((orbitRadius - minOrbit) / (maxOrbit - minOrbit)) * (outerRx - innerRx);

  const placed = new Map<string, PlacedBody>();
  const bodies: PlacedBody[] = [];
  const belts: PlacedBelt[] = [];
  const orbits: Array<{ rx: number; ry: number }> = [];

  for (const body of system.bodies) {
    if (body.type === 'asteroid-belt') continue;
    if (body.type === 'moon') continue;
    const rx = rxFor(body.orbitRadius);
    const angle = stableUnit(`${system.id}:${body.id}`) * Math.PI * 2;
    const point = onOrbit(cx, cy, rx, angle);
    const entry: PlacedBody = { ...point, body, radius: Math.max(3.5, body.size * 0.9 * scale), orbitRx: rx };
    placed.set(body.id, entry);
    bodies.push(entry);
    orbits.push({ rx, ry: rx * TILT });
  }

  for (const body of system.bodies) {
    if (body.type !== 'moon') continue;
    const parent = placed.get(body.id.replace(/-moon$/, ''));
    if (!parent) continue;
    const offset = parent.radius + 6 + body.size * 0.4;
    const moon: PlacedBody = {
      x: parent.x + offset * 0.92,
      y: parent.y - offset * 0.4,
      front: parent.front,
      body,
      radius: Math.max(1.8, body.size * 0.42 * scale),
      orbitRx: parent.orbitRx,
    };
    bodies.push(moon);
  }

  for (const body of system.bodies) {
    if (body.type !== 'asteroid-belt') continue;
    const rx = rxFor(body.orbitRadius);
    const width = (8 + body.size * 2.2) * scale;
    const rng = seeded(hashString(`${system.id}:${body.id}:rocks`));
    const back = ['', ''];
    const front = ['', '', ''];
    const count = Math.round(rx * 1.5);
    const base = (2 + body.size * 0.15) * scale;
    for (let index = 0; index < count; index += 1) {
      const theta = rng() * Math.PI * 2;
      const r = rx + (rng() + rng() - 1) * width;
      const x = cx + r * Math.cos(theta);
      const y = cy + r * TILT * Math.sin(theta) + (rng() - 0.5) * 4 * scale;
      const depth = (Math.sin(theta) + 1) / 2;
      const size = base * (0.5 + 0.55 * depth) * (0.5 + 1.1 * rng() * rng());
      const shade = depth * 0.6 + rng() * 0.4;
      if (Math.sin(theta) > -0.15) front[shade > 0.78 ? 2 : shade > 0.5 ? 1 : 0] += rock(rng, x, y, size);
      else back[shade > 0.45 ? 1 : 0] += rock(rng, x, y, size);
    }
    const labelAngle = Math.PI * (0.62 + stableUnit(`${system.id}:${body.id}:label`) * 0.3);
    belts.push({ body, rx, ry: rx * TILT, width, palette: paletteFor(body), back, front, labelPoint: onOrbit(cx, cy, rx, labelAngle) });
    orbits.push({ rx, ry: rx * TILT });
  }

  const starRng = seeded(hashString(`${system.id}:sky`));
  const stars = { dim: '', mid: '', bright: '' };
  const starCount = Math.round((width * height) / 4200);
  for (let index = 0; index < starCount; index += 1) {
    const x = starRng() * width;
    const y = starRng() * height;
    const kind = starRng();
    if (Math.hypot(x - cx, (y - cy) / TILT) < innerRx * 0.9) continue;
    if (kind < 0.62) stars.dim += dot(x, y, 0.5);
    else if (kind < 0.92) stars.mid += dot(x, y, 0.75);
    else stars.bright += dot(x, y, 1.1);
  }

  const structureRx = innerRx * 0.66;
  return {
    width,
    height,
    cx,
    cy,
    starRadius: Math.max(12, Math.min(28, outerRx * 0.045)),
    orbits,
    bodies,
    belts,
    stars,
    stationPoint: onOrbit(cx, cy, structureRx, Math.PI * 0.88),
    outpostPoint: onOrbit(cx, cy, structureRx, Math.PI * 0.12),
    outerRx,
    innerRx,
  };
}

/** <summary>Where an anomaly sits: out past the planets, at a stable angle, kept inside the scene.</summary> */
export function anomalyPoint(layout: SystemLayout, anomalyId: string): ScenePoint {
  const angle = stableUnit(`${anomalyId}:angle`) * Math.PI * 2;
  const reach = layout.outerRx * (0.82 + stableUnit(`${anomalyId}:reach`) * 0.22);
  const point = onOrbit(layout.cx, layout.cy, reach, angle);
  return {
    x: Math.min(layout.width - 40, Math.max(40, point.x)),
    y: Math.min(layout.height - 40, Math.max(90, point.y)),
    front: point.front,
  };
}

/** <summary>Where a fleet sits: on the belt it mines, otherwise parked by the station.</summary> */
export function fleetPoint(layout: SystemLayout, beltBodyId: string | null, slot: number): ScenePoint {
  const belt = beltBodyId ? layout.belts.find(entry => entry.body.id === beltBodyId) : null;
  if (belt) return onOrbit(layout.cx, layout.cy, belt.rx, Math.PI * (0.18 + slot * 0.14));
  const base = layout.stationPoint;
  return { x: base.x - 22 - slot * 18, y: base.y + 14 + slot * 10, front: true };
}
