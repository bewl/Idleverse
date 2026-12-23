import { SPACE_NAME } from '@/game/words';
import type { ShipClass } from '@/types/game.types';
import { hullImage, stationImage } from '@/ui/scene/system/chartArt';
import { CHART_EDGE, ROCK_STRIDE, between, onOrbit, selectionKey, type ChartBelt, type ChartGate, type ChartPoint, type SystemChartModel, type SystemSelection } from '@/ui/scene/system/chartModel';
import type { ChartView, ScreenPoint } from '@/ui/scene/system/chartCamera';
import { legAlong, type FleetLeg, type LaneTrader } from '@/game/selectors/systemLanes';
import type { SkyView } from '@/ui/scene/backdropPaint';
import { coreSprite, glowSprite } from '@/ui/scene/starSprites';

/** <summary>A station, fleet or signal pinned above the orbit plane.</summary> */
export interface ChartMarker {
  selection: SystemSelection;
  glyph: 'station' | 'outpost' | 'fleet' | 'signal' | 'site';
  at: ChartPoint;
  lift: number;
  color: string;
  label: string;
  detail: string;
  /** <summary>How much of a signal's scan is done, 0 to 1. Null when it is not being scanned.</summary> */
  scan: number | null;
  /** <summary>The hull a waiting fleet is drawn as.</summary> */
  hull?: ShipClass;
  /** <summary>The lane a fleet is flying along, or null when it is not moving.</summary> */
  leg: FleetLeg | null;
}

/** <summary>What a belt looks like now: the share of each ore left, and whether the corporation can mine it.</summary> */
export interface BeltLook {
  /** <summary>The belt's name without the system's.</summary> */
  name: string;
  left: Record<string, number>;
  locked: Record<string, boolean>;
  detail: string;
  tone: string;
}

/** <summary>A box on screen, in pixels.</summary> */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** <summary>A place on screen the pointer can hit. The key is a pick's key, or starts with "trader:" for an NPC convoy.</summary> */
export interface ChartHit {
  key: string;
  selection: SystemSelection | null;
  x: number;
  y: number;
  radius: number;
  /** <summary>True for wide areas such as belts, which only count when nothing smaller is hit.</summary> */
  soft: boolean;
  /** <summary>True for a star in the sky, which gives way to anything inside the system except wide areas.</summary> */
  sky?: boolean;
}

/** <summary>Everything one frame of the chart shows.</summary> */
export interface ChartFrame {
  chart: SystemChartModel;
  gates: ChartGate[];
  markers: ChartMarker[];
  traders: LaneTrader[];
  belts: Record<string, BeltLook>;
  selected: string | null;
  hovered: string | null;
  /** <summary>Panels lying over the chart, where no label is placed.</summary> */
  covers: ScreenBox[];
  nowMs: number;
  /** <summary>How much of the galaxy behind the chart is hidden, from 0 to 1. Pins, lanes and names come in with it.</summary> */
  cover: number;
  /** <summary>The galaxy's sky behind the system, or null while none of it shows.</summary> */
  sky: SkyView | null;
}

interface Word {
  key: string;
  x: number;
  y: number;
  gap: number;
  text: string;
  detail: string;
  color: string;
  rank: number;
  /** <summary>True for places outside the system, whose names are small and grey and say nothing more until pointed at.</summary> */
  outside: boolean;
}

const SELECTED = '#fbbf24';
const HOVERED = 'rgba(226,232,240,0.8)';
const EDGE_RGB = '96,165,220';
const LANE_RGB = '250,204,21';
const QUIET_RGB = '148,163,184';
const SIGNAL = '#c4b5fd';
const SCAN_RADIUS = 30;
const STATION_WIDE = 56;
const OUTPOST_WIDE = 42;
const HULL_WIDE = 38;
const TWO_PI = Math.PI * 2;
const LABEL_FONT = '600 11.5px "JetBrains Mono", ui-monospace, monospace';
const DETAIL_FONT = '400 11px "JetBrains Mono", ui-monospace, monospace';
const DETAIL_COLOR = '#94a3b8';
const NAMES_FROM = 0.35;
const SKY_HIT_PX = 11;
const OUTSIDE_FONT = '400 10px "JetBrains Mono", ui-monospace, monospace';
const OUTSIDE_COLOR = '#7c8aa0';
const OUTSIDE_RANK = 7;
const PLANE_SHADE = 0.78;
const STAR_GLOW = 0.36;
const STAR_GLOW_WIDTH = 4.4;

function rgba(rgb: string, alpha: number): string {
  return `rgba(${rgb},${alpha.toFixed(3)})`;
}

class ChartPainter {
  readonly hits: ChartHit[] = [];
  private readonly words: Word[] = [];
  private readonly kept: ScreenBox[] = [];
  private fade = 1;
  private readonly close: number;
  private readonly rim: Array<{ x: number; y: number }>;

  constructor(private readonly ctx: CanvasRenderingContext2D, private readonly view: ChartView, private readonly frame: ChartFrame) {
    this.close = 0.6 + 0.4 * frame.cover;
    this.rim = Array.from({ length: 72 }, (_, step) => view.project(onOrbit(CHART_EDGE, (step / 72) * TWO_PI))).filter(point => point !== null);
  }

  paint(): ChartHit[] {
    const { cover } = this.frame;
    this.layer(cover);
    this.background();
    this.sky();
    this.layer(1);
    this.plane();
    this.layer(cover);
    this.lanes();
    this.layer(1);
    for (const belt of this.frame.chart.belts) this.belt(belt);
    this.star();
    this.planets();
    this.layer(cover);
    this.traders();
    this.gates();
    for (const marker of this.frame.markers) this.marker(marker);
    this.layer(Math.max(0, (cover - NAMES_FROM) / (1 - NAMES_FROM)));
    this.labels();
    this.layer(1);
    return this.hits;
  }

  private layer(fade: number): void {
    this.fade = fade;
    this.alpha(1);
  }

  private alpha(value: number): void {
    this.ctx.globalAlpha = value * this.fade;
  }

  private behindPlane({ x, y }: { x: number; y: number }): boolean {
    let inside = false;
    for (let index = 0, last = this.rim.length - 1; index < this.rim.length; last = index, index += 1) {
      const a = this.rim[index];
      const b = this.rim[last];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  private lit(key: string): boolean {
    return this.frame.selected === key || this.frame.hovered === key;
  }

  private glow(x: number, y: number, radius: number, color: string, alpha: number): void {
    this.alpha(alpha);
    this.ctx.drawImage(glowSprite(color), x - radius, y - radius, radius * 2, radius * 2);
    this.alpha(1);
  }

  private core(x: number, y: number, radius: number, color: string): void {
    this.ctx.drawImage(coreSprite(color), x - radius, y - radius, radius * 2, radius * 2);
  }

  private circle(x: number, y: number, radius: number, color: string, width: number, from = 0, to = TWO_PI): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, from, to);
    this.ctx.stroke();
  }

  private line(from: ChartPoint, to: ChartPoint, color: string, width: number): void {
    const a = this.view.project(from);
    const b = this.view.project(to);
    if (a && b) this.stroke(a, b, color, width);
  }

  private stroke(a: { x: number; y: number }, b: { x: number; y: number }, color: string, width: number): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.beginPath();
    this.ctx.moveTo(a.x, a.y);
    this.ctx.lineTo(b.x, b.y);
    this.ctx.stroke();
  }

  private traceOrbit(radius: number): void {
    this.ctx.beginPath();
    let open = false;
    for (let step = 0; step <= 120; step += 1) {
      const point = this.view.project(onOrbit(radius, (step / 120) * TWO_PI));
      if (!point) open = false;
      else if (open) this.ctx.lineTo(point.x, point.y);
      else {
        this.ctx.moveTo(point.x, point.y);
        open = true;
      }
    }
  }

  private orbit(radius: number, color: string, width = 1): void {
    this.traceOrbit(radius);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.stroke();
  }

  private say(key: string, at: { x: number; y: number }, gap: number, text: string, detail: string, color: string, rank: number, outside = false): void {
    this.words.push({ key, x: at.x, y: at.y, gap, text, detail, color, rank: this.lit(key) ? 0 : rank, outside });
  }

  private target(selection: SystemSelection, at: { x: number; y: number }, radius: number): string {
    const key = selectionKey(selection);
    this.hits.push({ key, selection, x: at.x, y: at.y, radius: Math.max(16, radius + 6), soft: false });
    if (this.lit(key)) this.circle(at.x, at.y, radius + 7, this.frame.selected === key ? SELECTED : HOVERED, 1.5);
    return key;
  }

  private background(): void {
    const { ctx, view, frame } = this;
    if (this.fade > 0 && frame.sky) ctx.drawImage(frame.sky.picture, 0, 0, view.width, view.height);
  }

  private sky(): void {
    const { frame, view } = this;
    if (!frame.sky || this.fade <= 0) return;
    const lanes = new Set(frame.gates.map(gate => gate.neighbour.id));
    for (const { system, x, y, radius } of frame.sky.stars) {
      if (x < 0 || x > view.width || y < 0 || y > view.height || this.behindPlane({ x, y })) continue;
      const key = `gate:${system.id}`;
      this.hits.push({ key, selection: { kind: 'gate', id: system.id }, x, y, radius: Math.max(SKY_HIT_PX, radius + 4), soft: false, sky: true });
      const lit = this.lit(key);
      if (!lit) continue;
      this.circle(x, y, radius + 6, frame.selected === key ? SELECTED : HOVERED, 1.5);
      if (!lanes.has(system.id)) this.say(key, { x, y }, radius + 7, system.name, `${system.distanceLy.toFixed(1)} ly`, '#cbd5e1', OUTSIDE_RANK, true);
    }
  }

  private plane(): void {
    this.traceOrbit(CHART_EDGE);
    this.ctx.fillStyle = `rgba(2,5,14,${(PLANE_SHADE * this.frame.cover).toFixed(3)})`;
    this.ctx.fill();
    this.ctx.fillStyle = 'rgba(56,130,190,0.045)';
    this.ctx.fill();
    this.orbit(CHART_EDGE, rgba(EDGE_RGB, 0.42 * this.close));
    for (let tick = 0; tick < 24; tick += 1) {
      const angle = (tick / 24) * TWO_PI;
      this.line(onOrbit(CHART_EDGE - 6, angle), onOrbit(tick % 6 ? CHART_EDGE : CHART_EDGE + 10, angle), rgba(EDGE_RGB, 0.4 * this.close), 1);
    }
    for (const planet of this.frame.chart.planets) {
      this.orbit(planet.orbit, this.lit(`body:${planet.body.id}`) ? 'rgba(226,232,240,0.5)' : rgba(QUIET_RGB, 0.2 * this.close));
    }
  }

  private gateOf(neighbourId: string): ChartGate | null {
    return this.frame.gates.find(gate => gate.neighbour.id === neighbourId) ?? null;
  }

  private lanes(): void {
    const busy = new Set(this.frame.traders.map(trader => trader.neighbourId));
    const flown = new Map(this.frame.markers.flatMap(marker => (marker.leg ? [[marker.leg.neighbourId, marker.color] as const] : [])));
    for (const gate of this.frame.gates) {
      const lit = this.lit(`gate:${gate.neighbour.id}`);
      const { station } = this.frame.chart;
      this.line(station, gate.at, lit ? rgba(LANE_RGB, 0.7) : busy.has(gate.neighbour.id) ? rgba(LANE_RGB, 0.22 * this.close) : rgba(QUIET_RGB, 0.1 * this.close), 1);
      const color = flown.get(gate.neighbour.id);
      if (color) {
        this.alpha(0.55);
        this.line(station, gate.at, color, 1.2);
        this.alpha(1);
      }
      const star = this.frame.sky?.stars.find(entry => entry.system.id === gate.neighbour.id);
      const edge = this.view.project(gate.at);
      if (star && edge && !this.behindPlane(star)) this.stroke(edge, star, rgba(QUIET_RGB, lit ? 0.55 : 0.16), 1);
      else this.line(gate.at, gate.far, rgba(QUIET_RGB, lit ? 0.5 : 0.2), 1);
    }
  }

  private belt(belt: ChartBelt): void {
    const { ctx, view, frame } = this;
    const selection: SystemSelection = { kind: 'body', id: belt.body.id };
    const key = selectionKey(selection);
    const look = frame.belts[belt.body.id];
    const lit = this.lit(key);
    if (lit) {
      const color = frame.selected === key ? 'rgba(251,191,36,0.55)' : 'rgba(226,232,240,0.35)';
      this.orbit(belt.orbit - belt.halfWidth - 2, color);
      this.orbit(belt.orbit + belt.halfWidth + 2, color);
    }
    for (const band of belt.bands) {
      const left = Math.max(0.05, look?.left[band.beltId] ?? 1);
      const strength = (look?.locked[band.beltId] ? 0.42 : 0.95) * (lit ? 1.25 : 1) * this.close;
      ctx.fillStyle = band.color;
      for (let index = 0; index < band.rocks.length; index += ROCK_STRIDE) {
        if (band.rocks[index + 5] > left) continue;
        const point = view.project([band.rocks[index], band.rocks[index + 1], band.rocks[index + 2]]);
        if (!point || point.x < 0 || point.y < 0 || point.x > view.width || point.y > view.height) continue;
        const size = Math.max(1, band.rocks[index + 4] * Math.min(1.7, point.scale));
        this.alpha(Math.min(1, band.rocks[index + 3] * point.near * strength));
        ctx.fillRect(point.x, point.y, size, size);
      }
    }
    this.alpha(1);
    for (let step = 0; step < 90; step += 1) {
      const point = view.project(onOrbit(belt.orbit, (step / 90) * TWO_PI));
      if (point) this.hits.push({ key, selection, x: point.x, y: point.y, radius: Math.max(9, belt.halfWidth * point.scale), soft: true });
    }
    const front = Math.PI / 2 - view.camera.theta + (belt.orbit > 250 ? -0.2 : 0.25);
    const spot = view.project(onOrbit(belt.orbit + belt.halfWidth + 12, front));
    if (spot) this.say(key, spot, 4, look?.name ?? belt.body.name, look?.detail ?? '', look?.tone ?? '#e2e8f0', 5);
  }

  private star(): void {
    const { starColor, starType } = this.frame.chart;
    const at = this.view.project([0, 0, 0]);
    if (!at) return;
    const size = Math.max(5, Math.min(11, 7 * at.scale));
    this.glow(at.x, at.y, size * STAR_GLOW_WIDTH, starColor, STAR_GLOW);
    if (starType === 'black-hole') {
      this.ctx.fillStyle = '#000004';
      this.ctx.beginPath();
      this.ctx.arc(at.x, at.y, size, 0, TWO_PI);
      this.ctx.fill();
      this.circle(at.x, at.y, size, '#d8b4fe', 1.6);
    } else {
      this.core(at.x, at.y, size, starColor);
    }
    this.alpha(0.28);
    this.circle(at.x, at.y, size * 2.2, starColor, 1);
    this.alpha(1);
  }

  private planets(): void {
    const { ctx, view } = this;
    const sun = view.project([0, 0, 0]);
    for (const planet of this.frame.chart.planets) {
      const at = view.project(planet.at);
      if (!at) continue;
      const radius = Math.max(3, planet.size * Math.min(2.2, at.scale));
      const toSun = sun ? Math.atan2(sun.y - at.y, sun.x - at.x) : 0;
      this.alpha(this.close);
      ctx.beginPath();
      ctx.arc(at.x, at.y, radius, 0, TWO_PI);
      ctx.fillStyle = '#060a15';
      ctx.fill();
      ctx.save();
      ctx.clip();
      const shine = radius * 1.5;
      const litX = at.x + Math.cos(toSun) * radius;
      const litY = at.y + Math.sin(toSun) * radius;
      ctx.drawImage(glowSprite(planet.body.color), litX - shine, litY - shine, shine * 2, shine * 2);
      ctx.restore();
      this.alpha(this.close);
      this.circle(at.x, at.y, radius, 'rgba(148,163,184,0.4)', 1);
      this.circle(at.x, at.y, radius, planet.body.color, 1.6, toSun - 1.25, toSun + 1.25);
      for (let moon = 0; moon < planet.moons; moon += 1) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(at.x + (radius + 5) * Math.cos(0.8 + moon), at.y - (radius + 5) * Math.sin(0.8 + moon), 2, 2);
      }
      this.alpha(1);
      const key = this.target({ kind: 'body', id: planet.body.id }, at, radius);
      this.say(key, at, radius + 6, planet.body.name, `${(planet.body.orbitRadius / 100).toFixed(1)} AU`, '#cbd5e1', 6);
    }
  }

  private traders(): void {
    for (const trader of this.frame.traders) {
      const gate = this.gateOf(trader.neighbourId);
      const at = gate && this.view.project(between(this.frame.chart.station, gate.at, trader.along));
      if (!at) continue;
      const key = `trader:${trader.key}`;
      const size = this.frame.hovered === key ? 4 : trader.laden ? 2.6 : 1.8;
      this.alpha(at.near * (trader.laden ? 1 : 0.55) * this.close);
      this.ctx.fillStyle = trader.color;
      this.ctx.fillRect(at.x - size / 2, at.y - size / 2, size, size);
      this.alpha(1);
      this.hits.push({ key, selection: null, x: at.x, y: at.y, radius: 9, soft: false });
      if (this.frame.hovered === key) this.say(key, at, 9, trader.corpLabel, trader.laden ? `${trader.goodName}, ${trader.outbound ? 'leaving' : 'arriving'}` : 'flying empty', '#e2e8f0', 0);
    }
  }

  private gates(): void {
    for (const { neighbour, at, far } of this.frame.gates) {
      const point = this.view.project(at);
      if (!point) continue;
      this.exit(point, this.view.project(far), this.lit(`gate:${neighbour.id}`));
      const key = this.target({ kind: 'gate', id: neighbour.id }, point, 4);
      const security = neighbour.charted && neighbour.security !== 'highsec' ? `, ${SPACE_NAME[neighbour.security]}` : '';
      this.say(key, point, 11, neighbour.name, `${neighbour.distanceLy.toFixed(1)} ly${security}`, '#cbd5e1', neighbour.charted ? OUTSIDE_RANK : OUTSIDE_RANK + 1, true);
    }
  }

  private exit(at: { x: number; y: number }, far: { x: number; y: number } | null, lit: boolean): void {
    const { ctx } = this;
    const angle = far ? Math.atan2(far.y - at.y, far.x - at.x) : 0;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(angle);
    ctx.strokeStyle = lit ? '#e2e8f0' : rgba(QUIET_RGB, 0.75);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-2, -4);
    ctx.lineTo(3, 0);
    ctx.lineTo(-2, 4);
    ctx.stroke();
    ctx.restore();
  }

  private pin(at: ChartPoint, lift: number, color: string): ScreenPoint | null {
    const { ctx } = this;
    const foot = this.view.project(at);
    const top = this.view.project([at[0], at[1] + lift, at[2]]);
    if (!foot || !top) return null;
    this.alpha(0.5);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y, 4, 2, 0, 0, TWO_PI);
    ctx.stroke();
    this.alpha(1);
    return top;
  }

  private marker(marker: ChartMarker): void {
    const { chart, nowMs } = this.frame;
    const gate = marker.leg ? this.gateOf(marker.leg.neighbourId) : null;
    const place = marker.leg && gate ? between(chart.station, gate.at, legAlong(marker.leg, nowMs)) : marker.at;
    const top = this.pin(place, marker.lift, marker.color);
    if (!top) return;
    if (marker.glyph === 'signal' || marker.glyph === 'site') {
      this.signal(marker, top);
      return;
    }
    const picture = marker.glyph !== 'fleet' ? stationImage() : marker.hull && !marker.leg ? hullImage(marker.hull) : null;
    const wide = marker.glyph === 'station' ? STATION_WIDE : marker.glyph === 'outpost' ? OUTPOST_WIDE : HULL_WIDE;
    this.glow(top.x, top.y, picture ? wide * 0.55 : marker.glyph === 'fleet' ? 16 : 18, marker.color, 0.5);
    if (picture) {
      const high = (wide * picture.naturalHeight) / picture.naturalWidth;
      this.ctx.drawImage(picture, top.x - wide / 2, top.y - high / 2, wide, high);
    } else if (marker.glyph === 'fleet') {
      let heading = -0.55;
      if (marker.leg && gate) {
        const from = this.view.project(marker.leg.outbound ? chart.station : gate.at);
        const to = this.view.project(marker.leg.outbound ? gate.at : chart.station);
        if (from && to) heading = Math.atan2(to.y - from.y, to.x - from.x);
      }
      this.ship(top, marker.color, heading);
    } else {
      this.building(top, marker.color, marker.glyph);
    }
    const key = this.target(marker.selection, top, picture ? wide * 0.42 : marker.glyph === 'fleet' ? 8 : 9);
    this.say(key, top, picture ? wide / 2 + 5 : marker.glyph === 'fleet' ? 13 : 15, marker.label, marker.detail, marker.color, marker.glyph === 'fleet' ? 2 : 1);
  }

  private ship(at: { x: number; y: number }, color: string, heading: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(heading);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, 4.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private building(at: { x: number; y: number }, color: string, glyph: 'station' | 'outpost'): void {
    const { ctx } = this;
    const sides = glyph === 'station' ? 6 : 4;
    ctx.beginPath();
    for (let side = 0; side < sides; side += 1) {
      const angle = (side / sides) * TWO_PI + (glyph === 'station' ? Math.PI / 6 : 0);
      ctx.lineTo(at.x + 8 * Math.cos(angle), at.y + 8 * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fillStyle = '#05070f';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(at.x - 2, at.y - 2, 4, 4);
  }

  private signal(marker: ChartMarker, at: { x: number; y: number }): void {
    const { ctx } = this;
    const found = marker.glyph === 'site';
    const done = found ? 1 : Math.max(0, Math.min(1, marker.scan ?? 0));
    const spread = found ? 0 : 7 + 20 * (1 - done);
    const drift = this.frame.nowMs / 9000;
    this.glow(at.x, at.y, 14 + spread * 0.9, '#a78bfa', 0.4);
    ctx.fillStyle = SIGNAL;
    if (!found) {
      for (let speck = 0; speck < 70; speck += 1) {
        const reach = spread * Math.sqrt((speck * 0.618034) % 1);
        const angle = speck * 2.399963 + drift;
        this.alpha(0.25 + ((speck * 0.7548) % 1) * 0.6);
        ctx.fillRect(at.x + reach * Math.cos(angle), at.y + reach * Math.sin(angle), 1.3, 1.3);
      }
      this.alpha(1);
    }
    ctx.beginPath();
    ctx.moveTo(at.x, at.y - 5);
    ctx.lineTo(at.x + 5, at.y);
    ctx.lineTo(at.x, at.y + 5);
    ctx.lineTo(at.x - 5, at.y);
    ctx.closePath();
    if (found) ctx.fill();
    else {
      ctx.strokeStyle = SIGNAL;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    const ringed = marker.scan !== null && !found;
    if (ringed) {
      this.circle(at.x, at.y, SCAN_RADIUS, 'rgba(196,181,253,0.22)', 2.5);
      if (done > 0) this.circle(at.x, at.y, SCAN_RADIUS, SIGNAL, 2.5, -Math.PI / 2, -Math.PI / 2 + TWO_PI * done);
    }
    if (ringed) this.kept.push({ left: at.x - SCAN_RADIUS, top: at.y - SCAN_RADIUS, right: at.x + SCAN_RADIUS, bottom: at.y + SCAN_RADIUS });
    const radius = ringed ? SCAN_RADIUS : found ? 8 : 16;
    const key = this.target(marker.selection, at, radius);
    this.say(key, at, radius + 9, marker.label, marker.detail, '#ddd6fe', 3);
  }

  private labels(): void {
    if (this.fade <= 0) return;
    const { ctx, view, frame } = this;
    const taken: ScreenBox[] = [...frame.covers, ...this.kept];
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    const middle = view.project([0, 0, 0])?.x ?? view.width / 2;
    for (const word of this.words.sort((a, b) => a.rank - b.rank)) {
      const quiet = word.outside && word.rank !== 0;
      ctx.font = quiet ? OUTSIDE_FONT : LABEL_FONT;
      const nameWidth = ctx.measureText(word.text).width;
      ctx.font = DETAIL_FONT;
      const width = quiet ? nameWidth : Math.max(nameWidth, ctx.measureText(word.detail).width);
      const half = quiet ? 7 : 14;
      const spots = [
        [word.x + word.gap, word.y],
        [word.x - word.gap - width, word.y],
        [word.x - width / 2, word.y - word.gap - 14],
        [word.x - width / 2, word.y + word.gap + 14],
      ];
      if (word.outside && word.x < middle) spots.unshift(...spots.splice(1, 1));
      const fits = ([x, y]: number[]) => x > 6 && x + width < view.width - 6 && y > 16 && y < view.height - 16
        && !taken.some(box => x < box.right && box.left < x + width + 6 && y - half - 1 < box.bottom && box.top < y + half + 1);
      const spot = spots.find(fits) ?? (word.rank === 0 ? spots[word.x > view.width / 2 ? 1 : 0] : null);
      if (!spot) continue;
      const [x, y] = spot;
      taken.push({ left: x - 4, top: y - half, right: x + width + 4, bottom: y + half });
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(0,0,8,0.9)';
      if (quiet) {
        ctx.font = OUTSIDE_FONT;
        ctx.strokeText(word.text, x, y);
        ctx.fillStyle = OUTSIDE_COLOR;
        ctx.fillText(word.text, x, y);
        continue;
      }
      ctx.font = LABEL_FONT;
      ctx.strokeText(word.text, x, y - 6);
      ctx.fillStyle = word.color;
      ctx.fillText(word.text, x, y - 6);
      ctx.font = DETAIL_FONT;
      ctx.strokeText(word.detail, x, y + 7);
      ctx.fillStyle = DETAIL_COLOR;
      ctx.fillText(word.detail, x, y + 7);
    }
  }
}

/** <summary>Draws one frame of a system's chart.</summary> <returns>What the pointer can hit in that frame.</returns> */
export function paintChart(ctx: CanvasRenderingContext2D, view: ChartView, frame: ChartFrame): ChartHit[] {
  return new ChartPainter(ctx, view, frame).paint();
}

/** <summary>What is under a point on screen: the closest small thing, or else the belt there.</summary> */
export function hitAt(hits: readonly ChartHit[], x: number, y: number): ChartHit | null {
  let best: ChartHit | null = null;
  let bestScore = Infinity;
  for (const hit of hits) {
    const distance = Math.hypot(hit.x - x, hit.y - y);
    if (distance > hit.radius) continue;
    const score = distance + (hit.soft ? 1000 : hit.sky ? 500 : 0);
    if (score < bestScore) {
      best = hit;
      bestScore = score;
    }
  }
  return best;
}
