
import { SPACE_NAME } from '@/game/words';
import { GALAXY_WIDTH_LY, systemDistance, sectorId, systemSector } from '@/game/galaxy/galaxy.gen';
import { unitsToLy } from '@/game/galaxy/route.logic';
import type { StarSystem } from '@/types/galaxy.types';
import type { StarType, SystemSecurity } from '@/types/galaxy.types';
import type { FleetActivity } from '@/types/game.types';
import { mulberry32 } from '@/game/utils/prng';
import type { MarketEventKind } from '@/game/systems/market/marketEvents';


// ─── Constants ────────────────────────────────────────────────────────────────

export const DEFAULT_JUMP_RANGE_LY = 15;
/** <summary>The longest jump range the map's range sliders allow, in light-years. Longer ranges draw too many jump lines to stay smooth.</summary> */
export const MAX_JUMP_RANGE_LY = 45;
export const ISO_SCALE   = 200;               // isometric pixels per galaxy unit
export const ELEV_SCALE  = 80;               // screen px per Z unit
export const SECTOR_SVG_W = 800;
export const SECTOR_SVG_H = 560;
export const ISO_CX = SECTOR_SVG_W / 2;
export const ISO_CY = 280;
export const MAP_TRANSIT_REDRAW_MS = 180;
export const MAP_WARP_REDRAW_MS = 180;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MapFilters {
  highsec: boolean;
  lowsec:  boolean;
  nullsec: boolean;
  onlyVisited: boolean;
  onlyWithBelts: boolean;
  hasNullOres: boolean;
  showLabels: boolean;
  /** <summary>Show region names and the places where restricted borders can be crossed.</summary> */
  showRegions: boolean;
  /** <summary>Show each region's territory as a faint fill with an edge, brightened under the pointer.</summary> */
  showTerritories: boolean;
  showJumpLines: boolean;
  showMarketEvents: boolean;
  /** <summary>Whether NPC convoys are drawn flying between markets and into market events.</summary> */
  showConvoys: boolean;
  showOperations: boolean;
  onlyOperations: boolean;
}

export interface ActiveRoute {
  fromId: string;
  toId:   string;
  path:   string[];
  hops:   number;
  totalLy: number;
  /** Security tier of the destination system for each hop leg. */
  legSecurity: SystemSecurity[];
  /** Ordered list of sector coords the route passes through. */
  sectorPath: Array<{ gx: number; gy: number }>;
}

/** <summary>A dashed line on the map from the place that can answer a market event to the event's centre, or from the event to the nearest buyer for a glut.</summary> */
export interface MarketEventLinkLine {
  fromId: string;
  toId: string;
  kind: MarketEventKind;
}

export interface HoverPreview {
  systemId: string;
  x: number;
  y: number;
}

export interface RouteDispatchFeedback {
  tone: 'success' | 'error';
  text: string;
}

export type DestinationSortMode = 'distance-asc' | 'name' | 'security' | 'belts' | 'threat';
export type DestinationSecurityFilter = 'all' | SystemSecurity;
export type DestinationThreatFilter = 'all' | 'quiet' | 'hostile';

export type OverlayMode = 'default' | 'resource' | 'fleet' | 'faction' | 'trade';

export type SectorArchetype = 'core' | 'border' | 'frontier' | 'null-zone' | 'mining-hub' | 'expanse';

export const ARCHETYPE_META: Record<SectorArchetype, { label: string; icon: string; color: string }> = {
  core:          { label: 'Core',      icon: '◈', color: '#38bdf8' },
  border:        { label: 'Border',    icon: '◇', color: '#94a3b8' },
  frontier:      { label: 'Frontier',  icon: '·', color: '#4a5568' },
  'null-zone':   { label: 'Dark space', icon: '▲', color: '#f87171' },
  'mining-hub':  { label: 'Mining',    icon: '⬡', color: '#fb923c' },
  expanse:       { label: 'Expanse',   icon: '·', color: '#1e293b' },
};

export function computeArchetype(
  stats: { count: number; nullCount: number; lowCount: number; beltCount: number } | undefined,
): SectorArchetype {
  if (!stats || stats.count === 0) return 'expanse';
  const { count, nullCount, lowCount, beltCount } = stats;
  const highCount   = count - nullCount - lowCount;
  const nullFrac    = nullCount / count;
  const highFrac    = highCount / count;
  const beltDensity = beltCount / count;
  if (nullFrac > 0.6)                    return 'null-zone';
  if (beltDensity > 1.2 && nullFrac > 0) return 'mining-hub';
  if (highFrac > 0.7 && count >= 3)      return 'core';
  if (count <= 1)                        return 'frontier';
  return 'border';
}

export const ACTIVITY_ICON: Partial<Record<FleetActivity, string>> = {
  mining: '⛏', hauling: '▶',
};
// suppress unused-variable lint for ACTIVITY_ICON (used in future tooltip)
void ACTIVITY_ICON;

export interface DrawerSheetProps {
  title: string;
  eyebrow?: string;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function secColor(s: SystemSecurity | string) {
  if (s === 'highsec') return '#4ade80';
  if (s === 'lowsec')  return '#fb923c';
  return '#f87171';
}

export function secLabel(s: SystemSecurity | string) {
  return SPACE_NAME[s as SystemSecurity] ?? SPACE_NAME.nullsec;
}

export function starTypeGlyph(t: StarType) {
  const m: Partial<Record<StarType, string>> = {
    'black-hole': '◈', neutron: '◉', 'white-dwarf': '○',
    O: '★', B: '★', A: '☆', F: '☆', G: '·', K: '·', M: '·',
  };
  return m[t] ?? '·';
}

export function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function boundsOverlap(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

/**
 * Isometric projection: maps (nx, ny, nz) within a sector to SVG screen coords.
 * nx, ny ∈ [0,1] (normalised within sector), nz = raw galaxy Z [0,1].
 */
export function isoProject(nx: number, ny: number, nz: number) {
  const angle = Math.PI / 6; // 30°
  const sx = ISO_CX + (nx - ny) * Math.cos(angle) * ISO_SCALE;
  const sy = ISO_CY + (nx + ny) * Math.sin(angle) * ISO_SCALE - (nz - 0.5) * ELEV_SCALE;
  const fy = ISO_CY + (nx + ny) * Math.sin(angle) * ISO_SCALE; // floor Y (nz = 0.5)
  return { sx, sy, fy };
}

/** <summary>Builds the test for which systems the map shows under the current filters. Uncharted systems are never matched by name or by what they contain, since the player does not know those yet.</summary> */
export function makeSystemFilter(
  filters: MapFilters,
  searchQuery: string,
  visitedSystems: Record<string, boolean>,
  operationSystems?: { has: (systemId: string) => boolean } | null,
) {
  const q = searchQuery.trim().toLowerCase();
  return (sys: StarSystem): boolean => {
    const charted = !!visitedSystems[sys.id];
    if (charted && !filters.highsec && sys.security === 'highsec') return false;
    if (charted && !filters.lowsec  && sys.security === 'lowsec')  return false;
    if (charted && !filters.nullsec && sys.security === 'nullsec') return false;
    if (filters.onlyVisited && !charted) return false;
    if (filters.onlyOperations && operationSystems && !operationSystems.has(sys.id)) return false;
    if (filters.onlyWithBelts && !(charted && sys.bodies.some(b => b.type === 'asteroid-belt'))) return false;
    if (filters.hasNullOres && !(charted && sys.bodies.some(b =>
      b.beltIds.some(id => id === 'belt-arkonite' || id === 'belt-crokitite'),
    ))) return false;
    if (q && !(charted && sys.name.toLowerCase().includes(q))) return false;
    return true;
  };
}

export function buildSystemLookup(allSystems: StarSystem[]): Map<string, StarSystem> {
  return new Map(allSystems.map(system => [system.id, system]));
}

export function buildActiveRouteFromPath(systemById: Map<string, StarSystem>, path: string[]): ActiveRoute | null {
  if (path.length < 2) return null;

  const seen = new Set<string>();
  const sectorPath: Array<{ gx: number; gy: number }> = [];
  const legSecurity: SystemSecurity[] = [];
  let totalLy = 0;

  for (let index = 0; index < path.length; index += 1) {
    const system = systemById.get(path[index]);
    if (!system) return null;

    const sector = systemSector(system);
    const sectorKey = sectorId(sector.gx, sector.gy);
    if (!seen.has(sectorKey)) {
      seen.add(sectorKey);
      sectorPath.push(sector);
    }

    if (index === 0) continue;
    const previousSystem = systemById.get(path[index - 1]);
    if (!previousSystem) return null;
    legSecurity.push(system.security);
    totalLy += unitsToLy(systemDistance(previousSystem, system));
  }

  return {
    fromId: path[0],
    toId: path[path.length - 1],
    path,
    hops: path.length - 1,
    totalLy,
    legSecurity,
    sectorPath,
  };
}

// ─── Scale Bar ────────────────────────────────────────────────────────────────

export const G3_XZ = GALAXY_WIDTH_LY;
/** <summary>Light-years spanned by the full height range of the galaxy disc.</summary> */
export const G3_Y  = 100;


/** <summary>Camera distance at which the whole galaxy just fits on screen from any tilt, looking straight down included, with a little margin for the side panels.</summary> */
export const GALAXY_FIT_DIST = Math.round(G3_XZ * 1.42);

/** Per-type glow colour */
export const STAR_COL: Record<string, string> = {
  O: '#9bb0ff', B: '#aabfff', A: '#cad7ff', F: '#f8f7ff',
  G: '#fff4e8', K: '#ffd2a1', M: '#ffb071',
  neutron: '#44ffff', 'black-hole': '#cc44ff', 'white-dwarf': '#dde8ff',
};

export interface BgStar3D { wx: number; wy: number; wz: number; r: number; a: number; ci: number; }

const BACKDROP_STAR_COUNT = 7000;
const BACKDROP_SPREAD_LY = 13;
const BACKDROP_HEIGHT_LY = 10;
const BACKDROP_SEED = 0x51a2b9;
const NEBULA_RGB: Array<[number, number, number]> = [[55, 12, 140], [10, 28, 120], [115, 8, 48], [8, 40, 95], [50, 50, 140], [90, 10, 70], [12, 60, 100]];
const NEBULA_CLOUD_RGB: Array<[number, number, number]> = [[62, 44, 118], [38, 60, 112], [98, 48, 82], [36, 78, 98], [74, 56, 118], [100, 58, 72], [46, 72, 116]];
const NEBULA_CLOUD_MIN_ALPHA = 0.03;
const NEBULA_CLOUD_ALPHA_SPREAD = 0.025;
const NEBULA_CLOUD_SEED = 0x7e3b1d;
const NEBULA_CLOUD_COUNT = 34;
const NEBULA_CLOUD_DRIFT_LY = 38;
const NEBULA_CLOUD_HEIGHT_LY = 8;
const NEBULA_CLOUD_MIN_LY = 22;
const NEBULA_CLOUD_MAX_LY = 62;

/** <summary>A region's name placed where its systems gather on the map.</summary> */
export interface RegionLabel { index: number; name: string; factionId: string | null; systemCount: number; wx: number; wy: number; wz: number; }

/** <summary>A pair of systems a restricted border may still be crossed between: one of a border's few gates, or part of a wider corridor stretch.</summary> */
export interface BorderCrossingMark { fromId: string; toId: string; kind: 'gate' | 'corridor'; a: [number, number, number]; b: [number, number, number]; }

/** <summary>Region names and border crossings for the map.</summary> */
export interface RegionOverlay { labels: RegionLabel[]; crossings: BorderCrossingMark[]; }

/** <summary>A border with this many crossings or fewer is drawn as gates; more make a corridor.</summary> */
export const GATE_CROSSING_LIMIT = 2;

const regionOverlayCache = new WeakMap<readonly StarSystem[], RegionOverlay>();

/** <summary>One region's systems in world space, flattened as x, y, z triples, with the faction holding most of them.</summary> */
export interface RegionTerritory { index: number; factionId: string | null; points: Float32Array; }

const regionTerritoryCache = new WeakMap<readonly StarSystem[], RegionTerritory[]>();
const TERRITORY_POINT_CELL = 11;

/**
 * <summary>Every region's systems grouped for drawing its territory, with the faction holding most of them. Systems of one region that share a small world-space cell are merged into one point, so dense clusters cost no more to draw than sparse ones. Built once per system list.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <returns>One entry per region, in region order.</returns>
 */
export function regionTerritories(systems: readonly StarSystem[]): RegionTerritory[] {
  const cached = regionTerritoryCache.get(systems);
  if (cached) return cached;
  const groups = new Map<number, { coords: number[]; cells: Set<string>; factions: Map<string, number> }>();
  for (const system of systems) {
    const group = groups.get(system.regionIndex) ?? { coords: [], cells: new Set<string>(), factions: new Map<string, number>() };
    const [wx, wy, wz] = sysToWorld(system);
    const cell = `${Math.floor(wx / TERRITORY_POINT_CELL)},${Math.floor(wy / TERRITORY_POINT_CELL)},${Math.floor(wz / TERRITORY_POINT_CELL)}`;
    if (!group.cells.has(cell)) {
      group.cells.add(cell);
      group.coords.push(wx, wy, wz);
    }
    if (system.factionId) group.factions.set(system.factionId, (group.factions.get(system.factionId) ?? 0) + 1);
    groups.set(system.regionIndex, group);
  }
  const result = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, group]) => {
      let factionId: string | null = null;
      let best = 0;
      for (const [id, count] of group.factions) if (count > best) { best = count; factionId = id; }
      return { index, factionId, points: Float32Array.from(group.coords) };
    });
  regionTerritoryCache.set(systems, result);
  return result;
}

/**
 * <summary>Where to put each region's name, and every pair of systems a restricted border may still be crossed between. Built once per system list.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <returns>The labels and crossings in world space.</returns>
 */
export function regionOverlay(systems: readonly StarSystem[]): RegionOverlay {
  const cached = regionOverlayCache.get(systems);
  if (cached) return cached;
  const groups = new Map<number, { name: string; x: number; y: number; z: number; count: number; factions: Map<string, number> }>();
  const byId = new Map(systems.map(system => [system.id, system]));
  const pairs = new Map<string, Array<[StarSystem, StarSystem]>>();
  for (const system of systems) {
    const [wx, wy, wz] = sysToWorld(system);
    const group = groups.get(system.regionIndex) ?? { name: system.regionName, x: 0, y: 0, z: 0, count: 0, factions: new Map<string, number>() };
    group.x += wx; group.y += wy; group.z += wz; group.count++;
    if (system.factionId) group.factions.set(system.factionId, (group.factions.get(system.factionId) ?? 0) + 1);
    groups.set(system.regionIndex, group);
    for (const otherId of system.crossings) {
      const other = byId.get(otherId);
      if (!other || other.id < system.id) continue;
      const key = system.regionIndex < other.regionIndex ? `${system.regionIndex}:${other.regionIndex}` : `${other.regionIndex}:${system.regionIndex}`;
      const list = pairs.get(key) ?? [];
      list.push([system, other]);
      pairs.set(key, list);
    }
  }
  const labels: RegionLabel[] = [...groups.entries()].map(([index, group]) => {
    let factionId: string | null = null;
    let best = 0;
    for (const [id, count] of group.factions) if (count > best) { best = count; factionId = id; }
    return { index, name: group.name, factionId, systemCount: group.count, wx: group.x / group.count, wy: group.y / group.count, wz: group.z / group.count };
  });
  const crossings: BorderCrossingMark[] = [];
  for (const list of pairs.values()) {
    const kind = list.length <= GATE_CROSSING_LIMIT ? 'gate' : 'corridor';
    for (const [from, to] of list) crossings.push({ fromId: from.id, toId: to.id, kind, a: sysToWorld(from), b: sysToWorld(to) });
  }
  const result = { labels, crossings };
  regionOverlayCache.set(systems, result);
  return result;
}

/** <summary>The faint stars and nebulae painted behind a galaxy's systems, shaped to follow where its systems actually are.</summary> */
export interface GalaxyBackdrop { stars: BgStar3D[]; nebulas: NebBlob[]; }

export interface NebBlob { wx: number; wy: number; wz: number; r: number; rgb: [number,number,number]; a: number; }

const backdropCache = new WeakMap<readonly StarSystem[], GalaxyBackdrop>();

/**
 * <summary>Faint background stars scattered around a galaxy's systems, one soft nebula over each region, and nebula clouds of two to four overlapping lobes scattered through and around the galaxy, so its outline, clusters and voids show even from far away. Purely visual and built once per system list.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <returns>The backdrop stars and nebulae in world space.</returns>
 */
export function galaxyBackdrop(systems: readonly StarSystem[]): GalaxyBackdrop {
  const cached = backdropCache.get(systems);
  if (cached) return cached;
  const rng = mulberry32(BACKDROP_SEED);
  const stars: BgStar3D[] = [];
  for (let i = 0; systems.length > 0 && i < BACKDROP_STAR_COUNT; i++) {
    const [ax, ay, az] = sysToWorld(systems[Math.floor(rng() * systems.length)]);
    const reach = BACKDROP_SPREAD_LY * Math.sqrt(-2 * Math.log(Math.max(1e-6, rng())));
    const angle = rng() * Math.PI * 2;
    stars.push({
      wx: ax + Math.cos(angle) * reach,
      wy: ay + (rng() - 0.5) * 2 * BACKDROP_HEIGHT_LY,
      wz: az + Math.sin(angle) * reach,
      r: i % 80 === 0 ? 1.8 : i % 22 === 0 ? 1.1 : 0.55,
      a: 0.06 + rng() * 0.2,
      ci: Math.floor(rng() * BG_COLS_3D.length),
    });
  }
  const regions = new Map<number, { x: number; y: number; z: number; count: number; members: StarSystem[] }>();
  for (const system of systems) {
    const region = regions.get(system.regionIndex) ?? { x: 0, y: 0, z: 0, count: 0, members: [] };
    const [wx, wy, wz] = sysToWorld(system);
    region.x += wx; region.y += wy; region.z += wz; region.count++; region.members.push(system);
    regions.set(system.regionIndex, region);
  }
  const nebulas: NebBlob[] = [];
  for (const [index, region] of regions) {
    const cx = region.x / region.count, cy = region.y / region.count, cz = region.z / region.count;
    let spread = 0;
    for (const member of region.members) {
      const [wx, , wz] = sysToWorld(member);
      spread += (wx - cx) ** 2 + (wz - cz) ** 2;
    }
    nebulas.push({ wx: cx, wy: cy, wz: cz, r: Math.sqrt(spread / region.count) * 1.5, rgb: NEBULA_RGB[index % NEBULA_RGB.length], a: index === 0 ? 0.1 : 0.07 });
  }
  const cloudRng = mulberry32(NEBULA_CLOUD_SEED);
  for (let i = 0; systems.length > 0 && i < NEBULA_CLOUD_COUNT; i++) {
    const [ax, ay, az] = sysToWorld(systems[Math.floor(cloudRng() * systems.length)]);
    const drift = NEBULA_CLOUD_DRIFT_LY * Math.sqrt(-2 * Math.log(Math.max(1e-6, cloudRng())));
    const heading = cloudRng() * Math.PI * 2;
    const cx = ax + Math.cos(heading) * drift;
    const cy = ay + (cloudRng() - 0.5) * 2 * NEBULA_CLOUD_HEIGHT_LY;
    const cz = az + Math.sin(heading) * drift;
    const size = NEBULA_CLOUD_MIN_LY + cloudRng() * (NEBULA_CLOUD_MAX_LY - NEBULA_CLOUD_MIN_LY);
    const rgb = NEBULA_CLOUD_RGB[Math.floor(cloudRng() * NEBULA_CLOUD_RGB.length)];
    const lobes = 2 + Math.floor(cloudRng() * 3);
    for (let lobe = 0; lobe < lobes; lobe++) {
      const offset = lobe === 0 ? 0 : size * (0.35 + cloudRng() * 0.45);
      const angle = cloudRng() * Math.PI * 2;
      nebulas.push({
        wx: cx + Math.cos(angle) * offset,
        wy: cy + (cloudRng() - 0.5) * 3,
        wz: cz + Math.sin(angle) * offset,
        r: size * (lobe === 0 ? 1 : 0.55 + cloudRng() * 0.35),
        rgb,
        a: NEBULA_CLOUD_MIN_ALPHA + cloudRng() * NEBULA_CLOUD_ALPHA_SPREAD,
      });
    }
  }
  const result = { stars, nebulas };
  backdropCache.set(systems, result);
  return result;
}

export const BG_COLS_3D = [
  '#9bb0ff','#aabfff','#cad7ff','#f8f7ff',
  '#ffffff','#ffffff','#ffffff','#fffce8','#ffd2a1','#ffb071',
];

export const CAM3_DEFAULT = { theta: 0.50, phi: 1.12, dist: 360, tx: 0, ty: 0, tz: 0 };

/** Game system coords → 3D world-space position [wx, wy, wz] */
export function sysToWorld(sys: StarSystem): [number, number, number] {
  return [(sys.x - 0.5) * G3_XZ, (sys.z - 0.5) * G3_Y, (sys.y - 0.5) * G3_XZ];
}

/** Build perspective projection + camera basis from spherical cam params */
/** <summary>How far the galaxy map's lens reaches for a canvas size.</summary> */
export function mapFocal(width: number, height: number): number {
  return Math.min(width, height) * 0.82;
}

export function buildCam3(
  theta: number, phi: number, dist: number,
  tx: number, ty: number, tz: number,
  W: number, H: number,
) {
  const sph = Math.sin(phi), cph = Math.cos(phi);
  const sth = Math.sin(theta), cth = Math.cos(theta);
  const camX = tx + dist * sph * sth;
  const camY = ty + dist * cph;
  const camZ = tz + dist * sph * cth;
  // forward = normalize(target − camera)
  const fx = tx - camX, fy = ty - camY, fz = tz - camZ;
  const fl = Math.sqrt(fx*fx + fy*fy + fz*fz) || 1;
  const fwX = fx/fl, fwY = fy/fl, fwZ = fz/fl;
  // right = normalize( cross(worldUp=(0,1,0), forward) )
  let rX = fwZ, rZ = -fwX;
  const rl = Math.sqrt(rX*rX + rZ*rZ) || 1;
  rX /= rl; rZ /= rl;
  // up = cross(forward, right)
  const uX = fwY * rZ, uY = fwZ * rX - fwX * rZ, uZ = -fwY * rX;
  const focalLen = mapFocal(W, H);
  const project = (wx: number, wy: number, wz: number) => {
    const dx = wx - camX, dy = wy - camY, dz = wz - camZ;
    const pcx = dx * rX + dz * rZ;
    const pcy = dx * uX + dy * uY + dz * uZ;
    const pcz = dx * fwX + dy * fwY + dz * fwZ;
    if (pcz < 0.5) return null;
    const inv = focalLen / pcz;
    return { sx: W / 2 + pcx * inv, sy: H / 2 - pcy * inv, depth: pcz, scale: inv };
  };
  return { project, rX, rZ, uX, uY, uZ, focalLen };
}

// ─── 3D Galaxy Map component (Zoom Level 1) ───────────────────────────────────

export interface GalaxyGridHandle {
  focusSystem: (systemId: string, options?: { distance?: number; phi?: number; durationMs?: number }) => void;
  /** <summary>Flies into a system's star until the system takes over.</summary> */
  diveInto: (systemId: string) => void;
  /** <summary>Backs away from any star the camera was close to, for coming back to the map from another screen.</summary> */
  standBack: () => void;
  /** <summary>Moves the camera only as far as needed so a system is not hidden behind a panel that covers part of the map. The area is in pixels from the map's top-left corner.</summary> */
  keepVisible: (systemId: string, covered: { left: number; top: number; right: number; bottom: number }) => void;
}

