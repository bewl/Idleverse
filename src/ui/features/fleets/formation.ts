import type { ShipClass } from '@/types/game.types';
import type { FleetHullCount } from '@/game/selectors/fleets';
import { hullArtHeight, type HullDetail } from '@/ui/primitives/hullPictures';

export interface FormationShip {
  shipClass: ShipClass;
  x: number;
  y: number;
  width: number;
  height: number;
  detail: HullDetail;
}

export interface Formation {
  ships: FormationShip[];
  hidden: number;
}

interface Disc {
  x: number;
  y: number;
  r: number;
}

export const FORMATION_WIDTH = 506;
export const FORMATION_HEIGHT = 178;
export const FORMATION_MAX_SHIPS = 9;
export const FORMATION_TEXT = { width: 236, height: 58 };

const BASE_WIDTH: Record<ShipClass, number> = {
  shuttle: 120,
  frigate: 132,
  'mining-frigate': 230,
  destroyer: 242,
  hauler: 268,
  cruiser: 300,
  exhumer: 270,
  battleship: 330,
};

const LIGHT_CLASSES: ReadonlySet<ShipClass> = new Set<ShipClass>(['frigate', 'shuttle']);

const MIN_WIDTH = 58;
const STEP = 11;
const MARGIN = 5;
const SHRINK = 0.94;
const MIN_SCALE = 0.36;
const MAX_SCALE = 1.5;
const LEAD_WIDTH = 280;
const DISCS = [0.16, 0.33, 0.5, 0.67, 0.84];
const ALLOWED_OVERLAP = 7;

/** <summary>Picks which ships to draw when a fleet has more than fit: one of every class first, then the largest.</summary> */
export function pickShips(hulls: FleetHullCount[], max: number): ShipClass[] {
  const drawn = hulls.map((_, index) => (index < max ? 1 : 0));
  let left = max - drawn.reduce<number>((sum, value) => sum + value, 0);
  hulls.forEach((hull, index) => {
    if (drawn[index] === 0) return;
    const extra = Math.min(left, hull.count - 1);
    drawn[index] += extra;
    left -= extra;
  });
  return hulls.flatMap((hull, index) => Array.from({ length: drawn[index] }, () => hull.shipClass));
}

function discsOf(x: number, y: number, width: number, height: number): Disc[] {
  const r = Math.min(width * 0.15, height * 0.34);
  return DISCS.map(at => ({ x: x + width * at, y: y + height * (0.3 + 0.44 * at), r }));
}

function overlapWith(discs: Disc[], placed: Disc[]): number {
  let worst = 0;
  for (const a of discs) {
    for (const b of placed) worst = Math.max(worst, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y));
  }
  return worst;
}

function overlapWithText(x: number, y: number): number {
  return Math.max(0, Math.min(FORMATION_TEXT.width - x, FORMATION_TEXT.height - y));
}

function arrange(classes: ShipClass[], scale: number): { ships: FormationShip[]; overlap: number } {
  const placed: Disc[] = [];
  const ships: FormationShip[] = [];
  let overlap = 0;
  for (const shipClass of classes) {
    const detail: HullDetail = LIGHT_CLASSES.has(shipClass) ? 'auto' : 'large';
    const width = Math.max(MIN_WIDTH, Math.round(BASE_WIDTH[shipClass] * scale));
    const height = hullArtHeight(shipClass, width, detail);
    let best: { x: number; y: number; cost: number; overlap: number; discs: Disc[] } | null = null;
    for (let y = MARGIN; y <= FORMATION_HEIGHT - MARGIN - height; y += STEP) {
      for (let x = MARGIN; x <= FORMATION_WIDTH - MARGIN - width; x += STEP) {
        const discs = discsOf(x, y, width, height);
        const hit = Math.max(overlapWith(discs, placed), overlapWithText(x, y));
        const away = Math.hypot((x + width / 2 - FORMATION_WIDTH * 0.56) * 0.4, y + height / 2 - FORMATION_HEIGHT * 0.55);
        const cost = hit * 40 + away;
        if (!best || cost < best.cost) best = { x, y, cost, overlap: hit, discs };
      }
    }
    if (!best) return { ships, overlap: Number.POSITIVE_INFINITY };
    placed.push(...best.discs);
    overlap = Math.max(overlap, best.overlap);
    ships.push({ shipClass, x: best.x, y: best.y, width, height, detail });
  }
  return { ships, overlap };
}

const cache = new Map<string, Formation>();

/**
 * <summary>Places a fleet's ships in the card's picture as large as they fit, clear of each other and of the fleet name.</summary>
 * <param name="hulls">The fleet's hull counts, largest class first.</param>
 * <returns>Ship positions from back to front, and how many ships were left out.</returns>
 */
export function layoutFormation(hulls: FleetHullCount[]): Formation {
  const key = hulls.map(({ shipClass, count }) => `${shipClass}:${count}`).join(' ');
  const known = cache.get(key);
  if (known) return known;
  const classes = pickShips(hulls, FORMATION_MAX_SHIPS);
  const total = hulls.reduce((sum, hull) => sum + hull.count, 0);
  let scale = classes.length > 0 ? Math.min(MAX_SCALE, LEAD_WIDTH / BASE_WIDTH[classes[0]]) : 1;
  let result = arrange(classes, scale);
  while (result.overlap > ALLOWED_OVERLAP && scale > MIN_SCALE) {
    scale *= SHRINK;
    result = arrange(classes, scale);
  }
  const formation = {
    ships: [...result.ships].sort((a, b) => a.y + a.height - (b.y + b.height)),
    hidden: total - result.ships.length,
  };
  cache.set(key, formation);
  return formation;
}
