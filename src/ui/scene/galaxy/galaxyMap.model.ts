
import { systemDistance, sectorId, systemSector } from '@/game/galaxy/galaxy.gen';
import { unitsToLy } from '@/game/galaxy/route.logic';
import type { StarSystem } from '@/types/galaxy.types';
import type { StarType, SystemSecurity } from '@/types/galaxy.types';
import type { FleetActivity } from '@/types/game.types';


// ─── Constants ────────────────────────────────────────────────────────────────

export const DEFAULT_JUMP_RANGE_LY = 15;
export const Z_SLICE_HALF_THICKNESS = 0.12;   // ±12% = 24% Z-depth window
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
  'null-zone':   { label: 'Null Zone', icon: '▲', color: '#f87171' },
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
  if (s === 'highsec') return 'High-Sec';
  if (s === 'lowsec')  return 'Low-Sec';
  return 'Null-Sec';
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

/** Build the filter-test function for a system given the current filters. */
export function makeSystemFilter(
  filters: MapFilters,
  searchQuery: string,
  visitedSystems: Record<string, boolean>,
  operationSystems?: { has: (systemId: string) => boolean } | null,
) {
  const q = searchQuery.trim().toLowerCase();
  return (sys: StarSystem): boolean => {
    if (!filters.highsec && sys.security === 'highsec') return false;
    if (!filters.lowsec  && sys.security === 'lowsec')  return false;
    if (!filters.nullsec && sys.security === 'nullsec') return false;
    if (filters.onlyVisited && !visitedSystems[sys.id]) return false;
    if (filters.onlyOperations && operationSystems && !operationSystems.has(sys.id)) return false;
    if (filters.onlyWithBelts && !sys.bodies.some(b => b.type === 'asteroid-belt')) return false;
    if (filters.hasNullOres && !sys.bodies.some(b =>
      b.beltIds.some(id => id === 'belt-arkonite' || id === 'belt-crokitite'),
    )) return false;
    if (q && !sys.name.toLowerCase().includes(q)) return false;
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

export const G3_XZ = 200;   // galaxy plane full extent (LY)
export const G3_Y  = 50;    // galactic disc thickness  (LY)

/** Per-type glow colour */
export const STAR_COL: Record<string, string> = {
  O: '#9bb0ff', B: '#aabfff', A: '#cad7ff', F: '#f8f7ff',
  G: '#fff4e8', K: '#ffd2a1', M: '#ffb071',
  neutron: '#44ffff', 'black-hole': '#cc44ff', 'white-dwarf': '#dde8ff',
};

export interface BgStar3D { wx: number; wy: number; wz: number; r: number; a: number; ci: number; }

/** 3 500 procedural galaxy-disc stars — purely visual, not interactive */
export const BG_STARS_3D = ((): BgStar3D[] => {
  const COLS = [
    '#9bb0ff','#aabfff','#cad7ff','#f8f7ff',
    '#ffffff','#ffffff','#ffffff','#fffce8','#ffd2a1','#ffb071',
  ];
  const out: BgStar3D[] = [];
  for (let i = 0; i < 3500; i++) {
    const h1 = ((i * 1664525  + 1013904223) ^ (i * 0x9e3779b9)) >>> 0;
    const h2 = ((h1 * 22695477 + 1)         ^ (i * 0x6c62272e)) >>> 0;
    const h3 = ((h2 * 0x12345678 + i)       ^ (h1 * 0x87654321)) >>> 0;
    // Exponential radial distribution — dense galactic core, extended disc
    const u     = (h1 & 0xFFFF) / 65535;
    const angle = ((h2 & 0xFFFF) / 65535) * Math.PI * 2;
    const rad   = -Math.log(1 - u * 0.97) * 62;           // 0 → ~400 LY
    const discH = 14 + (rad > 80 ? (rad - 80) * 0.05 : 0);
    out.push({
      wx: Math.cos(angle) * rad,
      wy: ((h3 & 0xFFFF) / 65535 - 0.5) * 2 * discH,
      wz: Math.sin(angle) * rad,
      r:  i % 80 === 0 ? 1.8 : i % 22 === 0 ? 1.1 : 0.55,
      a:  0.06 + ((h3 >>> 16) & 0xFF) / 255 * Math.max(0.06, 0.28 - rad * 0.0008),
      ci: (h2 >>> 24) % COLS.length,
    });
  }
  return out;
})();

export interface NebBlob { wx: number; wy: number; wz: number; r: number; rgb: [number,number,number]; a: number; }
/** Nebula regions — large atmospheric blobs in 3D world space */
export const NEBULAS_3D: NebBlob[] = [
  { wx:  -30, wy:  4, wz: -20, r:  95, rgb: [ 55, 12,140], a: 0.14 },
  { wx:   50, wy: -3, wz:  35, r:  85, rgb: [ 10, 28,120], a: 0.11 },
  { wx:  -55, wy:  7, wz:  65, r:  78, rgb: [115,  8, 48], a: 0.10 },
  { wx:   25, wy:  0, wz: -75, r:  90, rgb: [  8, 40, 95], a: 0.11 },
  { wx:    0, wy:  0, wz:   0, r: 158, rgb: [ 18, 18, 85], a: 0.07 },  // core glow
  { wx:  -85, wy: -5, wz: -40, r:  65, rgb: [ 50, 50,140], a: 0.09 },
  { wx:   70, wy:  2, wz: -55, r:  75, rgb: [ 90, 10, 70], a: 0.08 },
  { wx:   10, wy:  3, wz:  90, r:  80, rgb: [ 12, 60,100], a: 0.09 },
];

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
  const focalLen = Math.min(W, H) * 0.82;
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
  /** <summary>Flies the camera into a system's star, past the closest normal zoom, then calls onDone once the flight ends.</summary> */
  diveInto: (systemId: string, durationMs: number, onDone: () => void) => void;
  /** <summary>Starts the camera inside a system's star and pulls it back out to a normal view of the system.</summary> */
  emergeFrom: (systemId: string, durationMs: number) => void;
}

