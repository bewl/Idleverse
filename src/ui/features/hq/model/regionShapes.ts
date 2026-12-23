import { generateGalaxy } from '@/game/galaxy/galaxy.gen';

const COLUMNS = 150;
const REACH = 5;
const MARGIN = 4;

/** <summary>The galaxy drawn flat: how to place a system, and the outline of every region.</summary> */
export interface RegionShapes {
  width: number;
  height: number;
  place: (point: { x: number; y: number }) => { x: number; y: number };
  /** <summary>An SVG path for each region, by region index.</summary> */
  paths: ReadonlyMap<number, string>;
}

type Corner = readonly [number, number];

function loopsOf(inside: (column: number, row: number) => boolean, columns: number, rows: number): Corner[][] {
  const edges = new Map<string, Corner[]>();
  const add = (from: Corner, to: Corner) => { const key = from.join(','); edges.set(key, [...(edges.get(key) ?? []), to]); };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!inside(column, row)) continue;
      if (!inside(column, row - 1)) add([column, row], [column + 1, row]);
      if (!inside(column + 1, row)) add([column + 1, row], [column + 1, row + 1]);
      if (!inside(column, row + 1)) add([column + 1, row + 1], [column, row + 1]);
      if (!inside(column - 1, row)) add([column, row + 1], [column, row]);
    }
  }
  const loops: Corner[][] = [];
  for (const [key, targets] of edges) {
    while (targets.length > 0) {
      const loop: Corner[] = [];
      let at = key;
      let next = targets.pop();
      while (next) {
        loop.push(next);
        at = next.join(',');
        if (at === key) break;
        next = edges.get(at)?.pop();
      }
      loops.push(loop);
    }
  }
  return loops;
}

function smooth(loop: Corner[]): Corner[] {
  let points = loop;
  for (let pass = 0; pass < 2; pass++) {
    points = points.flatMap((point, index): Corner[] => {
      const next = points[(index + 1) % points.length];
      return [[point[0] * 0.75 + next[0] * 0.25, point[1] * 0.75 + next[1] * 0.25], [point[0] * 0.25 + next[0] * 0.75, point[1] * 0.25 + next[1] * 0.75]];
    });
  }
  return points;
}

function buildShapes(seed: number): RegionShapes {
  const systems = generateGalaxy(seed);
  const [left, right] = [Math.min(...systems.map(system => system.x)), Math.max(...systems.map(system => system.x))];
  const [top, bottom] = [Math.min(...systems.map(system => system.y)), Math.max(...systems.map(system => system.y))];
  const scale = (COLUMNS - 2 * MARGIN) / (right - left);
  const columns = COLUMNS;
  const rows = Math.ceil((bottom - top) * scale) + 2 * MARGIN;
  const place = (point: { x: number; y: number }) => ({ x: (point.x - left) * scale + MARGIN, y: (point.y - top) * scale + MARGIN });
  const owner = new Int16Array(columns * rows).fill(-1);
  const nearest = new Float32Array(columns * rows).fill(REACH * REACH);
  for (const system of systems) {
    const spot = place(system);
    for (let row = Math.max(0, Math.floor(spot.y - REACH)); row < Math.min(rows, spot.y + REACH); row++) {
      for (let column = Math.max(0, Math.floor(spot.x - REACH)); column < Math.min(columns, spot.x + REACH); column++) {
        const distance = (column + 0.5 - spot.x) ** 2 + (row + 0.5 - spot.y) ** 2;
        const index = row * columns + column;
        if (distance < nearest[index]) { nearest[index] = distance; owner[index] = system.regionIndex; }
      }
    }
  }
  const paths = new Map<number, string>();
  for (const region of new Set(systems.map(system => system.regionIndex))) {
    const loops = loopsOf((column, row) => column >= 0 && row >= 0 && column < columns && row < rows && owner[row * columns + column] === region, columns, rows);
    paths.set(region, loops.filter(loop => loop.length > 8).map(loop => `M${smooth(loop).map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`).join(''));
  }
  return { width: columns, height: rows, place, paths };
}

let built: { seed: number; shapes: RegionShapes } | null = null;

/** <summary>The flat map of a galaxy; worked out once for each galaxy.</summary> */
export function regionShapes(seed: number): RegionShapes {
  if (built?.seed !== seed) built = { seed, shapes: buildShapes(seed) };
  return built.shapes;
}
