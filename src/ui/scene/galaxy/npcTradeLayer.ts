import type { StarSystem } from '@/types/galaxy.types';
import { NPC_STUB_SHARE, ambientConvoys, convoyFade, ladenConvoys, type NpcLaneLine, type ShownConvoy } from '@/game/selectors/convoys';
import { compactNumber } from '@/ui/primitives/compare';
import { boundsOverlap, sysToWorld } from '@/ui/scene/galaxy/galaxyMap.model';

const LENS_FULL_ROUTES = 15;
const THIN_PX = 0.7;
const THICK_PX = 2.6;
const FULL_ALPHA = 0.6;
const SHARED_ALPHA = 0.28;
const FAINT_ALPHA = 0.07;
const LANE_SIDE_PX = 3;
const ARROW_PX = 5;
const SHIP_PX = 2.3;
const SHIP_ALPHA = 0.6;
const SHIP_FULL_ALPHA = 0.9;
const SHIP_TRAIL_PX = 8;
const RELIEF_RING_PX = 5;
const SHIP_HIT_PX = 9;
const SHIP_FADE_MS = 900;
const PICK_EVERY_MS = 1000;
const LABEL_FONT = '10px ui-sans-serif, system-ui, sans-serif';
const LABEL_LINE_PX = 12;
const LABEL_DROP_PX = 15;
const STUB_LABEL_DROP_PX = 4;
const LABEL_TRIES = 8;
const TIP_FONT = 'ui-sans-serif, system-ui, sans-serif';
const TIP_PAD_PX = 8;
const TIP_GAP_PX = 14;

type Point = { sx: number; sy: number };
type Box = { left: number; top: number; right: number; bottom: number };

/** <summary>A convoy drawn on the map that the pointer can hit.</summary> */
export interface ShipHit {
  key: string;
  line: NpcLaneLine;
  x: number;
  y: number;
}

/** <summary>What the layer remembers between frames: how far each drifting convoy has faded in, and which ones it shows.</summary> */
export interface NpcLayerMemory {
  alpha: Map<string, number>;
  shown: Set<string>;
  pickedAt: number;
  drawnAt: number;
}

/** <summary>A route's label, placed once the system names are down.</summary> */
export interface NpcRouteLabel {
  text: string;
  color: string;
  x: number;
  y: number;
}

/** <summary>What one frame of the layer needs.</summary> */
export interface NpcLayerFrame {
  lines: readonly NpcLaneLine[];
  systemById: ReadonlyMap<string, StarSystem>;
  project: (x: number, y: number, z: number) => Point | null;
  /** <summary>The hovered or selected system whose routes are drawn in full, or null.</summary> */
  focusId: string | null;
  /** <summary>True while the lens colours by NPC trade.</summary> */
  lens: boolean;
  /** <summary>The convoy under the pointer, whose route is drawn in full, or null.</summary> */
  hoverKey: string | null;
  /** <summary>The world point in the middle of the view; one world unit is one light year.</summary> */
  target: { x: number; z: number };
  nowMs: number;
}

/** <summary>An empty memory for a new map.</summary> */
export function newNpcLayerMemory(): NpcLayerMemory {
  return { alpha: new Map(), shown: new Set(), pickedAt: 0, drawnAt: 0 };
}

function rgbOf(hex: string): string {
  const value = parseInt(hex.slice(1), 16);
  return `${(value >> 16) & 255},${(value >> 8) & 255},${value & 255}`;
}

interface LanePath {
  at: (progress: number) => Point | null;
  start: number;
  end: number;
}

function pathOf(line: NpcLaneLine, frame: NpcLayerFrame): LanePath | null {
  const from = frame.systemById.get(line.fromId);
  const to = frame.systemById.get(line.toId);
  if (!from || !to) return null;
  const a = sysToWorld(from);
  const b = sysToWorld(to);
  const pa = frame.project(...a);
  const pb = frame.project(...b);
  if (!pa || !pb) return null;
  const length = Math.hypot(pb.sx - pa.sx, pb.sy - pa.sy) || 1;
  const sideX = (-(pb.sy - pa.sy) / length) * LANE_SIDE_PX;
  const sideY = ((pb.sx - pa.sx) / length) * LANE_SIDE_PX;
  return {
    at: progress => {
      const p = frame.project(a[0] + (b[0] - a[0]) * progress, a[1] + (b[1] - a[1]) * progress, a[2] + (b[2] - a[2]) * progress);
      return p && { sx: p.sx + sideX, sy: p.sy + sideY };
    },
    start: line.fromCharted ? 0 : 1 - NPC_STUB_SHARE,
    end: line.toCharted ? 1 : NPC_STUB_SHARE,
  };
}

function drawLine(ctx: CanvasRenderingContext2D, line: NpcLaneLine, path: LanePath, alpha: number, arrow: boolean): void {
  const p = path.at(path.start);
  const q = path.at(path.end);
  if (!p || !q) return;
  const rgb = rgbOf(line.color);
  if (line.fromCharted && line.toCharted) {
    ctx.strokeStyle = `rgba(${rgb},${alpha})`;
  } else {
    const gradient = ctx.createLinearGradient(p.sx, p.sy, q.sx, q.sy);
    gradient.addColorStop(0, `rgba(${rgb},${line.fromCharted ? alpha : 0})`);
    gradient.addColorStop(1, `rgba(${rgb},${line.toCharted ? alpha : 0})`);
    ctx.strokeStyle = gradient;
  }
  ctx.lineWidth = THIN_PX + line.weight * (THICK_PX - THIN_PX);
  ctx.beginPath();
  ctx.moveTo(p.sx, p.sy);
  ctx.lineTo(q.sx, q.sy);
  ctx.stroke();
  if (!arrow || Math.hypot(q.sx - p.sx, q.sy - p.sy) < ARROW_PX * 4) return;
  const middle = path.at((path.start + path.end) / 2);
  if (!middle) return;
  const angle = Math.atan2(q.sy - p.sy, q.sx - p.sx);
  ctx.fillStyle = `rgba(${rgb},${Math.min(1, alpha * 1.5)})`;
  ctx.beginPath();
  ctx.moveTo(middle.sx + Math.cos(angle) * ARROW_PX, middle.sy + Math.sin(angle) * ARROW_PX);
  ctx.lineTo(middle.sx + Math.cos(angle + 2.5) * ARROW_PX, middle.sy + Math.sin(angle + 2.5) * ARROW_PX);
  ctx.lineTo(middle.sx + Math.cos(angle - 2.5) * ARROW_PX, middle.sy + Math.sin(angle - 2.5) * ARROW_PX);
  ctx.closePath();
  ctx.fill();
}

function drawShip(ctx: CanvasRenderingContext2D, line: NpcLaneLine, at: Point, angle: number, alpha: number): void {
  const rgb = rgbOf(line.color);
  ctx.strokeStyle = `rgba(${rgb},${(alpha * 0.4).toFixed(3)})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(at.sx, at.sy);
  ctx.lineTo(at.sx - Math.cos(angle) * SHIP_TRAIL_PX, at.sy - Math.sin(angle) * SHIP_TRAIL_PX);
  ctx.stroke();
  ctx.fillStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.moveTo(at.sx + Math.cos(angle) * SHIP_PX * 1.6, at.sy + Math.sin(angle) * SHIP_PX * 1.6);
  ctx.lineTo(at.sx + Math.cos(angle + 2.4) * SHIP_PX * 1.2, at.sy + Math.sin(angle + 2.4) * SHIP_PX * 1.2);
  ctx.lineTo(at.sx + Math.cos(angle - 2.4) * SHIP_PX * 1.2, at.sy + Math.sin(angle - 2.4) * SHIP_PX * 1.2);
  ctx.closePath();
  ctx.fill();
  if (line.kind !== 'relief') return;
  ctx.strokeStyle = `rgba(${rgb},${(alpha * 0.8).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(at.sx, at.sy, RELIEF_RING_PX, 0, Math.PI * 2);
  ctx.stroke();
}

function labelFor(line: NpcLaneLine, path: LanePath, nearId: string | null): NpcRouteLabel | null {
  const atEnd = nearId !== line.toId;
  const point = path.at(atEnd ? path.end : path.start);
  const drop = (atEnd ? line.toCharted : line.fromCharted) ? LABEL_DROP_PX : STUB_LABEL_DROP_PX;
  return point && { text: `${line.goodName} ${compactNumber(line.flowPerHour)}/h`, color: line.color, x: point.sx, y: point.sy + drop };
}

/**
 * <summary>Draws NPC trade under the stars: the routes of the hovered or selected system, those the player shares, the busiest under the NPC trade lens, and a few dim convoys that give the map life.</summary>
 * <param name="memory">Kept by the map between frames and updated here.</param>
 * <returns>The convoys drawn, for hit testing, and the labels to place after the system names.</returns>
 */
export function drawNpcRoutes(ctx: CanvasRenderingContext2D, frame: NpcLayerFrame, memory: NpcLayerMemory): { hits: ShipHit[]; labels: NpcRouteLabel[] } {
  const { lines, focusId, lens, hoverKey, nowMs, target } = frame;
  const hoverLineId = hoverKey ? hoverKey.slice(0, hoverKey.lastIndexOf('#')) : null;
  const touchesFocus = (line: NpcLaneLine) => focusId !== null && (line.fromId === focusId || line.toId === focusId);
  const full = new Set<string>();
  const labels: NpcRouteLabel[] = [];
  const hits: ShipHit[] = [];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash([]);
  lines.forEach((line, index) => {
    const asked = touchesFocus(line) || line.id === hoverLineId;
    const strong = asked || (lens && focusId === null && index < LENS_FULL_ROUTES);
    if (strong) full.add(line.id);
    const alpha = strong ? FULL_ALPHA : line.shared ? SHARED_ALPHA : lens ? FAINT_ALPHA : 0;
    if (alpha === 0) return;
    const path = pathOf(line, frame);
    if (!path) return;
    drawLine(ctx, line, path, alpha, strong || line.shared);
    const label = asked ? labelFor(line, path, touchesFocus(line) ? focusId : null) : null;
    if (label) labels.push(label);
  });

  const distanceLy = (line: NpcLaneLine) => Math.min(...[line.fromCharted ? line.fromId : null, line.toCharted ? line.toId : null].map(id => {
    const system = id ? frame.systemById.get(id) : undefined;
    if (!system) return Infinity;
    const [x, , z] = sysToWorld(system);
    return Math.hypot(x - target.x, z - target.z);
  }));
  if (nowMs - memory.pickedAt > PICK_EVERY_MS || nowMs < memory.pickedAt) {
    memory.shown = new Set(ambientConvoys(lines, distanceLy, nowMs, memory.shown).map(convoy => convoy.key));
    memory.pickedAt = nowMs;
  }
  const step = Math.min(1, Math.max(0, nowMs - memory.drawnAt) / SHIP_FADE_MS);
  memory.drawnAt = nowMs;

  const flying = new Set<string>();
  const drawConvoy = ({ key, line, progress }: ShownConvoy, alpha: number) => {
    const path = pathOf(line, frame);
    const at = path?.at(progress);
    const ahead = path?.at(Math.min(1, progress + 0.02));
    if (!at || !ahead) return;
    const back = progress >= 0.98 ? path?.at(progress - 0.02) : null;
    const angle = back ? Math.atan2(at.sy - back.sy, at.sx - back.sx) : Math.atan2(ahead.sy - at.sy, ahead.sx - at.sx);
    drawShip(ctx, line, at, angle, alpha * convoyFade(line, progress));
    hits.push({ key, line, x: at.sx, y: at.sy });
  };
  for (const line of lines) {
    const strong = full.has(line.id);
    if (!strong && !line.offsets.some((_, index) => memory.shown.has(`${line.id}#${index}`) || memory.alpha.has(`${line.id}#${index}`))) continue;
    for (const convoy of ladenConvoys(line, nowMs)) {
      const wanted = memory.shown.has(convoy.key) ? 1 : 0;
      const was = memory.alpha.get(convoy.key) ?? 0;
      const level = wanted > was ? Math.min(1, was + step) : Math.max(0, was - step);
      if (level > 0) {
        memory.alpha.set(convoy.key, level);
        flying.add(convoy.key);
      }
      if (strong) drawConvoy(convoy, SHIP_FULL_ALPHA);
      else if (level > 0) drawConvoy(convoy, SHIP_ALPHA * level);
    }
  }
  for (const key of memory.alpha.keys()) if (!flying.has(key)) memory.alpha.delete(key);
  ctx.restore();
  return { hits, labels };
}

/** <summary>Writes route labels under the systems they belong to, each moved down until it is clear of the names and labels already placed.</summary> */
export function drawNpcLabels(ctx: CanvasRenderingContext2D, labels: readonly NpcRouteLabel[], placed: Box[]): void {
  if (labels.length === 0) return;
  ctx.save();
  ctx.font = LABEL_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    const half = ctx.measureText(label.text).width / 2 + 3;
    for (let row = 0; row < LABEL_TRIES; row++) {
      const y = label.y + row * LABEL_LINE_PX;
      const box = { left: label.x - half, right: label.x + half, top: y - LABEL_LINE_PX / 2 + 0.5, bottom: y + LABEL_LINE_PX / 2 - 0.5 };
      if (placed.some(other => boundsOverlap(box, other))) continue;
      placed.push(box);
      ctx.fillStyle = 'rgba(3,6,18,0.72)';
      ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, label.x, y);
      break;
    }
  }
  ctx.restore();
}

/** <summary>The convoy under a point of the map, or null.</summary> */
export function shipAt(hits: readonly ShipHit[], x: number, y: number): ShipHit | null {
  let best: ShipHit | null = null;
  let bestDistance = SHIP_HIT_PX;
  for (const hit of hits) {
    const distance = Math.hypot(hit.x - x, hit.y - y);
    if (distance <= bestDistance) {
      best = hit;
      bestDistance = distance;
    }
  }
  return best;
}

/** <summary>Draws the box that says whose convoy the pointer is on, what it carries and where it is going.</summary> */
export function drawShipTip(ctx: CanvasRenderingContext2D, line: NpcLaneLine, x: number, y: number, width: number, height: number): void {
  const rows: Array<{ text: string; font: string; color: string }> = [
    { text: line.kind === 'relief' ? `${line.corpLabel}, relief convoy` : line.corpLabel, font: `600 11px ${TIP_FONT}`, color: line.color },
    { text: `${line.goodName}, ${Math.max(1, Math.round(line.load)).toLocaleString()} units`, font: `11px ${TIP_FONT}`, color: '#e2e8f0' },
    { text: line.toCharted ? `To ${line.toName}` : 'To an uncharted system', font: `11px ${TIP_FONT}`, color: '#e2e8f0' },
    { text: 'Click to open the corporation', font: `10px ${TIP_FONT}`, color: '#94a3b8' },
  ];
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const boxWidth = Math.max(...rows.map(row => {
    ctx.font = row.font;
    return ctx.measureText(row.text).width;
  })) + TIP_PAD_PX * 2;
  const boxHeight = rows.length * 14 + 10;
  const left = Math.min(width - boxWidth - 4, x + TIP_GAP_PX);
  const top = Math.min(height - boxHeight - 4, y + TIP_GAP_PX);
  ctx.fillStyle = 'rgba(3,6,18,0.94)';
  ctx.strokeStyle = `rgba(${rgbOf(line.color)},0.6)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, boxWidth, boxHeight, 6);
  ctx.fill();
  ctx.stroke();
  rows.forEach((row, index) => {
    ctx.font = row.font;
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, left + TIP_PAD_PX, top + 6 + index * 14);
  });
  ctx.restore();
}
