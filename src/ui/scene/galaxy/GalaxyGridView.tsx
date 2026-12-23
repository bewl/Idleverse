import { SPACE_SHORT } from '@/game/words';
import { useRef, useCallback, useEffect, forwardRef, useImperativeHandle } from 'react';
import { GALAXY_WIDTH_LY } from '@/game/galaxy/galaxy.gen';
import { UNCHARTED_SYSTEM_NAME } from '@/game/galaxy/charted';
import { jumpGraph } from '@/game/galaxy/jumpGraph';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import type { StarSystem, GalacticSector, WarpState } from '@/types/galaxy.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import type { ShipInstance, PlayerFleet } from '@/types/game.types';
import type { TradeLane } from '@/game/selectors/trade';
import { clearMapArea, highlightPointer, type MapHighlight } from '@/ui/scene/galaxy/mapHighlight';
import type { LensPaint } from '@/ui/scene/galaxy/lensView';
import type { SystemOperations } from '@/game/selectors/operations';
import type { MarketEventForecast, MarketEventMark } from '@/game/selectors/marketEvents';
import type { NpcLaneLine } from '@/game/selectors/convoys';
import { marketSizeOf } from '@/ui/scene/galaxy/labelRank';
import { drawNpcLabels, drawNpcRoutes, drawShipTip, newNpcLayerMemory, shipAt, type NpcRouteLabel, type ShipHit } from '@/ui/scene/galaxy/npcTradeLayer';
import { starMultiplicity } from '@/game/galaxy/starProfile';
import { GLOW_SPRITE_LIMIT, GLOW_SPRITE_PX, coreSprite, glowSprite, orbRadius, plainStarSprite } from '@/ui/scene/starSprites';
import { paintBackdrop } from '@/ui/scene/backdropPaint';
import { easeZoom, flightCamera, wheelFactor, type MapCamera, type ZoomGoal } from '@/ui/scene/mapFlight';
import { CHART_PER_LY, CROSS_IN, SYSTEM_SEEN_LY, toChartCamera, toGalaxyCamera, zoomLink } from '@/ui/scene/zoomLink';
import { CHART_NEAR } from '@/ui/scene/system/chartCamera';
import type { MarketEventKind } from '@/game/systems/market/marketEvents';
import { OPERATION_COLOR, OPERATION_GLYPH } from '@/ui/scene/galaxy/operationsView';
import { MAP_TRANSIT_REDRAW_MS, MAP_WARP_REDRAW_MS, MapFilters, ActiveRoute, HoverPreview, type MarketEventLinkLine, OverlayMode, clamp01, clamp, boundsOverlap, makeSystemFilter, STAR_COL, regionOverlay, regionTerritories, type RegionTerritory, CAM3_DEFAULT, sysToWorld, buildCam3, GalaxyGridHandle, GALAXY_FIT_DIST, G3_XZ, G3_Y } from '@/ui/scene/galaxy/galaxyMap.model';

const LENS_HEAT_BASE_LY = 3;
const LENS_HEAT_SPAN_LY = 7;
const LENS_COLUMN_LY = 14;
const LENS_COLUMN_MIN_GLOW = 0.35;
const LEAD_MARKER_LY = 9;
const CAM_MIN_DIST = 8;
const CAM_MAX_DIST = GALAXY_FIT_DIST;
const LABEL_BUDGET = 240;
const LANE_COLOR = '#22d3ee';
const LANE_ALPHA = 0.5;
const LANE_RING_FADE = 0.62;
const LANE_PATH_ALPHA = 0.95;
const LANE_PATH_WIDTH = 1.8;
const LANE_WIDTH = 1;
const KEEP_VISIBLE_MARGIN_PX = 40;
const KEEP_VISIBLE_MS = 450;
const EVENT_COLOR: Record<MarketEventKind, string> = { shortage: '251,146,60', glut: '45,212,191', boom: '167,139,250' };
const EVENT_GLYPH: Record<MarketEventKind, string> = { shortage: '\u2191', glut: '\u2193', boom: '\u2726' };
const EVENT_RUMOR_COLOR = '148,163,184';
const EVENT_FILL_ALPHA = 0.13;
const EVENT_EDGE_ALPHA = 0.32;
const EVENT_LENS_EDGE_ALPHA = 0.4;
const EVENT_RIM_POINTS = 64;
const EVENT_CLOSE_FADE = 0.8;
const EVENT_CLOSE_MIN_FILL = 0.3;
const EVENT_PULSE_MS = 2400;
const EVENT_NEW_WINDOW_MS = 2 * 3_600_000;
const EVENT_BADGE_RADIUS = 7;
const EVENT_BADGE_LIFT = 14;
const EVENT_HIT_PAD_PX = 5;
const EVENT_LINK_DASH = [5, 5];
const EVENT_LINK_WIDTH = 2;
const EVENT_LINK_OUTLINE = 'rgba(2,6,23,0.75)';
const EVENT_LINK_OUTLINE_WIDTH = 5;
const EVENT_LINK_ALPHA = 0.85;
const EVENT_LINK_ARROW = 7;
const NO_EVENTS: MarketEventMark[] = [];
const NO_CONVOYS: NpcLaneLine[] = [];
const COMPANION_MIN_ORB_PX = 3.5;
const COMPANION_SIZE = 0.42;
const COMPANION_GAP = 1.45;

function companionAngle(sys: StarSystem): number {
  return ((sys.x * 7919 + sys.y * 104729) % 1) * Math.PI * 2;
}
const NO_FORECASTS: MarketEventForecast[] = [];
const FORECAST_DASH = [3, 6];
const FORECAST_ALPHA = 0.45;
const SECURITY_TAG_SCALE = 26;
const HIT_RADIUS_PX = 26;
const UNCHARTED_HIT_RADIUS_PX = 12;
const KNOWN_HIT_WEIGHT = 1.8;
const LENS_GLOW_STEPS = 4;
const LENS_COLUMN_BANDS = [0.69, 0.47, 0.24];
const HIT_DOT_SLACK_PX = 6;

const heatSprites = new Map<string, HTMLCanvasElement>();

/**
 * <summary>A lens heat cloud in one colour at full strength, drawn once and reused. Drawing it with lower opacity gives the weaker clouds.</summary>
 * <param name="color">The lens colour as a six-digit hex string.</param>
 * <returns>A square canvas holding the cloud, fading to clear at its edge.</returns>
 */
function heatSprite(color: string): HTMLCanvasElement {
  const cached = heatSprites.get(color);
  if (cached) return cached;
  if (heatSprites.size >= GLOW_SPRITE_LIMIT) heatSprites.clear();
  const size = GLOW_SPRITE_PX * 2;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const half = size / 2;
    const grd = sctx.createRadialGradient(half, half, 0, half, half, half);
    grd.addColorStop(0, color + alphaHex(0.55));
    grd.addColorStop(0.5, color + alphaHex(0.2));
    grd.addColorStop(1, color + '00');
    sctx.fillStyle = grd;
    sctx.fillRect(0, 0, size, size);
  }
  heatSprites.set(color, sprite);
  return sprite;
}

const CROSSING_GATE_RGB = '34,211,238';
const CROSSING_CORRIDOR_RGB = '250,204,21';
const CROSSING_GATE_PX = 3.5;
const CROSSING_HOVER_PX = 6;
const CROSSING_DOT_SLACK_PX = 1.5;
const CROSSING_TIP_GAP_PX = 12;
const CROSSING_TIP_PAD_PX = 7;
const REGION_LABEL_FADE_NEAR = 140;
const REGION_LABEL_FADE_FAR = 320;
const REGION_LABEL_ALPHA = 0.28;
const REGION_LABEL_GAP_PX = 4;
const REGION_LABEL_HOT_ALPHA = 0.95;
const REGION_LABEL_HOT_LIFT = 0.55;
const REGION_LABEL_HOT_OUTLINE_PX = 5;
const REGION_LABEL_MIN_PX = 11;
const REGION_LABEL_GROW_PX = 6;
const REGION_LABEL_SYSTEMS_PER_PX = 90;
const REGION_LABEL_UNCLAIMED = '#94a3b8';
const TERRITORY_RADIUS = 13;
const TERRITORY_CELL = 2;
const TERRITORY_PLANE_Y = 0;
const TERRITORY_SMOOTH_PASSES = 3;
const TERRITORY_EDGE_PX = 1;
const TERRITORY_HOT_EDGE_PX = 1.6;
const TERRITORY_FILL_ALPHA = 0.035;
const TERRITORY_RIM_ALPHA = 0.18;
const TERRITORY_LENS_DIM = 0.6;
const TERRITORY_HOT_FILL_ALPHA = 0.09;
const TERRITORY_HOT_RIM_ALPHA = 0.5;
const TERRITORY_FILL_FADE_NEAR = 60;
const TERRITORY_FILL_FADE_FAR = 160;
const TERRITORY_EDGE_FADE_NEAR = 18;
const TERRITORY_EDGE_FADE_FAR = 50;
const TERRITORY_TILT_FADE_NEAR = 0.12;
const TERRITORY_TILT_FADE_FAR = 0.35;
const TERRITORY_TONE_STEPS = [0, 0.22, 0.4];
const ZOOM_PLANE_MIN_SLOPE = 0.05;
const ZOOM_PLANE_MAX_REACH = 6;

interface TerritoryPlane {
  systems: readonly StarSystem[];
  origin: number;
  lw: number;
  labels: Int16Array;
  colors: Array<[number, number, number]>;
  loops: Float32Array[][];
}

interface TerritoryView {
  key: string;
  plane: TerritoryPlane | null;
  shapes: Array<{ fill: Path2D; edge: Path2D } | null>;
}

interface PointerRay { camX: number; camY: number; camZ: number; dX: number; dY: number; dZ: number; }

function pointerRay(c: typeof CAM3_DEFAULT, mx: number, my: number, W: number, H: number): PointerRay {
  const { rX, rZ, uX, uY, uZ, focalLen } = buildCam3(c.theta, c.phi, c.dist, c.tx, c.ty, c.tz, W, H);
  const sx = (mx - W / 2) / focalLen;
  const sy = -(my - H / 2) / focalLen;
  const sph = Math.sin(c.phi), cph = Math.cos(c.phi);
  const fwX = -sph * Math.sin(c.theta), fwY = -cph, fwZ = -sph * Math.cos(c.theta);
  return {
    camX: c.tx - fwX * c.dist, camY: c.ty - fwY * c.dist, camZ: c.tz - fwZ * c.dist,
    dX: fwX + rX * sx + uX * sy, dY: fwY + uY * sy, dZ: fwZ + rZ * sx + uZ * sy,
  };
}

function rayHitPlaneY(ray: PointerRay, planeY: number, maxT: number): [number, number, number] | null {
  if (Math.abs(ray.dY) < ZOOM_PLANE_MIN_SLOPE) return null;
  const t = (planeY - ray.camY) / ray.dY;
  if (!(t > 0 && t < maxT)) return null;
  return [ray.camX + ray.dX * t, planeY, ray.camZ + ray.dZ * t];
}

function regionHex(factionId: string | null): string {
  return factionId ? (FACTION_DEFINITIONS[factionId as keyof typeof FACTION_DEFINITIONS]?.color ?? REGION_LABEL_UNCLAIMED) : REGION_LABEL_UNCLAIMED;
}

function liftRgb(hex: string, lift: number): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) + (255 - ((value >> shift) & 255)) * lift);
  return [channel(16), channel(8), channel(0)];
}

function territoryRgb(index: number, factionId: string | null): [number, number, number] {
  return liftRgb(regionHex(factionId), TERRITORY_TONE_STEPS[index % TERRITORY_TONE_STEPS.length]);
}

const SEGMENTS_BY_CASE: Array<Array<[number, number]>> = [
  [], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[0, 1], [3, 2]], [[0, 2]], [[0, 3]],
  [[0, 3]], [[0, 2]], [[0, 3], [2, 1]], [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], [],
];

function smoothLoop(points: number[]): number[] {
  let pts = points;
  for (let pass = 0; pass < TERRITORY_SMOOTH_PASSES; pass++) {
    const next: number[] = [];
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = pts[i * 2], ay = pts[i * 2 + 1];
      const bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
      next.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
    }
    pts = next;
  }
  return pts;
}

function buildTerritoryPlane(systems: readonly StarSystem[]): TerritoryPlane {
  const territories: RegionTerritory[] = regionTerritories(systems);
  const origin = -G3_XZ / 2 - TERRITORY_RADIUS * 2;
  const lw = Math.ceil((G3_XZ + TERRITORY_RADIUS * 4) / TERRITORY_CELL);
  const labels = new Int16Array(lw * lw).fill(-1);
  const best = new Float32Array(lw * lw).fill(1);
  const r = TERRITORY_RADIUS / TERRITORY_CELL;
  const inv = 1 / (r * r);
  territories.forEach((territory, slot) => {
    const pts = territory.points;
    for (let i = 0; i < pts.length; i += 3) {
      const cx = (pts[i] - origin) / TERRITORY_CELL, cy = (pts[i + 2] - origin) / TERRITORY_CELL;
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(lw - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(lw - 1, Math.ceil(cy + r));
      for (let py = y0; py <= y1; py++) {
        const dy = py + 0.5 - cy;
        const row = py * lw;
        for (let px = x0; px <= x1; px++) {
          const dx = px + 0.5 - cx;
          const d = (dx * dx + dy * dy) * inv;
          if (d < best[row + px]) { best[row + px] = d; labels[row + px] = slot; }
        }
      }
    }
  });
  const gw = lw + 2;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= lw || y >= lw ? -1 : labels[y * lw + x]);
  const segments: number[][] = territories.map(() => []);
  const corner: number[] = [0, 0, 0, 0];
  for (let y = -1; y < lw; y++) {
    for (let x = -1; x < lw; x++) {
      corner[0] = at(x, y); corner[1] = at(x + 1, y); corner[2] = at(x + 1, y + 1); corner[3] = at(x, y + 1);
      if (corner[0] === corner[1] && corner[1] === corner[2] && corner[2] === corner[3]) continue;
      const base = ((y + 1) * gw + (x + 1)) * 2;
      const edges = [base, base + 3, base + gw * 2, base + 1];
      for (let k = 0; k < 4; k++) {
        const slot = corner[k];
        if (slot < 0 || corner.indexOf(slot) !== k) continue;
        const code = (corner[0] === slot ? 8 : 0) | (corner[1] === slot ? 4 : 0) | (corner[2] === slot ? 2 : 0) | (corner[3] === slot ? 1 : 0);
        for (const [a, b] of SEGMENTS_BY_CASE[code]) segments[slot].push(edges[a], edges[b]);
      }
    }
  }
  const loops = segments.map(list => {
    const out: Float32Array[] = [];
    const links = new Map<number, number[]>();
    for (let i = 0; i < list.length; i += 2) {
      const a = list[i], b = list[i + 1];
      const la = links.get(a); if (la) la.push(b); else links.set(a, [b]);
      const lb = links.get(b); if (lb) lb.push(a); else links.set(b, [a]);
    }
    const seen = new Set<number>();
    for (const first of links.keys()) {
      if (seen.has(first)) continue;
      const loop: number[] = [];
      let previous = -1;
      let current = first;
      while (!seen.has(current)) {
        seen.add(current);
        const cell = current >> 1;
        const gx = (cell % gw) - 1 + ((current & 1) === 0 ? 0.5 : 0);
        const gy = Math.floor(cell / gw) - 1 + ((current & 1) === 1 ? 0.5 : 0);
        loop.push(origin + (gx + 0.5) * TERRITORY_CELL, origin + (gy + 0.5) * TERRITORY_CELL);
        const options = links.get(current) ?? [];
        const next = options[0] !== previous ? options[0] : options[1];
        if (next === undefined) break;
        previous = current;
        current = next;
      }
      if (loop.length >= 6) out.push(Float32Array.from(smoothLoop(loop)));
    }
    return out;
  });
  return {
    systems, origin, lw, labels, loops,
    colors: territories.map(territory => territoryRgb(territory.index, territory.factionId)),
  };
}

function projectTerritory(
  plane: TerritoryPlane,
  project: (wx: number, wy: number, wz: number) => { sx: number; sy: number } | null,
): Array<{ fill: Path2D; edge: Path2D } | null> {
  return plane.loops.map(loops => {
    if (loops.length === 0) return null;
    const fill = new Path2D();
    const edge = new Path2D();
    for (const loop of loops) {
      const n = loop.length / 2;
      let complete = true;
      let drawing = false;
      const screen: number[] = [];
      for (let i = 0; i <= n; i++) {
        const p = project(loop[(i % n) * 2], TERRITORY_PLANE_Y, loop[(i % n) * 2 + 1]);
        if (!p) { complete = false; drawing = false; continue; }
        if (i < n) screen.push(p.sx, p.sy);
        if (drawing) edge.lineTo(p.sx, p.sy); else { edge.moveTo(p.sx, p.sy); drawing = true; }
      }
      if (!complete) continue;
      fill.moveTo(screen[0], screen[1]);
      for (let i = 2; i < screen.length; i += 2) fill.lineTo(screen[i], screen[i + 1]);
      fill.closePath();
    }
    return { fill, edge };
  });
}
const REGION_LABEL_OUTLINE = 'rgba(2,6,23,0.9)';
const REGION_LABEL_OUTLINE_PX = 4;
const REGION_LABEL_OUTLINE_BOOST = 1.6;
const REGION_LABEL_FILL_BOOST = 1.5;

const LENS_HEAT_MAX_PX = 140;
const OPS_RING_GAP_MIN_PX = 4;
const OPS_RING_GAP_MAX_PX = 12;
const OPS_RING_SPACING = 0.32;
const OPS_ICON_MIN_SCALE = 6;
const OPS_ICON_RADIUS = 7;
const LONG_PRESS_MS = 500;
const LEAD_HIT_PAD_PX = 5;
const CROSS_IN_LY = CROSS_IN / CHART_PER_LY;
const DIVE_END_DIST = CROSS_IN_LY * 0.97;
const EMERGE_DIST = 40;
const EMERGE_MS = 900;
const DIVE_MS = 900;
const STAND_BACK_DIST = 24;
const OPEN_PICK_LY = 30;
const OPEN_KEEP_LY = 12;
const OPEN_DEPTH = 2;
const AIMED_PX = 60;
const CLOSEST_LY = CHART_NEAR / CHART_PER_LY;

function calm(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const LEAD_COLOR = '#22d3ee';
const LEAD_URGENT_COLOR = '#fbbf24';

/** <summary>A suggested next move shown as a marker floating above its system.</summary> */
export interface LeadMarker {
  systemId: string;
  urgent: boolean;
  selected: boolean;
}

const NO_MARKERS: LeadMarker[] = [];
const HIGHLIGHT_RGB = '224,242,254';
const HIGHLIGHT_RADIUS_PX = 24;
const HIGHLIGHT_PULSE_MS = 900;
const HIGHLIGHT_OFF_MAP_PX = 100_000;

/** <summary>A payoff label floating over a place a fleet's job could go, such as "570/h"; clicking it picks the place.</summary> */
export interface JobLabel {
  systemId: string;
  text: string;
  selected: boolean;
}

const NO_JOB_LABELS: JobLabel[] = [];
const JOB_LABEL_COLOR = '#22d3ee';

function alphaHex(alpha: number): string {
  return Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0');
}

export function ScaleBar({ pxPerUnit, baseLY = 25 }: { pxPerUnit: number; baseLY?: number }) {
  const candidates = [5, 10, 15, 20, 25, 50];
  let chosenLY = baseLY;
  for (const c of candidates) {
    const px = (c / GALAXY_WIDTH_LY) * pxPerUnit;
    if (px >= 40 && px <= 180) { chosenLY = c; break; }
  }
  const barPx = (chosenLY / GALAXY_WIDTH_LY) * pxPerUnit;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ position: 'relative', height: 12 }}>
        <div style={{ position: 'absolute', bottom: 0, left: 0, width: barPx, height: 2, background: '#475569' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, width: 1, height: 6, background: '#475569' }} />
        <div style={{ position: 'absolute', bottom: 0, left: barPx - 1, width: 1, height: 6, background: '#475569' }} />
      </div>
      <span style={{ fontSize: 9, color: '#475569', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
        {chosenLY} LY
      </span>
    </div>
  );
}

// ─── 3D Galaxy Star Map ───────────────────────────────────────────────────────
//
// Elite Dangerous-style orbit camera with perspective projection.
// Controls: left-drag orbit · shift+drag / middle-drag pan · scroll zoom · dbl reset
//
// Coordinate mapping — game [0,1] → world LY:
//   worldX = (sys.x - 0.5) * G3_XZ      (galaxy-plane horizontal)
//   worldY = (sys.z - 0.5) * G3_Y       (galactic elevation, thin disc)
//   worldZ = (sys.y - 0.5) * G3_XZ      (galaxy-plane depth)

const NO_LANES: TradeLane[] = [];

const NO_SCANS: ReadonlyMap<string, number> = new Map();
const SCAN_RING_GAP_PX = 16;
const SCAN_RING_COLOR = '#c4b5fd';
const SCAN_LABEL_FONT = '600 11px Inter, sans-serif';

export const GalaxyGridView = forwardRef<GalaxyGridHandle, {
  allSystems:         StarSystem[];
  systemById:         Map<string, StarSystem>;
  sectors:            GalacticSector[];
  currentSystemId:    string;
  visitedSystems:     Record<string, boolean>;
  filters:            MapFilters;
  searchQuery:        string;
  onSystemClick:      (id: string) => void;
  selectedId:         string | null;
  jumpRangeLY:        number;
  jumpDepth:          number;
  overlay:            OverlayMode;
  fleetShips:         ShipInstance[];
  playerFleets:       PlayerFleet[];
  activeRoute:        ActiveRoute | null;
  warpState:          WarpState | null;
  warpFromSystem:     StarSystem | null;
  warpToSystem:       StarSystem | null;
  tradeLanes?:        TradeLane[];
  lensPaint?:         Map<string, LensPaint> | null;
  leadMarkers?:       LeadMarker[];
  /** <summary>Systems to ring and name while the player hovers something about them; an arrow points to any that are out of view.</summary> */
  highlight?:         MapHighlight | null;
  jobLabels?:         JobLabel[];
  operations?:        Map<string, SystemOperations> | null;
  /** <summary>How much of each system being scanned is done, 0 to 1.</summary> */
  scans?:             ReadonlyMap<string, number>;
  marketEvents?:      MarketEventMark[];
  eventLink?:         MarketEventLinkLine | null;
  convoys?:           NpcLaneLine[];
  /** <summary>True while the lens colours by NPC trade, which draws the busiest NPC routes in full and the rest faintly.</summary> */
  npcLens?:           boolean;
  forecasts?:         MarketEventForecast[];
  onHoverChange?:     (hover: HoverPreview | null) => void;
  onSystemContextMenu?: (id: string, x: number, y: number) => void;
  onLeadClick?:       (systemId: string) => void;
  onEventClick?:      (eventId: string) => void;
  /** <summary>Called with the owner of an NPC convoy the player clicks.</summary> */
  onShipClick?:       (corpId: string) => void;
  onOpenSystem?:      (systemId: string | null) => void;
  /** <summary>Called when the camera is close enough for a system to take over.</summary> */
  onCrossIn?:         (systemId: string) => void;
}>(function GalaxyGridView({
  allSystems,
  systemById,
  sectors: _sectors,
  currentSystemId,
  visitedSystems,
  filters,
  searchQuery,
  onSystemClick,
  selectedId,
  jumpRangeLY,
  jumpDepth,
  overlay,
  fleetShips,
  playerFleets,
  activeRoute,
  warpState,
  warpFromSystem,
  warpToSystem,
  tradeLanes = NO_LANES,
  lensPaint = null,
  leadMarkers = NO_MARKERS,
  highlight = null,
  jobLabels = NO_JOB_LABELS,
  operations = null,
  scans = NO_SCANS,
  marketEvents = NO_EVENTS,
  eventLink = null,
  convoys = NO_CONVOYS,
  npcLens = false,
  forecasts = NO_FORECASTS,
  onHoverChange,
  onSystemContextMenu,
  onLeadClick,
  onEventClick,
  onShipClick,
  onOpenSystem,
  onCrossIn,
}, ref) {
  void _sectors;
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cam        = useRef({ ...CAM3_DEFAULT });
  const camAnim    = useRef<{ from: typeof CAM3_DEFAULT; to: typeof CAM3_DEFAULT; startTime: number; duration: number; dive?: 'in' | 'out'; zoomed?: boolean } | null>(null);
  const zoomGoal   = useRef<(ZoomGoal & { at: number }) | null>(null);
  const openTarget = useRef<string | null>(null);
  const crossing   = useRef(false);
  const drag       = useRef({ active: false, btn: 0, sx: 0, sy: 0, moved: false });
  const pointerGesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    moved: boolean;
    lastTapPointerId: number | null;
    lastCenter: { x: number; y: number } | null;
    lastDistance: number | null;
    pressTimer: number | null;
    pressFired: boolean;
  }>({
    pointers: new Map(),
    moved: false,
    lastTapPointerId: null,
    lastCenter: null,
    lastDistance: null,
    pressTimer: null,
    pressFired: false,
  });
  const leadHits   = useRef<Array<{ systemId: string; x: number; y: number; r: number }>>([]);
  const eventHits  = useRef<Array<{ eventId: string; x: number; y: number; r: number }>>([]);
  const actionsRef = useRef({ onSystemContextMenu, onLeadClick, onEventClick, onShipClick, onOpenSystem, onCrossIn });
  actionsRef.current = { onSystemContextMenu, onLeadClick, onEventClick, onShipClick, onOpenSystem, onCrossIn };
  const hovId      = useRef<string | null>(null);
  const mousePos   = useRef<{ x: number; y: number } | null>(null);
  const rafId      = useRef(0);
  const redrawTimeoutId = useRef<number | null>(null);
  const projCache  = useRef<Array<{ id: string; sx: number; sy: number; depth: number; r: number }>>([]);
  const crossingCache = useRef<Array<{ key: string; fromId: string; toId: string; gate: boolean; ax: number; ay: number; bx: number; by: number }>>([]);
  const hovCrossing = useRef<string | null>(null);
  const shipHits = useRef<ShipHit[]>([]);
  const hovShip = useRef<string | null>(null);
  const npcMemory = useRef(newNpcLayerMemory());
  const territoryView = useRef<TerritoryView>({ key: '', plane: null, shapes: [] });
  const hovRegion = useRef(-1);
  const eventPulseStart = useRef(new Map<string, number>());
  const jumpReach  = useRef<Set<string>>(new Set());
  const hoverPreviewRef = useRef<HoverPreview | null>(null);
  const scheduleRedrawRef = useRef<(delayMs?: number) => void>(() => undefined);
  const linkSystemRef = useRef<(width: number, height: number) => boolean>(() => false);

  // Props ref — lets the RAF callback always see latest values without re-creating draw
  const highlightSeen = useRef({ ids: '', since: 0 });
  const propsRef = useRef({
    highlight,
    allSystems, systemById, currentSystemId, visitedSystems,
    filters, searchQuery, selectedId, jumpRangeLY, jumpDepth,
    overlay, fleetShips, playerFleets, activeRoute,
    warpState, warpFromSystem, warpToSystem, onHoverChange, tradeLanes, lensPaint, leadMarkers, jobLabels, operations, scans, marketEvents, eventLink, convoys, npcLens, forecasts,
  });
  if (highlightSeen.current.ids !== (highlight?.systemIds.join('|') ?? '')) {
    highlightSeen.current = { ids: highlight?.systemIds.join('|') ?? '', since: performance.now() };
  }
  propsRef.current = {
    highlight,
    allSystems, systemById, currentSystemId, visitedSystems,
    filters, searchQuery, selectedId, jumpRangeLY, jumpDepth,
    overlay, fleetShips, playerFleets, activeRoute,
    warpState, warpFromSystem, warpToSystem, onHoverChange, tradeLanes, lensPaint, leadMarkers, jobLabels, operations, scans, marketEvents, eventLink, convoys, npcLens, forecasts,
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || zoomLink.covered) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let nextDrawDelayMs: number | null = null;

    const requestNextDraw = (delayMs = 0) => {
      if (nextDrawDelayMs === null) {
        nextDrawDelayMs = delayMs;
        return;
      }
      nextDrawDelayMs = Math.min(nextDrawDelayMs, delayMs);
    };

    // Camera fly-to animation (smooth cubic ease-out lerp)
    const anim = camAnim.current;
    if (anim) {
      const t = Math.min(1, (performance.now() - anim.startTime) / anim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      cam.current = anim.dive ? flightCamera(anim.from, anim.to, t, anim.dive) : {
        theta: anim.from.theta + (anim.to.theta - anim.from.theta) * ease,
        phi:   anim.from.phi   + (anim.to.phi   - anim.from.phi)   * ease,
        dist:  anim.zoomed ? cam.current.dist : anim.from.dist  + (anim.to.dist  - anim.from.dist)  * ease,
        tx:    anim.from.tx    + (anim.to.tx    - anim.from.tx)    * ease,
        ty:    anim.from.ty    + (anim.to.ty    - anim.from.ty)    * ease,
        tz:    anim.from.tz    + (anim.to.tz    - anim.from.tz)    * ease,
      };
      if (t < 1) requestNextDraw(0);
      else { cam.current = { ...anim.to, dist: anim.zoomed ? cam.current.dist : anim.to.dist }; camAnim.current = null; }
      if (!anim.zoomed) zoomGoal.current = null;
    }
    const goal = zoomGoal.current;
    if (goal) {
      const at = performance.now();
      const eased = easeZoom(cam.current, camAnim.current ? { ...goal, anchor: null } : goal, calm() ? Infinity : Math.min(0.05, (at - goal.at) / 1000));
      cam.current = eased.camera;
      goal.at = at;
      if (eased.done) zoomGoal.current = null;
      else requestNextDraw(0);
    }

    const dpr = window.devicePixelRatio || 1;
    const W   = canvas.width  / dpr;
    const H   = canvas.height / dpr;
    if (linkSystemRef.current(W, H)) requestNextDraw(0);
    const {
      highlight,
      allSystems, systemById, currentSystemId, visitedSystems,
      filters, searchQuery, selectedId, jumpRangeLY, jumpDepth,
      overlay, fleetShips, playerFleets, activeRoute,
      warpState, warpFromSystem, warpToSystem, onHoverChange, tradeLanes, lensPaint, leadMarkers, jobLabels, operations, scans, marketEvents, eventLink, convoys, npcLens, forecasts,
    } = propsRef.current;

    const c = cam.current;
    const { project, rX, rZ, uX, uY, uZ } = buildCam3(
      c.theta, c.phi, c.dist, c.tx, c.ty, c.tz, W, H,
    );

    paintBackdrop(ctx, allSystems, project, W, H, dpr);

    ctx.save();
    ctx.scale(dpr, dpr);

    if (filters.showMarketEvents && forecasts.length > 0) {
      ctx.save();
      ctx.setLineDash(FORECAST_DASH);
      ctx.lineWidth = 1.2;
      for (const forecast of forecasts) {
        const wy = (forecast.z - 0.5) * G3_Y;
        const cx = (forecast.x - 0.5) * G3_XZ;
        const cz = (forecast.y - 0.5) * G3_XZ;
        const worldRadius = forecast.radius * G3_XZ;
        const rim: Array<{ sx: number; sy: number }> = [];
        for (let i = 0; i < EVENT_RIM_POINTS; i++) {
          const angle = (i / EVENT_RIM_POINTS) * Math.PI * 2;
          const point = project(cx + Math.cos(angle) * worldRadius, wy, cz + Math.sin(angle) * worldRadius);
          if (point) rim.push(point);
        }
        if (rim.length < EVENT_RIM_POINTS) continue;
        ctx.strokeStyle = `rgba(${EVENT_COLOR[forecast.kind]},${FORECAST_ALPHA})`;
        ctx.beginPath();
        rim.forEach((point, index) => (index === 0 ? ctx.moveTo(point.sx, point.sy) : ctx.lineTo(point.sx, point.sy)));
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }

    eventHits.current = [];
    if (filters.showMarketEvents) {
      const nowPerf = performance.now();
      for (const mark of marketEvents) {
        const wy = (mark.z - 0.5) * G3_Y;
        const cx = (mark.x - 0.5) * G3_XZ;
        const cz = (mark.y - 0.5) * G3_XZ;
        const center = project(cx, wy, cz);
        if (!center) continue;
        const worldRadius = mark.radius * G3_XZ;
        const rim: Array<{ sx: number; sy: number }> = [];
        for (let i = 0; i < EVENT_RIM_POINTS; i++) {
          const angle = (i / EVENT_RIM_POINTS) * Math.PI * 2;
          const point = project(cx + Math.cos(angle) * worldRadius, wy, cz + Math.sin(angle) * worldRadius);
          if (point) rim.push(point);
        }
        const whole = rim.length === EVENT_RIM_POINTS;
        let extent = 0;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const point of rim) {
          extent = Math.max(extent, Math.hypot(point.sx - center.sx, point.sy - center.sy));
          minX = Math.min(minX, point.sx); maxX = Math.max(maxX, point.sx);
          minY = Math.min(minY, point.sy); maxY = Math.max(maxY, point.sy);
        }
        if (whole && (maxX < 0 || minX > W || maxY < 0 || minY > H || extent < 2)) continue;
        const rgb = mark.known ? EVENT_COLOR[mark.kind] : EVENT_RUMOR_COLOR;
        const felt = 0.35 + 0.65 * mark.intensity;
        const closeFade = Math.max(EVENT_CLOSE_MIN_FILL, Math.min(1, 1.2 - extent / (EVENT_CLOSE_FADE * Math.min(W, H))));
        if (whole) {
        ctx.beginPath();
        rim.forEach((point, index) => (index === 0 ? ctx.moveTo(point.sx, point.sy) : ctx.lineTo(point.sx, point.sy)));
        ctx.closePath();
        if (mark.known && !lensPaint) {
          const fill = ctx.createRadialGradient(center.sx, center.sy, 0, center.sx, center.sy, extent);
          fill.addColorStop(0, `rgba(${rgb},${(EVENT_FILL_ALPHA * felt * closeFade).toFixed(3)})`);
          fill.addColorStop(0.7, `rgba(${rgb},${(EVENT_FILL_ALPHA * felt * closeFade * 0.45).toFixed(3)})`);
          fill.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = fill;
          ctx.fill();
        }
        ctx.setLineDash(mark.known ? [] : [5, 5]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${rgb},${((lensPaint ? EVENT_LENS_EDGE_ALPHA : EVENT_EDGE_ALPHA) * felt).toFixed(3)})`;
        ctx.stroke();
        ctx.setLineDash([]);
        }

        if (mark.known && Date.now() - mark.startMs < EVENT_NEW_WINDOW_MS && !eventPulseStart.current.has(mark.id)) {
          eventPulseStart.current.set(mark.id, nowPerf);
        }
        const pulseStart = eventPulseStart.current.get(mark.id);
        if (pulseStart !== undefined && nowPerf - pulseStart < EVENT_PULSE_MS) {
          const t = (nowPerf - pulseStart) / EVENT_PULSE_MS;
          ctx.beginPath();
          ctx.arc(center.sx, center.sy, 8 + extent * t, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${rgb},${(0.55 * (1 - t)).toFixed(3)})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          requestNextDraw(0);
        }

        const badge = EVENT_BADGE_RADIUS;
        if (mark.known) eventHits.current.push({ eventId: mark.id, x: center.sx, y: center.sy - EVENT_BADGE_LIFT, r: badge + EVENT_HIT_PAD_PX });
        ctx.beginPath();
        ctx.arc(center.sx, center.sy - EVENT_BADGE_LIFT, badge, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(8,12,24,0.82)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${rgb},0.75)`;
        ctx.stroke();
        ctx.fillStyle = `rgba(${rgb},0.95)`;
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(mark.known ? EVENT_GLYPH[mark.kind] : '?', center.sx, center.sy - EVENT_BADGE_LIFT + 0.5);
      }

      const linkFrom = eventLink ? systemById.get(eventLink.fromId) : undefined;
      const linkTo = eventLink ? systemById.get(eventLink.toId) : undefined;
      const a = linkFrom ? project(...sysToWorld(linkFrom)) : null;
      const b = linkTo ? project(...sysToWorld(linkTo)) : null;
      if (eventLink && a && b) {
        const rgb = EVENT_COLOR[eventLink.kind];
        ctx.save();
        ctx.strokeStyle = EVENT_LINK_OUTLINE;
        ctx.lineWidth = EVENT_LINK_OUTLINE_WIDTH;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
        ctx.strokeStyle = `rgba(${rgb},${EVENT_LINK_ALPHA})`;
        ctx.fillStyle = `rgba(${rgb},${EVENT_LINK_ALPHA})`;
        ctx.lineWidth = EVENT_LINK_WIDTH;
        ctx.setLineDash(EVENT_LINK_DASH);
        ctx.lineDashOffset = -(nowPerf / 60) % 10;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
        ctx.setLineDash([]);
        const angle = Math.atan2(b.sy - a.sy, b.sx - a.sx);
        const tipX = b.sx - Math.cos(angle) * 6;
        const tipY = b.sy - Math.sin(angle) * 6;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - Math.cos(angle - 0.45) * EVENT_LINK_ARROW, tipY - Math.sin(angle - 0.45) * EVENT_LINK_ARROW);
        ctx.lineTo(tipX - Math.cos(angle + 0.45) * EVENT_LINK_ARROW, tipY - Math.sin(angle + 0.45) * EVENT_LINK_ARROW);
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(a.sx, a.sy, 4, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        requestNextDraw(MAP_WARP_REDRAW_MS);
      }
    }

    const nextCrossings: typeof crossingCache.current = [];
    const lensDim = lensPaint ? TERRITORY_LENS_DIM : 1;
    const fillFade = clamp((c.dist - TERRITORY_FILL_FADE_NEAR) / (TERRITORY_FILL_FADE_FAR - TERRITORY_FILL_FADE_NEAR), 0, 1) * lensDim;
    const edgeFade = clamp((c.dist - TERRITORY_EDGE_FADE_NEAR) / (TERRITORY_EDGE_FADE_FAR - TERRITORY_EDGE_FADE_NEAR), 0, 1) * lensDim;
    const tiltFade = clamp((Math.abs(Math.cos(c.phi)) - TERRITORY_TILT_FADE_NEAR) / (TERRITORY_TILT_FADE_FAR - TERRITORY_TILT_FADE_NEAR), 0, 1);
    if (filters.showTerritories && edgeFade * tiltFade > 0.01) {
      const view = territoryView.current;
      if (!view.plane || view.plane.systems !== allSystems) {
        view.plane = buildTerritoryPlane(allSystems);
        view.key = '';
      }
      const plane = view.plane;
      const viewKey = `${c.theta},${c.phi},${c.dist},${c.tx},${c.ty},${c.tz},${W},${H}`;
      if (view.key !== viewKey) {
        view.shapes = projectTerritory(plane, project);
        view.key = viewKey;
      }
      ctx.save();
      ctx.lineJoin = 'round';
      view.shapes.forEach((shape, slot) => {
        if (!shape) return;
        const lit = slot === hovRegion.current;
        const [r, g, b] = plane.colors[slot];
        const fillAlpha = (lit ? TERRITORY_HOT_FILL_ALPHA : TERRITORY_FILL_ALPHA) * (lit ? Math.max(fillFade, edgeFade) : fillFade) * tiltFade;
        if (fillAlpha > 0.002) {
          ctx.fillStyle = `rgba(${r},${g},${b},${fillAlpha.toFixed(3)})`;
          ctx.fill(shape.fill, 'evenodd');
        }
        ctx.strokeStyle = `rgba(${r},${g},${b},${((lit ? TERRITORY_HOT_RIM_ALPHA : TERRITORY_RIM_ALPHA) * edgeFade * tiltFade).toFixed(3)})`;
        ctx.lineWidth = lit ? TERRITORY_HOT_EDGE_PX : TERRITORY_EDGE_PX;
        ctx.stroke(shape.edge);
      });
      ctx.restore();
    }
    if (filters.showRegions) {
      const overlayData = regionOverlay(allSystems);
      for (const crossing of overlayData.crossings) {
        const pa = project(crossing.a[0], crossing.a[1], crossing.a[2]);
        const pb = project(crossing.b[0], crossing.b[1], crossing.b[2]);
        if (!pa || !pb) continue;
        if (Math.max(pa.sx, pb.sx) < 0 || Math.min(pa.sx, pb.sx) > W || Math.max(pa.sy, pb.sy) < 0 || Math.min(pa.sy, pb.sy) > H) continue;
        const gate = crossing.kind === 'gate';
        const key = `${crossing.fromId}|${crossing.toId}`;
        const hovered = hovCrossing.current === key;
        nextCrossings.push({ key, fromId: crossing.fromId, toId: crossing.toId, gate, ax: pa.sx, ay: pa.sy, bx: pb.sx, by: pb.sy });
        ctx.strokeStyle = gate ? `rgba(${CROSSING_GATE_RGB},${hovered ? 1 : 0.8})` : `rgba(${CROSSING_CORRIDOR_RGB},${hovered ? 0.95 : 0.45})`;
        ctx.lineWidth = (gate ? 2 : 1.2) + (hovered ? 1.5 : 0);
        ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        if (gate) {
          const mx = (pa.sx + pb.sx) / 2, my = (pa.sy + pb.sy) / 2;
          ctx.fillStyle = `rgba(${CROSSING_GATE_RGB},0.95)`;
          ctx.beginPath();
          ctx.moveTo(mx, my - CROSSING_GATE_PX); ctx.lineTo(mx + CROSSING_GATE_PX, my); ctx.lineTo(mx, my + CROSSING_GATE_PX); ctx.lineTo(mx - CROSSING_GATE_PX, my);
          ctx.closePath(); ctx.fill();
        }
      }
      const labelFade = clamp((c.dist - REGION_LABEL_FADE_NEAR) / (REGION_LABEL_FADE_FAR - REGION_LABEL_FADE_NEAR), 0, 1);
      const hotRegionIndex = hovRegion.current >= 0 ? regionTerritories(allSystems)[hovRegion.current]?.index ?? -1 : -1;
      if (labelFade > 0.01 || hotRegionIndex >= 0) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const placed: Array<[number, number, number, number]> = [];
        const ordered = [...overlayData.labels].sort((a, b) => Number(b.index === hotRegionIndex) - Number(a.index === hotRegionIndex) || b.systemCount - a.systemCount);
        for (const label of ordered) {
          const hot = label.index === hotRegionIndex;
          const labelAlpha = hot ? REGION_LABEL_HOT_ALPHA : labelFade * REGION_LABEL_ALPHA;
          if (labelAlpha <= 0.01) continue;
          const p = project(label.wx, label.wy, label.wz);
          if (!p || p.sx < -200 || p.sx > W + 200 || p.sy < -40 || p.sy > H + 40) continue;
          const size = REGION_LABEL_MIN_PX + Math.min(REGION_LABEL_GROW_PX, label.systemCount / REGION_LABEL_SYSTEMS_PER_PX);
          ctx.font = `600 ${size.toFixed(1)}px ui-sans-serif, system-ui, sans-serif`;
          const text = label.name.toUpperCase().split('').join('\u200A');
          const halfW = ctx.measureText(text).width / 2 + REGION_LABEL_GAP_PX;
          const halfH = size / 2 + REGION_LABEL_GAP_PX;
          const box: [number, number, number, number] = [p.sx - halfW, p.sy - halfH, p.sx + halfW, p.sy + halfH];
          if (placed.some(other => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
          placed.push(box);
          ctx.fillStyle = hot ? `rgb(${liftRgb(regionHex(label.factionId), REGION_LABEL_HOT_LIFT).join(',')})` : regionHex(label.factionId);
          ctx.globalAlpha = Math.min(1, labelAlpha * REGION_LABEL_OUTLINE_BOOST);
          ctx.lineJoin = 'round';
          ctx.lineWidth = hot ? REGION_LABEL_HOT_OUTLINE_PX : REGION_LABEL_OUTLINE_PX;
          ctx.strokeStyle = REGION_LABEL_OUTLINE;
          ctx.strokeText(text, p.sx, p.sy);
          ctx.globalAlpha = Math.min(1, labelAlpha * REGION_LABEL_FILL_BOOST);
          ctx.fillText(text, p.sx, p.sy);
          ctx.globalAlpha = 1;
        }
      }
    }

    crossingCache.current = nextCrossings;
    // ── 3. Procedural background stars (sorted far→near) ──────────────────

    // ── 4. Game star systems ───────────────────────────────────────────────
    const filterFn   = makeSystemFilter(filters, searchQuery, visitedSystems, operations);
    const fleetBySys = new Map<string, number>();
    for (const ship of fleetShips) {
      fleetBySys.set(ship.systemId, (fleetBySys.get(ship.systemId) ?? 0) + 1);
    }
    const routeSet = new Set(activeRoute?.path ?? []);

    interface SysEntry { sys: StarSystem; sx: number; sy: number; depth: number; scale: number; world: [number, number, number]; }
    const entries: SysEntry[] = [];
    const newProjCache: Array<{ id: string; sx: number; sy: number; depth: number; r: number }> = [];

    for (const sys of allSystems) {
      if (!filterFn(sys)) continue;
      const [wx, wy, wz] = sysToWorld(sys);
      const p = project(wx, wy, wz);
      if (!p || p.sx < -80 || p.sx > W + 80 || p.sy < -80 || p.sy > H + 80) continue;
      entries.push({ sys, sx: p.sx, sy: p.sy, depth: p.depth, scale: p.scale, world: [wx, wy, wz] });
      newProjCache.push({ id: sys.id, sx: p.sx, sy: p.sy, depth: p.depth, r: orbRadius(sys, p.scale) });
    }
    projCache.current = newProjCache;
    entries.sort((a, b) => b.depth - a.depth);  // far → near, near renders on top

    // ── 4b. Fleet order route lines ────────────────────────────────────────
    // Each ship's planned autonomous route is a faint dashed polyline; the
    // destination system gets a glowing ring in the matching colour.
    {
      const ORDER_COLOURS = ['#a78bfa', '#fb923c', '#34d399', '#f472b6', '#60a5fa', '#fbbf24'];
      fleetShips.forEach((ship, ci) => {
        if (!ship.fleetOrder || ship.fleetOrder.route.length < 2) return;
        const route = ship.fleetOrder.route;
        const oc = ORDER_COLOURS[ci % ORDER_COLOURS.length];
        ctx.save();
        ctx.strokeStyle = oc + '88';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        for (let i = 0; i < route.length - 1; i++) {
          const sa = systemById.get(route[i]);
          const sb = systemById.get(route[i + 1]);
          if (!sa || !sb) continue;
          const pa = project(...sysToWorld(sa));
          const pb = project(...sysToWorld(sb));
          if (!pa || !pb) continue;
          ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        }
        // Destination ring
        const destSys = systemById.get(ship.fleetOrder.destinationSystemId);
        if (destSys) {
          const pd = project(...sysToWorld(destSys));
          if (pd) {
            ctx.setLineDash([]);
            ctx.strokeStyle = oc; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.arc(pd.sx, pd.sy, 8, 0, Math.PI * 2); ctx.stroke();
          }
        }
        ctx.restore();
      });
    }

    if (tradeLanes.length > 0) {
      const strong = overlay === 'trade';
      ctx.save();
      ctx.lineCap = 'round';
      for (const lane of tradeLanes) {
        ctx.setLineDash(lane.enabled ? [] : [5, 4]);
        const rgb = lane.health === 'losing' ? '251,113,133' : lane.health === 'thin' ? '251,191,36' : '52,211,153';
        ctx.strokeStyle = lane.enabled
          ? `rgba(${rgb},${strong ? 0.85 : 0.5})`
          : lane.health === 'losing' ? 'rgba(251,113,133,0.4)' : 'rgba(148,163,184,0.45)';
        ctx.lineWidth = strong ? 2.2 : 1.6;
        for (let i = 0; i < lane.path.length - 1; i++) {
          const sa = systemById.get(lane.path[i]);
          const sb = systemById.get(lane.path[i + 1]);
          if (!sa || !sb) continue;
          const pa = project(...sysToWorld(sa));
          const pb = project(...sysToWorld(sb));
          if (!pa || !pb) continue;
          ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        }
      }
      ctx.restore();
    }

    let npcLabels: NpcRouteLabel[] = [];
    shipHits.current = [];
    if (filters.showConvoys && convoys.length > 0) {
      const focusId = [hovId.current, selectedId].find(id => id && (id === currentSystemId || visitedSystems[id])) ?? null;
      const layer = drawNpcRoutes(ctx, { lines: convoys, systemById, project, focusId, lens: npcLens, hoverKey: hovShip.current, target: { x: c.tx, z: c.tz }, nowMs: Date.now() }, npcMemory.current);
      npcLabels = layer.labels;
      shipHits.current = layer.hits;
      if (layer.hits.length > 0) requestNextDraw(MAP_TRANSIT_REDRAW_MS);
    }

    const selectedSystem = selectedId ? systemById.get(selectedId) : undefined;
    jumpReach.current = new Set();
    if (selectedSystem && filters.showJumpLines) {
      const graph = jumpGraph(allSystems, jumpRangeLY / GALAXY_WIDTH_LY);
      const index = graph.indexById.get(selectedSystem.id);
      if (index !== undefined) {
        const projected = new Map<number, { sx: number; sy: number } | null>();
        const at = (i: number) => {
          if (!projected.has(i)) {
            const [wx, wy, wz] = sysToWorld(graph.systems[i]);
            projected.set(i, project(wx, wy, wz));
          }
          return projected.get(i) ?? null;
        };
        const ringOf = new Map<number, number>([[index, 0]]);
        const parentOf = new Map<number, number>();
        let frontier = [index];
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = LANE_COLOR;
        ctx.lineWidth = LANE_WIDTH;
        for (let ring = 1; ring <= jumpDepth && frontier.length > 0; ring++) {
          const next: number[] = [];
          ctx.globalAlpha = LANE_ALPHA * LANE_RING_FADE ** (ring - 1);
          ctx.beginPath();
          for (const from of frontier) {
            const start = at(from);
            for (const to of graph.neighbours[from]) {
              const known = ringOf.get(to);
              if (known !== undefined && known < ring) continue;
              if (!filterFn(graph.systems[to])) continue;
              if (known === undefined) {
                ringOf.set(to, ring);
                parentOf.set(to, from);
                next.push(to);
              }
              const end = at(to);
              if (!start || !end) continue;
              ctx.moveTo(start.sx, start.sy);
              ctx.lineTo(end.sx, end.sy);
            }
          }
          ctx.stroke();
          frontier = next;
        }
        for (const reached of parentOf.keys()) jumpReach.current.add(graph.systems[reached].id);
        const hovered = hovId.current ? graph.indexById.get(hovId.current) : undefined;
        if (hovered !== undefined && hovered !== index && parentOf.has(hovered)) {
          ctx.setLineDash([]);
          ctx.globalAlpha = LANE_PATH_ALPHA;
          ctx.lineWidth = LANE_PATH_WIDTH;
          ctx.beginPath();
          let step = hovered;
          let parent = parentOf.get(step);
          while (parent !== undefined) {
            const a = at(step);
            const b = at(parent);
            if (a && b) {
              ctx.moveTo(a.sx, a.sy);
              ctx.lineTo(b.sx, b.sy);
            }
            step = parent;
            parent = parentOf.get(step);
          }
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    if (lensPaint) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const { sys, sx, sy, scale } of entries) {
        const paint = lensPaint.get(sys.id);
        if (!paint || paint.dim || paint.glow < 0.05) continue;
        const heatR = Math.min(LENS_HEAT_MAX_PX, (LENS_HEAT_BASE_LY + LENS_HEAT_SPAN_LY * paint.glow) * scale);
        if (heatR < 2) continue;
        ctx.globalAlpha = Math.min(1, paint.glow);
        ctx.drawImage(heatSprite(paint.color), sx - heatR, sy - heatR, heatR * 2, heatR * 2);
      }
      ctx.restore();

      ctx.save();
      ctx.lineCap = 'butt';
      const columns = new Map<string, number[]>();
      for (const { sys, sx, sy, world } of entries) {
        const paint = lensPaint.get(sys.id);
        if (!paint || paint.dim || paint.glow < LENS_COLUMN_MIN_GLOW) continue;
        const top = project(world[0], world[1] + LENS_COLUMN_LY * paint.glow, world[2]);
        if (!top) continue;
        const width = Math.round(Math.max(1, Math.min(3, top.scale * 0.025)));
        const key = `${paint.color}|${width}`;
        let batch = columns.get(key);
        if (!batch) { batch = []; columns.set(key, batch); }
        batch.push(sx, sy, top.sx, top.sy, Math.max(1.2, Math.min(3, top.scale * 0.03)));
      }
      for (const [key, batch] of columns) {
        const [color, width] = key.split('|');
        ctx.strokeStyle = color;
        ctx.lineWidth = Number(width);
        LENS_COLUMN_BANDS.forEach((alpha, band) => {
          const from = band / LENS_COLUMN_BANDS.length, to = (band + 1) / LENS_COLUMN_BANDS.length;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          for (let i = 0; i < batch.length; i += 5) {
            const dx = batch[i + 2] - batch[i], dy = batch[i + 3] - batch[i + 1];
            ctx.moveTo(batch[i] + dx * from, batch[i + 1] + dy * from);
            ctx.lineTo(batch[i] + dx * to, batch[i + 1] + dy * to);
          }
          ctx.stroke();
        });
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < batch.length; i += 5) {
          ctx.moveTo(batch[i + 2] + batch[i + 4], batch[i + 3]);
          ctx.arc(batch[i + 2], batch[i + 3], batch[i + 4], 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    const labelIds = new Set<string>();
    const chartedEntries = entries.filter(entry => entry.sys.id === currentSystemId || visitedSystems[entry.sys.id]);
    for (let i = Math.max(0, chartedEntries.length - LABEL_BUDGET); i < chartedEntries.length; i++) labelIds.add(chartedEntries[i].sys.id);
    if (selectedId) labelIds.add(selectedId);
    if (currentSystemId) labelIds.add(currentSystemId);
    if (hovId.current) labelIds.add(hovId.current);
    for (const id of routeSet) labelIds.add(id);
    const labelAllowed = (id: string) => labelIds.has(id);

    const labelZoomFade = clamp01((720 - c.dist) / 420);
    const declutterStrength = clamp01((c.dist - 320) / 220);
    const drawnLabelBounds: Array<{ left: number; top: number; right: number; bottom: number }> = [];

    const namePlace = (entry: SysEntry) => {
      const { sys, sx, sy, scale } = entry;
      const fs = Math.round(Math.max(8, Math.min(11, 7.2 + scale * 0.07)));
      return { text: visitedSystems[sys.id] || sys.id === currentSystemId ? sys.name : UNCHARTED_SYSTEM_NAME, fs, y: sy - orbRadius(sys, scale) - 5, x: sx };
    };
    const isKeyLabel = (id: string) => id === selectedId || id === currentSystemId || id === hovId.current || routeSet.has(id);
    const shownNames = new Set<string>();
    if (filters.showLabels) {
      const rank = (id: string) => (id === selectedId ? 6 : id === currentSystemId ? 5 : id === hovId.current ? 4 : routeSet.has(id) ? 3 : operations?.has(id) || fleetBySys.has(id) ? 2 : visitedSystems[id] ? 1 : 0);
      const ranked = entries
        .filter(entry => labelAllowed(entry.sys.id) && (isKeyLabel(entry.sys.id) || !lensPaint?.get(entry.sys.id)?.dim))
        .map(entry => ({ entry, rank: rank(entry.sys.id), size: marketSizeOf(entry.sys) }))
        .sort((a, b) => b.rank - a.rank || b.size - a.size || (a.entry.sys.id < b.entry.sys.id ? -1 : 1));
      const padX = 2 + declutterStrength * 14;
      const padY = 1 + declutterStrength * 8;
      for (const { entry } of ranked) {
        const place = namePlace(entry);
        const key = isKeyLabel(entry.sys.id);
        ctx.font = `${entry.sys.id === currentSystemId || entry.sys.id === selectedId ? 'bold ' : ''}${place.fs}px monospace`;
        const half = ctx.measureText(place.text).width / 2;
        const bounds = { left: place.x - half - padX, right: place.x + half + padX, top: place.y - place.fs - padY, bottom: place.y + padY };
        if (!key && drawnLabelBounds.some(other => boundsOverlap(bounds, other))) continue;
        drawnLabelBounds.push(bounds);
        shownNames.add(entry.sys.id);
      }
    }

    const detailed: SysEntry[] = [];
    for (const entry of entries) {
      const { sys, sx, sy, scale } = entry;
      const plain = !visitedSystems[sys.id]
        && !labelAllowed(sys.id)
        && sys.id !== selectedId && sys.id !== currentSystemId && sys.id !== hovId.current
        && !routeSet.has(sys.id) && !fleetBySys.has(sys.id);
      if (!plain) { detailed.push(entry); continue; }
      const baseR = orbRadius(sys, scale);
      const paint = lensPaint?.get(sys.id);
      if (paint) {
        const glowRatio = paint.dim ? 3.8 : 3.8 + (Math.round(paint.glow * LENS_GLOW_STEPS) / LENS_GLOW_STEPS) * 2.2;
        const glowR = baseR * glowRatio;
        ctx.globalAlpha = paint.dim ? (paint.unknown ? 0.22 : 0.1) : 1;
        ctx.drawImage(plainStarSprite(paint.color, glowRatio), sx - glowR, sy - glowR, glowR * 2, glowR * 2);
        continue;
      }
      const col = STAR_COL[sys.starType] ?? '#fff4e8';
      const glowR = baseR * 3.8;
      ctx.globalAlpha = 0.18;
      ctx.drawImage(plainStarSprite(col), sx - glowR, sy - glowR, glowR * 2, glowR * 2);
    }
    ctx.globalAlpha = 1;

    for (const { sys, sx, sy, scale } of detailed) {
      const isVisited  = !!visitedSystems[sys.id];
      const isHovered  = hovId.current === sys.id;
      const isSelected = sys.id === selectedId;
      const isCurrent  = sys.id === currentSystemId;
      const isOnRoute  = routeSet.has(sys.id);
      const fleetN    = fleetBySys.get(sys.id) ?? 0;
      const col       = STAR_COL[sys.starType] ?? '#fff4e8';

      const paint     = lensPaint?.get(sys.id);
      const isKey     = isCurrent || isSelected || isOnRoute || isHovered;
      const masterAlpha = paint
        ? (paint.dim ? (isKey ? 0.55 : paint.unknown ? 0.22 : 0.1) : 1.0)
        : (isVisited ? 1.0 : 0.18);

      ctx.save();
      ctx.globalAlpha = masterAlpha;

      const baseR = orbRadius(sys, scale);
      const glowR = baseR * (paint && !paint.dim ? 3.8 + paint.glow * 2.2 : 3.8);

      // Faction overlay: tint star glow with faction color when in faction mode
      const factionCol = (overlay === 'faction' && sys.factionId && (isVisited || isCurrent))
        ? FACTION_DEFINITIONS[sys.factionId]?.color ?? col
        : col;
      const starDisplayCol = paint ? paint.color : overlay === 'faction' ? factionCol : col;

      // Glow halo
      if (glowR >= 3) {
        ctx.drawImage(glowSprite(starDisplayCol), sx - glowR, sy - glowR, glowR * 2, glowR * 2);
      }

      // Route ring
      if (isOnRoute) {
        ctx.globalAlpha = masterAlpha * 0.9;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 5, 0, Math.PI * 2);
        ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.2; ctx.stroke();
      }

      // Current location double-ring
      if (isCurrent) {
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 9, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 4, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251,191,36,0.32)'; ctx.lineWidth = 3; ctx.stroke();
      }

      // Selected system ring (distinct from current)
      if (isSelected && !isCurrent) {
        ctx.globalAlpha = masterAlpha;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 10, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 15, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251,191,36,0.14)'; ctx.lineWidth = 2; ctx.stroke();
      }

      // Hover ring
      if (isHovered) {
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
      }

      // Core star dot + bright highlight
      ctx.globalAlpha = masterAlpha;
      ctx.drawImage(coreSprite(starDisplayCol), sx - baseR, sy - baseR, baseR * 2, baseR * 2);
      if (baseR >= COMPANION_MIN_ORB_PX) {
        const companions = starMultiplicity(sys) === 'trinary' ? 2 : starMultiplicity(sys) === 'binary' ? 1 : 0;
        const angle = companionAngle(sys);
        const companionR = baseR * COMPANION_SIZE;
        for (let index = 0; index < companions; index++) {
          const a = angle + index * Math.PI * 0.8;
          const cx = sx + Math.cos(a) * baseR * COMPANION_GAP;
          const cy = sy + Math.sin(a) * baseR * COMPANION_GAP;
          ctx.drawImage(coreSprite(starDisplayCol), cx - companionR, cy - companionR, companionR * 2, companionR * 2);
        }
      }

      // Station icon — small diamond below star for systems with a dockable station
      if (sys.stationId && isVisited && scale > 1.2) {
        const stCol = sys.factionId ? (FACTION_DEFINITIONS[sys.factionId]?.color ?? '#94a3b8') : '#94a3b8';
        ctx.globalAlpha = masterAlpha * 0.85;
        ctx.fillStyle = stCol;
        const iconSize = Math.max(2, baseR * 0.65);
        const ix = sx, iy = sy + baseR + iconSize + 2;
        ctx.save();
        ctx.translate(ix, iy); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-iconSize / 2, -iconSize / 2, iconSize, iconSize);
        ctx.restore();
      }

      if (isVisited && scale > 1.8) {
        const rc = overlay === 'faction' && sys.factionId
          ? FACTION_DEFINITIONS[sys.factionId]?.color ?? '#94a3b8'
          : sys.security === 'highsec' ? '#4ade80'
          : sys.security === 'lowsec'  ? '#fb923c' : '#f87171';
        ctx.globalAlpha = masterAlpha * 0.55;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = rc; ctx.lineWidth = 1; ctx.stroke();
      }

      // Resource overlay: belt dots
      if (overlay === 'resource' && isVisited) {
        const belts = sys.bodies.filter(b => b.type === 'asteroid-belt').length;
        for (let bi = 0; bi < Math.min(belts, 5); bi++) {
          ctx.globalAlpha = masterAlpha * 0.80;
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(sx + baseR + 3 + bi * 3.5, sy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Fleet badge
      if (fleetN > 0 && scale > 1.5) {
        ctx.globalAlpha = 1;
        const bx = sx + baseR + 2, by = sy - 10, bw = 16, bh = 10;
        ctx.fillStyle = 'rgba(34,211,238,0.15)';
        ctx.strokeStyle = 'rgba(34,211,238,0.5)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#22d3ee';
        ctx.font = '7px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(`${fleetN}▲`, bx + 2, by + bh / 2);
      }

      // System label — default-on for every visible system, with stronger treatment for active context.
      if (shownNames.has(sys.id)) {
        const isCriticalLabel = isSelected || isCurrent || isHovered || isOnRoute;
        const labelPriority = isSelected ? 1
          : isCurrent ? 0.96
          : isHovered ? 0.93
          : isOnRoute ? 0.84
          : isVisited ? 0.6
          : 0.52;
        const depthFade = clamp01((scale - 1.05) / 2.6);
        const labelVisibility = isCriticalLabel
          ? 1
          : 0.92;
        const declutterAlphaPenalty = isCriticalLabel ? 1 : 1 - declutterStrength * 0.22;
        const labelAlpha = labelVisibility * declutterAlphaPenalty * (isCriticalLabel
          ? Math.max(0.76, depthFade * 0.8 + labelZoomFade * 0.45) * labelPriority
          : Math.max(0.56, depthFade * 0.62 + labelZoomFade * 0.22) * labelPriority);
        const { text: labelText, fs, y: primaryY } = namePlace({ sys, sx, sy, scale, depth: 0, world: [0, 0, 0] });
        const showSecondary = (isVisited || isCurrent) && (isHovered || scale > SECURITY_TAG_SCALE);

        if (labelAlpha > 0.08) {
          ctx.font = `${isCurrent || isSelected ? 'bold ' : ''}${fs}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.globalAlpha = labelAlpha;
          ctx.fillStyle = isCurrent || isSelected
            ? '#fbbf24'
            : isOnRoute
              ? '#22d3ee'
              : isVisited
                ? '#cbd5e1'
                : '#94a3b8';
          ctx.fillText(labelText, sx, primaryY);

          if (showSecondary) {
            const sl = SPACE_SHORT[sys.security].toUpperCase();
            ctx.font = '7px monospace';
            ctx.globalAlpha = Math.min(labelAlpha * 0.76, 0.58);
            ctx.fillStyle = sys.security === 'highsec' ? '#4ade80'
              : sys.security === 'lowsec' ? '#fb923c'
              : '#f87171';
            ctx.fillText(`${sl}  ${sys.starType}`, sx, primaryY - fs - 1);
          }
        }
      }

      ctx.restore();
    }

    drawNpcLabels(ctx, npcLabels, drawnLabelBounds);

    // ── 4c. Animated fleet icons (per fleet group, following jump lines) ────
    // Each PlayerFleet with an active order is drawn as a color-coded arrow
    // lerping along the current leg of its route. Standalone ships (fleetId=null)
    // with solo orders are drawn with a distinct style.
    {
      const FLEET_COLOURS = ['#a78bfa', '#fb923c', '#34d399', '#f472b6', '#60a5fa'];
      const now = Date.now();
      let anyInTransit = false;

      // Draw fleet group icons
      playerFleets.forEach((fleet: PlayerFleet, fi: number) => {
        if (!fleet.fleetOrder) return;
        const { route, currentLeg, legDepartedAt } = fleet.fleetOrder;
        if (currentLeg >= route.length - 1) return;
        const fromSys = systemById.get(route[currentLeg]);
        const toSys = systemById.get(route[currentLeg + 1]);
        if (!fromSys || !toSys) return;
        const pa = project(...sysToWorld(fromSys));
        const pb = project(...sysToWorld(toSys));
        if (!pa || !pb) return;
        anyInTransit = true;
        const legDurationMs = Math.max(1000, (fleet.fleetOrder.legDurationSeconds ?? 1) * 1000);
        const t  = Math.min(1, Math.max(0, (now - legDepartedAt) / legDurationMs));
        const px = pa.sx + (pb.sx - pa.sx) * t;
        const py = pa.sy + (pb.sy - pa.sy) * t;
        const angle = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
        const avgScale = (pa.scale + pb.scale) * 0.5;
        const sz = Math.max(4, Math.min(9, avgScale * 0.04 + 3.5));
        const oc = FLEET_COLOURS[fi % FLEET_COLOURS.length];
        ctx.save();
        // Contrail
        const trailDist = sz * 5;
        const trailGrd = ctx.createLinearGradient(
          px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist, px, py,
        );
        trailGrd.addColorStop(0, oc + '00');
        trailGrd.addColorStop(1, oc + '55');
        ctx.strokeStyle = trailGrd; ctx.lineWidth = 1.8; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist);
        ctx.lineTo(px, py); ctx.stroke();
        // Fleet arrowhead
        ctx.translate(px, py); ctx.rotate(angle);
        ctx.shadowBlur = 10; ctx.shadowColor = oc;
        ctx.fillStyle = oc;
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.65, -sz * 0.48);
        ctx.lineTo(-sz * 0.28, 0);
        ctx.lineTo(-sz * 0.65,  sz * 0.48);
        ctx.closePath(); ctx.fill();
        // Ship count badge
        const shipCount = fleet.shipIds.length;
        ctx.rotate(-angle); ctx.shadowBlur = 0;
        if (shipCount > 1) {
          ctx.font = 'bold 7px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          ctx.fillStyle = oc;
          ctx.fillText(`×${shipCount}`, sz + 2, -1);
        }
        // Fleet name label (abbreviated to 8 chars)
        ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = oc + 'cc';
        ctx.fillText(fleet.name.slice(0, 10), 0, -sz - 2);
        ctx.restore();
      });

      // Draw standalone ship icons (ships with fleetId=null and an active order)
      fleetShips.filter(s => s.fleetId === null && s.fleetOrder !== null).forEach((ship, ci) => {
        const order = ship.fleetOrder!;
        const { route, currentLeg, legDepartedAt } = order;
        if (currentLeg >= route.length - 1) return;
        const fromSys = systemById.get(route[currentLeg]);
        const toSys = systemById.get(route[currentLeg + 1]);
        if (!fromSys || !toSys) return;
        const pa = project(...sysToWorld(fromSys));
        const pb = project(...sysToWorld(toSys));
        if (!pa || !pb) return;
        anyInTransit = true;
        const legDurationMs = Math.max(1000, (order.legDurationSeconds ?? 1) * 1000);
        const t  = Math.min(1, Math.max(0, (now - legDepartedAt) / legDurationMs));
        const px = pa.sx + (pb.sx - pa.sx) * t;
        const py = pa.sy + (pb.sy - pa.sy) * t;
        const angle = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
        const avgScale = (pa.scale + pb.scale) * 0.5;
        const sz = Math.max(3, Math.min(7, avgScale * 0.04 + 2.5));
        const oc = '#94a3b8'; // slate for ungrouped ships
        ctx.save();
        ctx.translate(px, py); ctx.rotate(angle);
        ctx.shadowBlur = 6; ctx.shadowColor = oc;
        ctx.fillStyle = oc;
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.65, -sz * 0.48);
        ctx.lineTo(-sz * 0.28, 0);
        ctx.lineTo(-sz * 0.65,  sz * 0.48);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        void ci;
      });

      if (anyInTransit) requestNextDraw(MAP_TRANSIT_REDRAW_MS);
    }

    // ── 5. Route polyline — color-coded by security tier of each leg ─────────
    if (activeRoute && activeRoute.path.length >= 2) {
      const SEC_COLOR: Record<SystemSecurity, string> = {
        highsec: '#4ade80',
        lowsec:  '#fb923c',
        nullsec: '#f87171',
      };
      ctx.save();
      for (let i = 0; i < activeRoute.path.length - 1; i++) {
        const sa = systemById.get(activeRoute.path[i]);
        const sb = systemById.get(activeRoute.path[i + 1]);
        if (!sa || !sb) continue;
        const pa = project(...sysToWorld(sa));
        const pb = project(...sysToWorld(sb));
        if (!pa || !pb) continue;
        const legSec = activeRoute.legSecurity[i] ?? 'highsec';
        const col = SEC_COLOR[legSec];
        // Glow underlay
        ctx.setLineDash([]);
        ctx.strokeStyle = col + '28';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        // Core line
        ctx.strokeStyle = col + 'cc';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        // Dashed overlay for lowsec/nullsec to emphasise danger
        if (legSec !== 'highsec') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        }
      }
      // Origin marker (cyan ring)
      const originSys = systemById.get(activeRoute.fromId);
      if (originSys) {
        const po = project(...sysToWorld(originSys));
        if (po) {
          ctx.setLineDash([]);
          ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(po.sx, po.sy, 12, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // Destination marker (gold bullseye)
      const destSys = systemById.get(activeRoute.toId);
      if (destSys) {
        const pd = project(...sysToWorld(destSys));
        if (pd) {
          ctx.setLineDash([]);
          ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(pd.sx, pd.sy, 13, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(251,191,36,0.3)'; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(pd.sx, pd.sy, 18, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.setLineDash([]); ctx.restore();
    }

    if (operations && filters.showOperations) {
      ctx.save();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const { sys, sx, sy, scale } of entries) {
        const ops = operations.get(sys.id);
        if (!ops || ops.kinds.length === 0) continue;
        const baseR = orbRadius(sys, scale);
        const ringR = baseR + clamp(2 + scale * 1.2, OPS_RING_GAP_MIN_PX, OPS_RING_GAP_MAX_PX);
        const count = ops.kinds.length;
        const spacing = count > 1 ? OPS_RING_SPACING : 0;
        const sweep = (Math.PI * 2 - spacing * count) / count;
        ctx.lineWidth = scale < 3 ? 1.6 : 2.2;
        ops.kinds.forEach((kind, index) => {
          const start = -Math.PI / 2 + index * (sweep + spacing) + spacing / 2;
          ctx.strokeStyle = OPERATION_COLOR[kind] + 'e6';
          ctx.beginPath(); ctx.arc(sx, sy, ringR, start, start + sweep); ctx.stroke();
        });
        if (scale < OPS_ICON_MIN_SCALE) continue;
        const rowY = sy + ringR + OPS_ICON_RADIUS + 6;
        const step = OPS_ICON_RADIUS * 2 + 3;
        const firstX = sx - ((count - 1) * step) / 2;
        ctx.font = `${OPS_ICON_RADIUS + 3}px "Segoe UI Symbol", "Noto Sans Symbols 2", sans-serif`;
        ops.kinds.forEach((kind, index) => {
          const x = firstX + index * step;
          ctx.fillStyle = 'rgba(2,6,23,0.85)';
          ctx.strokeStyle = OPERATION_COLOR[kind] + 'cc';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(x, rowY, OPS_ICON_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = OPERATION_COLOR[kind];
          ctx.fillText(OPERATION_GLYPH[kind], x, rowY + 0.5);
        });
      }
      ctx.restore();
    }

    if (scans.size > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const { sys, sx, sy, scale } of entries) {
        const done = scans.get(sys.id);
        if (done === undefined) continue;
        const radius = orbRadius(sys, scale) + SCAN_RING_GAP_PX;
        ctx.setLineDash([]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(196,181,253,0.22)';
        ctx.beginPath(); ctx.arc(sx, sy, radius, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = SCAN_RING_COLOR;
        ctx.beginPath(); ctx.arc(sx, sy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, done)); ctx.stroke();
        ctx.font = SCAN_LABEL_FONT;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const text = `Scan ${Math.round(done * 100)}%`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(2,6,23,0.9)';
        ctx.strokeText(text, sx + radius + 6, sy);
        ctx.fillStyle = SCAN_RING_COLOR;
        ctx.fillText(text, sx + radius + 6, sy);
      }
      ctx.restore();
    }

    leadHits.current = [];
    if (leadMarkers.length > 0) {
      ctx.save();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      const ordered = [...leadMarkers].sort((a, b) => Number(a.selected) - Number(b.selected));
      for (const marker of ordered) {
        const sys = systemById.get(marker.systemId);
        if (!sys) continue;
        const world = sysToWorld(sys);
        const base = project(...world);
        const top = project(world[0], world[1] + LEAD_MARKER_LY, world[2]);
        if (!base || !top) continue;
        const color = marker.urgent ? LEAD_URGENT_COLOR : LEAD_COLOR;
        const size = marker.selected ? 7 : 5;
        leadHits.current.push({ systemId: marker.systemId, x: top.sx, y: top.sy, r: size + LEAD_HIT_PAD_PX });
        const stem = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
        stem.addColorStop(0, color + '10');
        stem.addColorStop(1, color + (marker.selected ? 'cc' : '88'));
        ctx.strokeStyle = stem;
        ctx.lineWidth = marker.selected ? 1.6 : 1.1;
        ctx.beginPath(); ctx.moveTo(base.sx, base.sy); ctx.lineTo(top.sx, top.sy - size); ctx.stroke();
        if (marker.selected) {
          ctx.strokeStyle = color + '55';
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(top.sx, top.sy, size + 5, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = color + (marker.selected ? 'ee' : 'bb');
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(top.sx, top.sy - size);
        ctx.lineTo(top.sx + size, top.sy);
        ctx.lineTo(top.sx, top.sy + size);
        ctx.lineTo(top.sx - size, top.sy);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    if (jobLabels.length > 0) {
      ctx.save();
      ctx.setLineDash([]);
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ordered = [...jobLabels].sort((a, b) => Number(b.selected) - Number(a.selected));
      const placed: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      for (const label of ordered) {
        const sys = systemById.get(label.systemId);
        if (!sys) continue;
        const point = project(...sysToWorld(sys));
        if (!point) continue;
        const width = ctx.measureText(label.text).width + 14;
        const height = 18;
        const x = point.sx;
        const y = point.sy - 20;
        ctx.strokeStyle = JOB_LABEL_COLOR + (label.selected ? 'ff' : '99');
        ctx.lineWidth = label.selected ? 2 : 1.2;
        ctx.beginPath(); ctx.arc(point.sx, point.sy, label.selected ? 9 : 7, 0, Math.PI * 2); ctx.stroke();
        leadHits.current.push({ systemId: label.systemId, x: point.sx, y: point.sy, r: 12 });
        const box = { left: x - width / 2 - 2, top: y - height / 2 - 2, right: x + width / 2 + 2, bottom: y + height / 2 + 2 };
        if (placed.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) continue;
        placed.push(box);
        ctx.fillStyle = label.selected ? 'rgba(8,47,73,0.95)' : 'rgba(2,6,23,0.88)';
        ctx.beginPath();
        ctx.roundRect(x - width / 2, y - height / 2, width, height, 6);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = label.selected ? '#ecfeff' : '#a5f3fc';
        ctx.fillText(label.text, x, y + 0.5);
        leadHits.current.push({ systemId: label.systemId, x, y, r: Math.max(width, height) / 2 + 2 });
      }
      ctx.restore();
    }

    if (highlight) {
      const age = performance.now() - highlightSeen.current.since;
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      ctx.save();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const tags: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      const area = clearMapArea(W, H, highlight.covers);
      const drawTag = (name: string, spots: Array<{ x: number; y: number }>) => {
        const width = ctx.measureText(name).width + 14;
        const boxes = spots.map(spot => {
          const left = clamp(spot.x - width / 2, area.left - 28, Math.max(area.left - 28, area.right + 28 - width));
          return { left, top: spot.y - 10, right: left + width, bottom: spot.y + 10 };
        });
        const box = boxes.find(candidate => !tags.some(other => boundsOverlap(candidate, other))) ?? boxes[0];
        tags.push(box);
        ctx.fillStyle = 'rgba(2,6,23,0.92)';
        ctx.strokeStyle = `rgba(${HIGHLIGHT_RGB},0.6)`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(box.left, box.top, width, 20, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = `rgb(${HIGHLIGHT_RGB})`;
        ctx.fillText(name, box.left + 7, box.top + 10.5);
      };
      for (const id of highlight.systemIds) {
        const sys = systemById.get(id);
        if (!sys) continue;
        const world = sysToWorld(sys);
        const point = project(...world);
        const dx = world[0] - c.tx, dy = world[1] - c.ty, dz = world[2] - c.tz;
        const at = point
          ? { x: point.sx, y: point.sy }
          : { x: W / 2 + (dx * rX + dz * rZ) * HIGHLIGHT_OFF_MAP_PX, y: H / 2 - (dx * uX + dy * uY + dz * uZ) * HIGHLIGHT_OFF_MAP_PX };
        const pointer = highlightPointer(at, W, H, highlight.covers);
        const name = visitedSystems[id] || id === currentSystemId ? sys.name : UNCHARTED_SYSTEM_NAME;
        if (!pointer && point) {
          const radius = Math.max(HIGHLIGHT_RADIUS_PX, orbRadius(sys, point.scale) + 12);
          ctx.strokeStyle = `rgba(${HIGHLIGHT_RGB},0.22)`;
          ctx.lineWidth = 7;
          ctx.beginPath(); ctx.arc(at.x, at.y, radius, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = `rgba(${HIGHLIGHT_RGB},0.95)`;
          ctx.lineWidth = 2.5;
          for (let i = 0; i < 4; i++) {
            const middle = Math.PI / 4 + i * Math.PI / 2;
            ctx.beginPath(); ctx.arc(at.x, at.y, radius, middle - 0.5, middle + 0.5); ctx.stroke();
          }
          if (!calm && age < HIGHLIGHT_PULSE_MS) {
            const t = age / HIGHLIGHT_PULSE_MS;
            ctx.strokeStyle = `rgba(${HIGHLIGHT_RGB},${(0.7 * (1 - t)).toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(at.x, at.y, radius + 40 * (1 - Math.pow(1 - t, 2)), 0, Math.PI * 2); ctx.stroke();
            requestNextDraw(0);
          }
          drawTag(name, [{ x: at.x, y: at.y - radius - 16 }, { x: at.x, y: at.y + radius + 16 }]);
          continue;
        }
        if (!pointer) continue;
        ctx.save();
        ctx.translate(pointer.x, pointer.y);
        ctx.rotate(pointer.angle);
        ctx.fillStyle = `rgb(${HIGHLIGHT_RGB})`;
        ctx.strokeStyle = 'rgba(2,6,23,0.92)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(3, -9); ctx.lineTo(3, 9); ctx.closePath(); ctx.stroke(); ctx.fill();
        ctx.restore();
        const reach = ctx.measureText(name).width / 2 + 11;
        const upright = Math.abs(Math.cos(pointer.angle)) < 0.5;
        const spot = upright
          ? { x: pointer.x, y: pointer.y + (Math.sin(pointer.angle) < 0 ? 16 : -16) }
          : { x: pointer.x + (Math.cos(pointer.angle) < 0 ? reach : -reach), y: pointer.y };
        drawTag(name, [spot, { x: spot.x, y: spot.y + 24 }, { x: spot.x, y: spot.y - 24 }]);
      }
      ctx.restore();
    }

    // ── 6. Player warp travel marker ──────────────────────────────────────
    // Golden arrow between exact system positions, labeled "PLAYER".
    if (warpState && warpFromSystem && warpToSystem) {
      const t = Math.min(1, Math.max(0, (Date.now() - warpState.startedAt) / (warpState.durationSeconds * 1000)));
      const pa = project(...sysToWorld(warpFromSystem));
      const pb = project(...sysToWorld(warpToSystem));
      if (pa && pb) {
        const px = pa.sx + (pb.sx - pa.sx) * t;
        const py = pa.sy + (pb.sy - pa.sy) * t;
        const angle = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
        const avgScale = (pa.scale + pb.scale) * 0.5;
        const sz = Math.max(4, Math.min(9, avgScale * 0.04 + 3.5));
        ctx.save();
        // Contrail
        const trailDist = sz * 5;
        const trailGrd = ctx.createLinearGradient(
          px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist, px, py,
        );
        trailGrd.addColorStop(0, '#fbbf2400');
        trailGrd.addColorStop(1, '#fbbf2444');
        ctx.strokeStyle = trailGrd; ctx.lineWidth = 1.8; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist);
        ctx.lineTo(px, py); ctx.stroke();
        // Golden arrowhead
        ctx.translate(px, py); ctx.rotate(angle);
        ctx.shadowBlur = 12; ctx.shadowColor = '#fbbf24';
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.65, -sz * 0.5);
        ctx.lineTo(-sz * 0.28, 0);
        ctx.lineTo(-sz * 0.65,  sz * 0.5);
        ctx.closePath(); ctx.fill();
        // "PLAYER" label
        ctx.rotate(-angle); ctx.shadowBlur = 0;
        ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(251,191,36,0.85)';
        ctx.fillText('PLAYER', 0, -sz - 2);
        ctx.restore();
        requestNextDraw(MAP_WARP_REDRAW_MS);
      }
    }

    // ── 7. Hover preview anchor for React overlay ────────────────────────
    const hovSys = hovId.current ? (systemById.get(hovId.current) ?? null) : null;
    const hovPos = hovId.current ? projCache.current.find(p => p.id === hovId.current) : null;
    if (onHoverChange) {
      const nextHover = hovSys && hovPos ? {
        systemId: hovSys.id,
        x: hovPos.sx,
        y: hovPos.sy,
      } : null;
      const prevHover = hoverPreviewRef.current;
      const changed = !prevHover || !nextHover
        ? prevHover !== nextHover
        : prevHover.systemId !== nextHover.systemId
          || Math.abs(prevHover.x - nextHover.x) > 0.75
          || Math.abs(prevHover.y - nextHover.y) > 0.75;
      if (changed) {
        hoverPreviewRef.current = nextHover;
        onHoverChange(nextHover);
      }
    }

    const tipCrossing = hovCrossing.current && !hovId.current && mousePos.current
      ? nextCrossings.find(entry => entry.key === hovCrossing.current)
      : undefined;
    if (tipCrossing && mousePos.current) {
      const from = systemById.get(tipCrossing.fromId);
      const to = systemById.get(tipCrossing.toId);
      if (from && to) {
        const title = tipCrossing.gate ? 'Border gate' : 'Border corridor';
        const detail = `${from.regionName} ↔ ${to.regionName}`;
        const note = tipCrossing.gate ? 'One of only one or two ways across' : 'Ships may jump across along this stretch';
        ctx.save();
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
        const titleW = ctx.measureText(title).width;
        ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
        const detailW = ctx.measureText(detail).width;
        ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
        const noteW = ctx.measureText(note).width;
        const boxW = Math.max(titleW, detailW, noteW) + CROSSING_TIP_PAD_PX * 2;
        const boxH = 50;
        const bx = Math.min(W - boxW - 4, mousePos.current.x + CROSSING_TIP_GAP_PX);
        const by = Math.min(H - boxH - 4, mousePos.current.y + CROSSING_TIP_GAP_PX);
        ctx.fillStyle = 'rgba(3,6,18,0.92)';
        ctx.strokeStyle = tipCrossing.gate ? `rgba(${CROSSING_GATE_RGB},0.6)` : `rgba(${CROSSING_CORRIDOR_RGB},0.6)`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(bx, by, boxW, boxH, 6); ctx.fill(); ctx.stroke();
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = tipCrossing.gate ? `rgb(${CROSSING_GATE_RGB})` : `rgb(${CROSSING_CORRIDOR_RGB})`;
        ctx.fillText(title, bx + CROSSING_TIP_PAD_PX, by + 6);
        ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(detail, bx + CROSSING_TIP_PAD_PX, by + 20);
        ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(note, bx + CROSSING_TIP_PAD_PX, by + 34);
        ctx.restore();
      }
    }

    if (hovShip.current) {
      const hovered = mousePos.current ? shipAt(shipHits.current.filter(hit => hit.key === hovShip.current), mousePos.current.x, mousePos.current.y) : null;
      if (hovered && mousePos.current) drawShipTip(ctx, hovered.line, mousePos.current.x, mousePos.current.y, W, H);
      else {
        hovShip.current = null;
        canvas.style.cursor = 'crosshair';
        requestNextDraw(0);
      }
    }

    // ── 8. HUD ─────────────────────────────────────────────────────────────
    ctx.save();
    const orb = ((c.theta % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) * 180 / Math.PI).toFixed(0);
    const til = (c.phi * 180 / Math.PI).toFixed(0);
    ctx.font = '9px monospace'; ctx.fillStyle = 'rgba(71,85,105,0.72)';
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(`orbit:${orb}°  tilt:${til}°  ${c.dist.toFixed(0)}ly`, W - 8, H - 8);
    ctx.globalAlpha = 0.28; ctx.font = '8px monospace';
    ctx.textAlign = 'left'; ctx.fillStyle = '#334155';
    ctx.fillText('drag·orbit   shift+drag·pan   scroll·zoom   click·select   dbl·fly-in', 8, H - 8);
    ctx.restore();

    ctx.restore(); // DPR scale

    if (nextDrawDelayMs !== null) {
      scheduleRedrawRef.current(nextDrawDelayMs);
    }
  }, []);

  useImperativeHandle(ref, () => ({
    diveInto(systemId: string) {
      const sys = propsRef.current.systemById.get(systemId);
      if (!sys) return;
      const [wx, wy, wz] = sysToWorld(sys);
      const c = cam.current;
      openTarget.current = systemId;
      crossing.current = true;
      zoomGoal.current = null;
      camAnim.current = {
        from: { ...c },
        to: { theta: c.theta, phi: c.phi, dist: DIVE_END_DIST, tx: wx, ty: wy, tz: wz },
        startTime: performance.now(),
        duration: DIVE_MS,
        dive: 'in',
      };
      scheduleRedrawRef.current();
    },
    standBack() {
      if (cam.current.dist < SYSTEM_SEEN_LY) cam.current = { ...cam.current, dist: STAND_BACK_DIST };
      openTarget.current = null;
      scheduleRedrawRef.current();
    },
    keepVisible(systemId, covered) {
      const sys = propsRef.current.systemById.get(systemId);
      const canvas = canvasRef.current;
      if (!sys || !canvas) return;
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (W <= 0 || H <= 0) return;
      const goal = camAnim.current?.to ?? cam.current;
      const view = buildCam3(goal.theta, goal.phi, goal.dist, goal.tx, goal.ty, goal.tz, W, H);
      const [wx, wy, wz] = sysToWorld(sys);
      const p = view.project(wx, wy, wz);
      if (!p || !(p.scale > 0)) return;
      const m = KEEP_VISIBLE_MARGIN_PX;
      const hidden = p.sx > covered.left - m && p.sx < covered.right + m && p.sy > covered.top - m && p.sy < covered.bottom + m;
      if (!hidden) return;
      const sideways = covered.left > W * 0.3;
      const px = sideways ? Math.max(m, covered.left - m * 2) : p.sx;
      const py = sideways ? p.sy : Math.max(m, covered.top - m * 2);
      const dr = (p.sx - px) / p.scale;
      const du = (py - p.sy) / p.scale;
      if (!Number.isFinite(dr) || !Number.isFinite(du)) return;
      camAnim.current = {
        from: { ...cam.current },
        to: {
          ...goal,
          tx: goal.tx + view.rX * dr + view.uX * du,
          ty: goal.ty + view.uY * du,
          tz: goal.tz + view.rZ * dr + view.uZ * du,
        },
        startTime: performance.now(),
        duration: KEEP_VISIBLE_MS,
      };
      scheduleRedrawRef.current();
    },
    focusSystem(systemId: string, options) {
      const sys = propsRef.current.systemById.get(systemId);
      if (!sys) return;
      const [wx, wy, wz] = sysToWorld(sys);
      const c = cam.current;
      const inside = c.dist < SYSTEM_SEEN_LY;
      if (inside && openTarget.current === systemId) return;
      camAnim.current = {
        from: { ...c },
        to: {
          theta: c.theta,
          phi: options?.phi ?? c.phi,
          dist: inside ? STAND_BACK_DIST : Math.min(c.dist, options?.distance ?? 280),
          tx: wx,
          ty: wy,
          tz: wz,
        },
        startTime: performance.now(),
        duration: options?.durationMs ?? 700,
      };
      scheduleRedrawRef.current();
    },
  }), []);

  const clearScheduledRedraw = useCallback(() => {
    cancelAnimationFrame(rafId.current);
    if (redrawTimeoutId.current !== null) {
      window.clearTimeout(redrawTimeoutId.current);
      redrawTimeoutId.current = null;
    }
  }, []);

  const scheduleRedraw = useCallback((delayMs = 0) => {
    clearScheduledRedraw();
    if (delayMs <= 0) {
      rafId.current = requestAnimationFrame(draw);
      return;
    }
    redrawTimeoutId.current = window.setTimeout(() => {
      redrawTimeoutId.current = null;
      rafId.current = requestAnimationFrame(draw);
    }, delayMs);
  }, [clearScheduledRedraw, draw]);

  scheduleRedrawRef.current = scheduleRedraw;

  // Canvas size sync via ResizeObserver
  useEffect(() => {
    const canvas  = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const dpr = window.devicePixelRatio || 1;
    const sync = () => {
      const { width, height } = wrapper.getBoundingClientRect();
      if (!width || !height) return;
      canvas.width  = Math.round(width  * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width  = `${width}px`;
      canvas.style.height = `${height}px`;
      scheduleRedraw();
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(wrapper);
    return () => {
      ro.disconnect();
      clearScheduledRedraw();
    };
  }, [clearScheduledRedraw, scheduleRedraw]);

  // Redraw when visual inputs change.
  useEffect(() => {
    scheduleRedraw();
  }, [
    tradeLanes,
    marketEvents,
    eventLink,
    convoys,
    npcLens,
    forecasts,
    lensPaint,
    leadMarkers,
    highlight,
    jobLabels,
    operations,
    scans,
    activeRoute,
    allSystems,
    currentSystemId,
    fleetShips,
    filters,
    jumpDepth,
    jumpRangeLY,
    overlay,
    playerFleets,
    scheduleRedraw,
    searchQuery,
    selectedId,
    systemById,
    visitedSystems,
    warpFromSystem,
    warpState,
    warpToSystem,
  ]);

  const enterable = useCallback((id: string | null) => !!id && (id === propsRef.current.currentSystemId || !!propsRef.current.visitedSystems[id]), []);

  const pickOpenTarget = useCallback((mx: number, my: number) => {
    const { selectedId, systemById } = propsRef.current;
    const c = cam.current;
    const held = openTarget.current ? systemById.get(openTarget.current) : undefined;
    if (held && c.dist < OPEN_KEEP_LY) {
      const [x, y, z] = sysToWorld(held);
      if (Math.hypot(c.tx - x, c.ty - y, c.tz - z) < c.dist * 0.9) return held.id;
    }
    const near = projCache.current.filter(p => p.depth > 0 && p.depth < c.dist * OPEN_DEPTH);
    if (hovId.current && near.some(p => p.id === hovId.current)) return enterable(hovId.current) ? hovId.current : null;
    if (selectedId && near.some(p => p.id === selectedId)) return enterable(selectedId) ? selectedId : null;
    const byDistance = near.map(p => ({ id: p.id, away: Math.hypot(p.sx - mx, p.sy - my) })).sort((a, b) => a.away - b.away);
    if (byDistance[0]?.away < AIMED_PX && !enterable(byDistance[0].id)) return null;
    return byDistance.find(p => enterable(p.id))?.id ?? null;
  }, [enterable]);

  const zoomBy = useCallback((factor: number, mx: number, my: number) => {
    const canvas = canvasRef.current;
    if (!canvas || camAnim.current?.dive) return;
    const c = cam.current;
    const from = zoomGoal.current?.dist ?? c.dist;
    const { systemById, selectedId } = propsRef.current;
    if (factor < 1 && from < OPEN_PICK_LY) openTarget.current = pickOpenTarget(mx, my);
    else if (from > OPEN_PICK_LY) openTarget.current = null;
    const target = openTarget.current ? systemById.get(openTarget.current) : undefined;
    const dist = clamp(from * factor, target ? CLOSEST_LY : Math.min(CAM_MIN_DIST, c.dist), CAM_MAX_DIST);
    if (camAnim.current) camAnim.current.zoomed = true;
    let anchor: ZoomGoal['anchor'] = null;
    if (target) {
      anchor = sysToWorld(target);
    } else if (!selectedId) {
      const { clientWidth, clientHeight } = canvas;
      const ray = pointerRay(c, mx, my, clientWidth, clientHeight);
      const hovSys = hovId.current ? systemById.get(hovId.current) : undefined;
      anchor = hovSys
        ? sysToWorld(hovSys)
        : rayHitPlaneY(ray, c.ty, c.dist * ZOOM_PLANE_MAX_REACH) ?? [ray.camX + ray.dX * c.dist, ray.camY + ray.dY * c.dist, ray.camZ + ray.dZ * c.dist];
    }
    zoomGoal.current = { dist, anchor, closing: !!target, at: zoomGoal.current?.at ?? performance.now() - 16 };
  }, [pickOpenTarget]);

  linkSystemRef.current = (width, height) => {
    if (zoomLink.owner !== 'map' || !actionsRef.current.onOpenSystem) return false;
    const target = openTarget.current ? propsRef.current.systemById.get(openTarget.current) : undefined;
    const c = cam.current;
    if (!target || c.dist >= SYSTEM_SEEN_LY) {
      zoomLink.last = null;
      actionsRef.current.onOpenSystem(null);
      return false;
    }
    const star = sysToWorld(target);
    const camera = toChartCamera(c, star, width, height);
    zoomLink.last = camera;
    actionsRef.current.onOpenSystem(target.id);
    const goalDist = zoomGoal.current?.dist ?? camAnim.current?.to.dist ?? c.dist;
    if (c.dist > CROSS_IN_LY || goalDist > CROSS_IN_LY) {
      zoomLink.chart?.follow(camera);
      return false;
    }
    if (!zoomLink.chart) return true;
    zoomLink.chart.follow(camera);
    const asked = crossing.current;
    crossing.current = false;
    camAnim.current = null;
    zoomGoal.current = null;
    actionsRef.current.onCrossIn?.(target.id);
    zoomLink.chart.takeOver(asked ? null : { ...camera, dist: goalDist * CHART_PER_LY });
    return false;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (zoomLink.owner === 'system') {
        zoomLink.chart?.wheel(e);
        return;
      }
      const rect = canvas.getBoundingClientRect();
      zoomBy(wheelFactor(e), e.clientX - rect.left, e.clientY - rect.top);
      scheduleRedraw();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    const link: NonNullable<typeof zoomLink.map> = {
      follow(systemId: string, camera: MapCamera) {
        const sys = propsRef.current.systemById.get(systemId);
        const { clientWidth, clientHeight } = canvas;
        if (!sys || !clientWidth || !clientHeight) return;
        openTarget.current = systemId;
        camAnim.current = null;
        zoomGoal.current = null;
        cam.current = toGalaxyCamera(camera, sysToWorld(sys), clientWidth, clientHeight);
        clearScheduledRedraw();
        draw();
      },
      takeOver(goalDist: number | null) {
        const c = cam.current;
        const sys = openTarget.current ? propsRef.current.systemById.get(openTarget.current) : undefined;
        if (goalDist !== null || !sys) {
          zoomGoal.current = { dist: (goalDist ?? c.dist * CHART_PER_LY) / CHART_PER_LY, anchor: null, closing: false, at: performance.now() - 16 };
        } else {
          const [wx, wy, wz] = sysToWorld(sys);
          camAnim.current = { from: { ...c }, to: { ...c, dist: EMERGE_DIST, tx: wx, ty: wy, tz: wz }, startTime: performance.now(), duration: EMERGE_MS, dive: 'out' };
        }
        scheduleRedraw();
      },
      wheel: onWheel,
    };
    zoomLink.map = link;
    return () => {
      canvas.removeEventListener('wheel', onWheel);
      if (zoomLink.map === link) zoomLink.map = null;
    };
  }, [clearScheduledRedraw, draw, scheduleRedraw, zoomBy]);

  // ── Pointer handlers ──────────────────────────────────────────────────────

  const applyPanDelta = useCallback((dx: number, dy: number) => {
    const cv = canvasRef.current;
    const cW = cv ? cv.width / (window.devicePixelRatio || 1) : 600;
    const cH = cv ? cv.height / (window.devicePixelRatio || 1) : 400;
    const c = cam.current;
    const { rX, rZ, uX, uY, uZ, focalLen } = buildCam3(c.theta, c.phi, c.dist, c.tx, c.ty, c.tz, cW, cH);
    const panScale = c.dist / focalLen;
    c.tx -= rX * dx * panScale;
    c.tz -= rZ * dx * panScale;
    c.tx += uX * dy * panScale;
    c.ty += uY * dy * panScale;
    c.tz += uZ * dy * panScale;
  }, []);

  const applyOrbitDelta = useCallback((dx: number, dy: number) => {
    cam.current.theta += dx * 0.008;
    cam.current.phi = clamp(cam.current.phi - dy * 0.006, 0.06, Math.PI - 0.06);
  }, []);

  const hitTestProjectedSystem = useCallback((mx: number, my: number) => {
    const { visitedSystems, currentSystemId, selectedId } = propsRef.current;
    let bestId: string | null = null;
    let bestScore = Infinity;
    let onDotId: string | null = null;
    let onDotDepth = Infinity;
    for (const p of projCache.current) {
      const d2 = (p.sx - mx) ** 2 + (p.sy - my) ** 2;
      const dotReach = p.r + HIT_DOT_SLACK_PX;
      if (d2 <= dotReach * dotReach && p.depth < onDotDepth) {
        onDotDepth = p.depth;
        onDotId = p.id;
      }
      const known = p.id === currentSystemId || p.id === selectedId || !!visitedSystems[p.id];
      const reach = known ? HIT_RADIUS_PX : UNCHARTED_HIT_RADIUS_PX;
      if (d2 > reach * reach) continue;
      const score = Math.sqrt(d2) / (known ? KNOWN_HIT_WEIGHT : 1);
      if (score < bestScore) {
        bestScore = score;
        bestId = p.id;
      }
    }
    return onDotId ?? bestId;
  }, []);

  const isDirectHit = useCallback((systemId: string, mx: number, my: number) => {
    const p = projCache.current.find(entry => entry.id === systemId);
    if (!p) return false;
    const reach = p.r + HIT_DOT_SLACK_PX;
    return (p.sx - mx) ** 2 + (p.sy - my) ** 2 <= reach * reach;
  }, []);

  const onSystemDot = useCallback((mx: number, my: number) => projCache.current.some(p => {
    const reach = p.r + CROSSING_DOT_SLACK_PX;
    return (p.sx - mx) ** 2 + (p.sy - my) ** 2 <= reach * reach;
  }), []);

  const hitTestRegion = useCallback((mx: number, my: number) => {
    const plane = territoryView.current.plane;
    if (!plane || !territoryView.current.key || !propsRef.current.filters.showTerritories) return -1;
    const cv = canvasRef.current;
    if (!cv) return -1;
    const W = cv.width / (window.devicePixelRatio || 1);
    const H = cv.height / (window.devicePixelRatio || 1);
    const c = cam.current;
    const hit = rayHitPlaneY(pointerRay(c, mx, my, W, H), TERRITORY_PLANE_Y, c.dist * ZOOM_PLANE_MAX_REACH);
    if (!hit) return -1;
    const px = Math.floor((hit[0] - plane.origin) / TERRITORY_CELL), py = Math.floor((hit[2] - plane.origin) / TERRITORY_CELL);
    if (px < 0 || py < 0 || px >= plane.lw || py >= plane.lw) return -1;
    return plane.labels[py * plane.lw + px];
  }, []);

  const hitTestCrossing = useCallback((mx: number, my: number) => {
    let bestKey: string | null = null;
    let bestD2 = CROSSING_HOVER_PX * CROSSING_HOVER_PX;
    for (const line of crossingCache.current) {
      const dx = line.bx - line.ax, dy = line.by - line.ay;
      const length2 = dx * dx + dy * dy;
      const t = length2 > 0 ? clamp(((mx - line.ax) * dx + (my - line.ay) * dy) / length2, 0, 1) : 0;
      const d2 = (line.ax + dx * t - mx) ** 2 + (line.ay + dy * t - my) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestKey = line.key;
      }
    }
    return bestKey;
  }, []);

  const hitTestEvent = useCallback((mx: number, my: number) => {
    for (let i = eventHits.current.length - 1; i >= 0; i--) {
      const hit = eventHits.current[i];
      if ((hit.x - mx) ** 2 + (hit.y - my) ** 2 <= hit.r * hit.r) return hit.eventId;
    }
    return null;
  }, []);

  const hitTestLead = useCallback((mx: number, my: number) => {
    for (let i = leadHits.current.length - 1; i >= 0; i--) {
      const hit = leadHits.current[i];
      if ((hit.x - mx) ** 2 + (hit.y - my) ** 2 <= hit.r * hit.r) return hit.systemId;
    }
    return null;
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    drag.current = { active: true, btn: e.button, sx: e.clientX, sy: e.clientY, moved: false };
    e.currentTarget.style.cursor = 'grabbing';
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (d.active) {
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      d.sx = e.clientX; d.sy = e.clientY;
      if (d.btn === 1 || e.shiftKey) {
        applyPanDelta(dx, dy);
      } else {
        applyOrbitDelta(dx, dy);
      }
      scheduleRedraw();
    } else {
      // Hover hit-test using last-frame projected cache
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      mousePos.current = { x: mx, y: my };
      const nextRegion = hitTestRegion(mx, my);
      if (nextRegion !== hovRegion.current) {
        hovRegion.current = nextRegion;
        scheduleRedraw();
      }
      const ship = onSystemDot(mx, my) ? null : shipAt(shipHits.current, mx, my)?.key ?? null;
      if (ship !== hovShip.current) {
        hovShip.current = ship;
        e.currentTarget.style.cursor = ship ? 'pointer' : 'crosshair';
        scheduleRedraw();
      }
      const crossingKey = ship || onSystemDot(mx, my) ? null : hitTestCrossing(mx, my) || null;
      const bestId = crossingKey || ship ? null : hitTestProjectedSystem(mx, my);
      if (bestId !== hovId.current || crossingKey !== hovCrossing.current) {
        hovId.current = bestId;
        hovCrossing.current = crossingKey;
        scheduleRedraw();
      } else if (crossingKey) {
        scheduleRedraw();
      }
    }
  }, [applyOrbitDelta, applyPanDelta, hitTestCrossing, hitTestProjectedSystem, hitTestRegion, onSystemDot, scheduleRedraw]);

  const onMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasDrag = drag.current.moved;
    const button = drag.current.btn;
    drag.current.active = false; drag.current.moved = false;
    e.currentTarget.style.cursor = 'crosshair';
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    if (!wasDrag && button === 2) {
      if (hovId.current) actionsRef.current.onSystemContextMenu?.(hovId.current, mx, my);
      return;
    }
    if (!wasDrag && button === 0 && actionsRef.current.onEventClick) {
      const eventId = hitTestEvent(mx, my);
      if (eventId) {
        actionsRef.current.onEventClick(eventId);
        return;
      }
    }
    if (!wasDrag && button === 0 && hovShip.current) {
      const ship = shipAt(shipHits.current, mx, my);
      if (ship) {
        actionsRef.current.onShipClick?.(ship.line.corpId);
        return;
      }
    }
    if (!wasDrag && button === 0 && actionsRef.current.onLeadClick) {
      const leadSystemId = hitTestLead(mx, my);
      if (leadSystemId) {
        actionsRef.current.onLeadClick(leadSystemId);
        return;
      }
    }
    if (!wasDrag && hovId.current) {
      const clickedId = hovId.current;
      onSystemClick(clickedId);
      const { visitedSystems, currentSystemId } = propsRef.current;
      const known = clickedId === currentSystemId || !!visitedSystems[clickedId];
      const sys = known || isDirectHit(clickedId, mx, my) ? propsRef.current.systemById.get(clickedId) : undefined;
      if (sys) {
        const [wx, wy, wz] = sysToWorld(sys);
        const c = cam.current;
        camAnim.current = {
          from: { ...c },
          to: { theta: c.theta, phi: c.phi, dist: c.dist, tx: wx, ty: wy, tz: wz },
          startTime: performance.now(),
          duration: 600,
        };
        scheduleRedraw();
      }
    }
  }, [hitTestEvent, hitTestLead, isDirectHit, onSystemClick, scheduleRedraw]);

  const onMouseLeave = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    drag.current.active = false; drag.current.moved = false;
    e.currentTarget.style.cursor = 'crosshair';
    mousePos.current = null;
    hovShip.current = null;
    if (hovRegion.current !== -1) {
      hovRegion.current = -1;
      scheduleRedraw();
    }
    if (hovCrossing.current) {
      hovCrossing.current = null;
      scheduleRedraw();
    }
    if (hovId.current) {
      hovId.current = null;
      if (propsRef.current.onHoverChange) {
        hoverPreviewRef.current = null;
        propsRef.current.onHoverChange(null);
      }
      scheduleRedraw();
    }
  }, [scheduleRedraw]);

  const onDblClick = useCallback(() => {
    if (hovId.current) {
      // Fly in close to the hovered system
      const sys = propsRef.current.systemById.get(hovId.current);
      if (sys) {
        const [wx, wy, wz] = sysToWorld(sys);
        camAnim.current = {
          from: { ...cam.current },
          to: { theta: cam.current.theta, phi: 1.28, dist: 55, tx: wx, ty: wy, tz: wz },
          startTime: performance.now(),
          duration: 950,
        };
        scheduleRedraw();
        return;
      }
    }
    // Double-click empty space → smooth reset
    camAnim.current = {
      from: { ...cam.current },
      to: { ...CAM3_DEFAULT },
      startTime: performance.now(),
      duration: 700,
    };
    scheduleRedraw();
  }, [scheduleRedraw]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    pointerGesture.current.pointers.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    pointerGesture.current.lastTapPointerId = e.pointerId;
    pointerGesture.current.moved = false;
    if (pointerGesture.current.pressTimer !== null) window.clearTimeout(pointerGesture.current.pressTimer);
    pointerGesture.current.pressTimer = null;
    pointerGesture.current.pressFired = false;
    if (pointerGesture.current.pointers.size === 1) {
      const pressPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      pointerGesture.current.pressTimer = window.setTimeout(() => {
        const gesture = pointerGesture.current;
        gesture.pressTimer = null;
        if (gesture.moved || gesture.pointers.size !== 1) return;
        const hitId = hitTestProjectedSystem(pressPoint.x, pressPoint.y);
        if (!hitId || !actionsRef.current.onSystemContextMenu) return;
        gesture.pressFired = true;
        actionsRef.current.onSystemContextMenu(hitId, pressPoint.x, pressPoint.y);
      }, LONG_PRESS_MS);
    }

    if (pointerGesture.current.pointers.size >= 2) {
      const points = Array.from(pointerGesture.current.pointers.values());
      const dx = points[1].x - points[0].x;
      const dy = points[1].y - points[0].y;
      pointerGesture.current.lastDistance = Math.hypot(dx, dy);
      pointerGesture.current.lastCenter = {
        x: (points[0].x + points[1].x) * 0.5,
        y: (points[0].y + points[1].y) * 0.5,
      };
    }
  }, [hitTestProjectedSystem]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    const gesture = pointerGesture.current;
    if (!gesture.pointers.has(e.pointerId)) return;

    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const nextPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const previousPoint = gesture.pointers.get(e.pointerId)!;
    gesture.pointers.set(e.pointerId, nextPoint);

    if (gesture.pointers.size >= 2) {
      const points = Array.from(gesture.pointers.values());
      const center = {
        x: (points[0].x + points[1].x) * 0.5,
        y: (points[0].y + points[1].y) * 0.5,
      };
      const dx = points[1].x - points[0].x;
      const dy = points[1].y - points[0].y;
      const distance = Math.hypot(dx, dy);

      if (gesture.lastCenter) {
        const centerDx = center.x - gesture.lastCenter.x;
        const centerDy = center.y - gesture.lastCenter.y;
        if (Math.abs(centerDx) + Math.abs(centerDy) > 1) {
          applyPanDelta(centerDx, centerDy);
          gesture.moved = true;
        }
      }

      if (gesture.lastDistance && distance > 0) {
        const zoomFactor = clamp(gesture.lastDistance / distance, 0.85, 1.18);
        if (Math.abs(zoomFactor - 1) > 0.01) {
          zoomBy(zoomFactor, center.x, center.y);
          gesture.moved = true;
        }
      }

      gesture.lastCenter = center;
      gesture.lastDistance = distance;
      scheduleRedraw();
      return;
    }

    const moveDx = nextPoint.x - previousPoint.x;
    const moveDy = nextPoint.y - previousPoint.y;
    if (Math.abs(moveDx) + Math.abs(moveDy) > 2) {
      gesture.moved = true;
      if (gesture.pressTimer !== null) {
        window.clearTimeout(gesture.pressTimer);
        gesture.pressTimer = null;
      }
    }
    applyOrbitDelta(moveDx, moveDy);
    scheduleRedraw();
  }, [applyOrbitDelta, applyPanDelta, scheduleRedraw, zoomBy]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    const gesture = pointerGesture.current;
    if (!gesture.pointers.has(e.pointerId)) return;

    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const upPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const shouldSelect = gesture.pointers.size === 1 && !gesture.moved && gesture.lastTapPointerId === e.pointerId && !gesture.pressFired;
    if (gesture.pressTimer !== null) {
      window.clearTimeout(gesture.pressTimer);
      gesture.pressTimer = null;
    }
    gesture.pressFired = false;

    gesture.pointers.delete(e.pointerId);

    if (gesture.pointers.size < 2) {
      gesture.lastCenter = null;
      gesture.lastDistance = null;
    }

    if (!shouldSelect) return;

    const eventId = actionsRef.current.onEventClick ? hitTestEvent(upPoint.x, upPoint.y) : null;
    if (eventId) {
      actionsRef.current.onEventClick?.(eventId);
      return;
    }

    const leadSystemId = actionsRef.current.onLeadClick ? hitTestLead(upPoint.x, upPoint.y) : null;
    if (leadSystemId) {
      actionsRef.current.onLeadClick?.(leadSystemId);
      return;
    }

    const hitId = hitTestProjectedSystem(upPoint.x, upPoint.y);
    if (!hitId) {
      if (hovId.current) {
        hovId.current = null;
        scheduleRedraw();
      }
      return;
    }
    if (hitId !== propsRef.current.selectedId && hitId !== hovId.current && jumpReach.current.has(hitId)) {
      hovId.current = hitId;
      scheduleRedraw();
      return;
    }
    hovId.current = hitId;
    onSystemClick(hitId);
    const known = hitId === propsRef.current.currentSystemId || !!propsRef.current.visitedSystems[hitId];
    const sys = known || isDirectHit(hitId, upPoint.x, upPoint.y) ? propsRef.current.systemById.get(hitId) : undefined;
    if (!sys) {
      scheduleRedraw();
      return;
    }
    const [wx, wy, wz] = sysToWorld(sys);
    const c = cam.current;
    camAnim.current = {
      from: { ...c },
      to: { theta: c.theta, phi: c.phi, dist: c.dist, tx: wx, ty: wy, tz: wz },
      startTime: performance.now(),
      duration: 600,
    };
    scheduleRedraw();
  }, [hitTestEvent, hitTestLead, hitTestProjectedSystem, isDirectHit, onSystemClick, scheduleRedraw]);

  const onPointerCancel = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    pointerGesture.current.pointers.delete(e.pointerId);
    if (pointerGesture.current.pressTimer !== null) {
      window.clearTimeout(pointerGesture.current.pressTimer);
      pointerGesture.current.pressTimer = null;
    }
    if (pointerGesture.current.pointers.size < 2) {
      pointerGesture.current.lastCenter = null;
      pointerGesture.current.lastDistance = null;
    }
  }, []);

  return (
    <div ref={wrapperRef} style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', cursor: 'crosshair', touchAction: 'none' }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseLeave}
        onDoubleClick={onDblClick}
        onContextMenu={event => event.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      />
    </div>
  );
});
