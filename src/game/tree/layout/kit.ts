/** <summary>A point of the drawing board: x to the right, y down, the middle of the tree at zero.</summary> */
export type Point = readonly [x: number, y: number];

/** <summary>How strong a line is: the reinforced main structure, or the web between it.</summary> */
export type Weight = 'main' | 'web';

/** <summary>What a marked place holds.</summary> */
export type MarkKind = 'start' | 'notable' | 'cornerstone';

/** <summary>A line of a drawing. Skills are set along it at even distances, and wherever it meets another line they share a skill.</summary> */
export interface Stroke {
  points: Point[];
  /** <summary>True when the points are samples of a curve, so only its ends are corners.</summary> */
  curved: boolean;
  weight: Weight;
  formation: string;
  /** <summary>The distance between skills to aim for.</summary> */
  gap: number;
  /** <summary>True for a line without skills along it.</summary> */
  bare: boolean;
}

/** <summary>A place of a drawing that has to become a certain kind of node.</summary> */
export interface Mark {
  at: Point;
  kind: MarkKind;
}

/** <summary>A line that is only drawn: it has no skills and joins nothing.</summary> */
export interface Ornament {
  points: Point[];
  curved: boolean;
}

/** <summary>A node made from a drawing.</summary> */
export interface PlannedNode {
  x: number;
  y: number;
  mark: MarkKind | null;
  formations: Set<string>;
}

/** <summary>A link made from a drawing, with the samples of its curve.</summary> */
export interface PlannedLink {
  a: number;
  b: number;
  weight: Weight;
  path: Point[];
  curved: boolean;
}

/** <summary>Every node and link of a drawing.</summary> */
export interface Plan {
  nodes: PlannedNode[];
  links: PlannedLink[];
}

const SAMPLE = 6;
const SNAP = 9;

const between = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** <summary>The point at an angle in degrees, clockwise from the right, and a distance from another.</summary> */
export function polar(center: Point, angle: number, distance: number): Point {
  const turn = angle * Math.PI / 180;
  return [center[0] + Math.cos(turn) * distance, center[1] + Math.sin(turn) * distance];
}

/** <summary>The corners of a regular polygon.</summary>
 * <param name="first">The angle of the first corner in degrees.</param>
 */
export function corners(center: Point, count: number, radius: number, first: number): Point[] {
  return Array.from({ length: count }, (_, i) => polar(center, first + i * 360 / count, radius));
}

/** <summary>A drawing board: a tree's lines, marked places and ornaments, in the order they were drawn.</summary> */
export class Sketch {
  readonly strokes: Stroke[] = [];
  readonly marks: Mark[] = [];
  readonly ornaments: Ornament[] = [];
  private formation = '';
  private readonly gap: number;

  constructor(gap: number) {
    this.gap = gap;
  }

  /** <summary>Names the formation that the next lines belong to.</summary> */
  part(formation: string): void {
    this.formation = formation;
  }

  /** <summary>Straight lines from point to point.</summary> */
  line(weight: Weight, points: readonly Point[], options: Partial<Pick<Stroke, 'gap' | 'bare'>> = {}): void {
    this.strokes.push({ points: [...points], curved: false, weight, formation: this.formation, gap: this.gap, bare: false, ...options });
  }

  /** <summary>Straight lines from point to point and back to the first.</summary> */
  loop(weight: Weight, points: readonly Point[], options: Partial<Pick<Stroke, 'gap' | 'bare'>> = {}): void {
    this.line(weight, [...points, points[0]], options);
  }

  /** <summary>A curve through every point a function gives from 0 to 1.</summary> */
  curve(weight: Weight, at: (share: number) => Point, options: Partial<Pick<Stroke, 'gap' | 'bare'>> = {}): void {
    this.strokes.push({ points: sampled(at), curved: true, weight, formation: this.formation, gap: this.gap, bare: false, ...options });
  }

  /** <summary>Part of a circle, from one angle to another in degrees.</summary> */
  arc(weight: Weight, center: Point, radius: number, from: number, to: number, options: Partial<Pick<Stroke, 'gap' | 'bare'>> = {}): void {
    this.curve(weight, share => polar(center, from + (to - from) * share, radius), options);
  }

  /** <summary>Marks a place that has to hold a certain kind of node.</summary> */
  mark(kind: MarkKind, ...places: readonly Point[]): void {
    for (const at of places) this.marks.push({ at, kind });
  }

  /** <summary>Lines that are only drawn.</summary> */
  ornament(points: readonly Point[], closed = false): void {
    this.ornaments.push({ points: closed ? [...points, points[0]] : [...points], curved: false });
  }

  /** <summary>A curve that is only drawn.</summary> */
  flourish(at: (share: number) => Point): void {
    this.ornaments.push({ points: sampled(at), curved: true });
  }
}

function sampled(at: (share: number) => Point): Point[] {
  const rough = Array.from({ length: 65 }, (_, i) => at(i / 64));
  const count = Math.max(8, Math.ceil(lengthOf(rough) / SAMPLE));
  return Array.from({ length: count + 1 }, (_, i) => at(i / count));
}

const endOf = (points: readonly Point[]): Point => points[points.length - 1];

function lengthOf(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += between(points[i - 1], points[i]);
  return total;
}

function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const turn = rx * sy - ry * sx;
  if (Math.abs(turn) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / turn;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / turn;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? [a[0] + rx * t, a[1] + ry * t] : null;
}

/** <summary>Every place where two lines cross or touch.</summary> */
export function meetings(first: readonly Point[], second: readonly Point[], same: boolean): Point[] {
  const found: Point[] = [];
  for (let i = 1; i < first.length; i++) {
    const [ax, ay] = first[i - 1];
    const [bx, by] = first[i];
    const left = Math.min(ax, bx);
    const right = Math.max(ax, bx);
    const top = Math.min(ay, by);
    const bottom = Math.max(ay, by);
    for (let j = same ? i + 2 : 1; j < second.length; j++) {
      const c = second[j - 1];
      const d = second[j];
      if (Math.max(c[0], d[0]) < left || Math.min(c[0], d[0]) > right || Math.max(c[1], d[1]) < top || Math.min(c[1], d[1]) > bottom) continue;
      const at = crossing(first[i - 1], first[i], c, d);
      if (at) found.push(at);
    }
  }
  return found;
}

function nearestOn(points: readonly Point[], at: Point): Array<{ along: number; away: number }> {
  const close: Array<{ along: number; away: number }> = [];
  let walked = 0;
  let last: { along: number; away: number } | null = null;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const dx = points[i][0] - ax;
    const dy = points[i][1] - ay;
    const long = Math.hypot(dx, dy);
    const share = long === 0 ? 0 : Math.max(0, Math.min(1, ((at[0] - ax) * dx + (at[1] - ay) * dy) / long / long));
    const away = Math.hypot(ax + dx * share - at[0], ay + dy * share - at[1]);
    if (away <= SNAP) {
      if (!last || away < last.away) last = { along: walked + long * share, away };
    } else if (last) {
      close.push(last);
      last = null;
    }
    walked += long;
  }
  if (last) close.push(last);
  return close;
}

function pieceOf(points: readonly Point[], from: number, to: number, start: Point, end: Point): Point[] {
  const piece: Point[] = [start];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    walked += between(points[i - 1], points[i]);
    if (walked > from + 1 && walked < to - 1) piece.push(points[i]);
  }
  piece.push(end);
  return piece;
}

function split(points: readonly Point[], count: number): Point[][] {
  const each = lengthOf(points) / count;
  const parts: Point[][] = [];
  let part: Point[] = [points[0]];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    let from = points[i - 1];
    let left = between(from, points[i]);
    while (parts.length < count - 1 && walked + left >= each) {
      const share = (each - walked) / left;
      const cut: Point = [from[0] + (points[i][0] - from[0]) * share, from[1] + (points[i][1] - from[1]) * share];
      part.push(cut);
      parts.push(part);
      part = [cut];
      left -= each - walked;
      from = cut;
      walked = 0;
    }
    walked += left;
    part.push(points[i]);
  }
  parts.push(part);
  return parts;
}

/** <summary>Turns a drawing into nodes and links. Lines share a node wherever they meet, and the lengths between are filled with evenly spaced ones.</summary> */
export function plan(sketch: Sketch): Plan {
  const { strokes, marks } = sketch;
  const places: Array<{ at: Point; rank: number }> = marks.map(mark => ({ at: mark.at, rank: 0 }));
  for (const { points, curved } of strokes) {
    if (curved) places.push({ at: points[0], rank: 1 }, { at: points[points.length - 1], rank: 1 });
    else places.push(...points.map(at => ({ at, rank: 1 })));
  }
  strokes.forEach((one, i) => {
    for (let j = i; j < strokes.length; j++) places.push(...meetings(one.points, strokes[j].points, i === j).map(at => ({ at, rank: 2 })));
  });

  const nodes: PlannedNode[] = [];
  for (const { at } of places.sort((a, b) => a.rank - b.rank)) {
    if (nodes.some(node => Math.hypot(node.x - at[0], node.y - at[1]) <= SNAP)) continue;
    nodes.push({ x: at[0], y: at[1], mark: null, formations: new Set() });
  }
  for (const { at, kind } of marks) {
    const node = nodes.find(entry => Math.hypot(entry.x - at[0], entry.y - at[1]) <= SNAP)!;
    node.mark = kind;
  }

  const joints = nodes.length;
  const links: PlannedLink[] = [];
  const known: Array<{ a: number; b: number; middle: Point; link: number[] }> = [];
  for (const stroke of strokes) {
    const stops = nodes.slice(0, joints)
      .flatMap((node, id) => nearestOn(stroke.points, [node.x, node.y]).map(({ along }) => ({ id, along })))
      .sort((a, b) => a.along - b.along);
    for (let i = 1; i < stops.length; i++) {
      const from = stops[i - 1];
      const to = stops[i];
      if (from.id === to.id && to.along - from.along < SNAP * 3) continue;
      const path = pieceOf(stroke.points, from.along, to.along, [nodes[from.id].x, nodes[from.id].y], [nodes[to.id].x, nodes[to.id].y]);
      const middle = endOf(split(path, 2)[0]);
      const twin = known.find(entry => ((entry.a === from.id && entry.b === to.id) || (entry.a === to.id && entry.b === from.id)) && between(entry.middle, middle) <= SNAP);
      if (twin) {
        if (stroke.weight === 'main') for (const id of twin.link) links[id].weight = 'main';
        for (const id of twin.link) for (const end of [links[id].a, links[id].b]) nodes[end].formations.add(stroke.formation);
        continue;
      }
      const count = stroke.bare ? 1 : Math.max(1, Math.round(lengthOf(path) / stroke.gap));
      const made: number[] = [];
      let last = from.id;
      split(path, count).forEach((part, at) => {
        let next = to.id;
        if (at < count - 1) {
          const [x, y] = endOf(part);
          next = nodes.length;
          nodes.push({ x, y, mark: null, formations: new Set() });
        }
        for (const end of [last, next]) nodes[end].formations.add(stroke.formation);
        made.push(links.length);
        links.push({ a: last, b: next, weight: stroke.weight, path: part, curved: stroke.curved });
        last = next;
      });
      known.push({ a: from.id, b: to.id, middle, link: made });
    }
  }
  return { nodes, links };
}

/** <summary>A smooth curve through some points, for Sketch.curve.</summary> */
export function through(points: readonly Point[]): (share: number) => Point {
  const last = points.length - 1;
  const point = (i: number): Point => {
    if (i < 0) return [2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]];
    if (i > last) return [2 * points[last][0] - points[last - 1][0], 2 * points[last][1] - points[last - 1][1]];
    return points[i];
  };
  return share => {
    const i = Math.min(last - 1, Math.floor(share * last));
    const t = share * last - i;
    const [p, q, r, s] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    const mix = (axis: 0 | 1) => 0.5 * (2 * q[axis] + (r[axis] - p[axis]) * t + (2 * p[axis] - 5 * q[axis] + 4 * r[axis] - s[axis]) * t * t + (3 * q[axis] - p[axis] - 3 * r[axis] + s[axis]) * t * t * t);
    return [mix(0), mix(1)];
  };
}

/** <summary>A spiral around a point, for Sketch.curve: its distance grows by the same factor for every degree.</summary>
 * <param name="from">Angle in degrees and distance where it begins.</param>
 * <param name="to">Angle in degrees and distance where it ends.</param>
 */
export function spiral(center: Point, from: Point, to: Point): (share: number) => Point {
  return share => polar(center, from[0] + (to[0] - from[0]) * share, from[1] * Math.pow(to[1] / from[1], share));
}

/** <summary>A bowed line between two points, for Sketch.curve.</summary>
 * <param name="bend">How far it bows out, as a share of its length; to the left when negative, seen from where it begins.</param>
 */
export function bow(from: Point, to: Point, bend: number): (share: number) => Point {
  const pull: Point = [(from[0] + to[0]) / 2 - (to[1] - from[1]) * bend * 2, (from[1] + to[1]) / 2 + (to[0] - from[0]) * bend * 2];
  const mix = (axis: 0 | 1, t: number) => (1 - t) ** 2 * from[axis] + 2 * t * (1 - t) * pull[axis] + t * t * to[axis];
  return share => [mix(0, share), mix(1, share)];
}
