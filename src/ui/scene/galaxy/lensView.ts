import { SPACE_NAME } from '@/game/words';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { OUTPOST_BELOW, marketTier } from '@/game/systems/market/marketStock';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { LENS_METRICS, type LensEvaluation, type LensMetricId, type MapLens } from '@/game/selectors/mapLens';
import { compactNumber } from '@/ui/primitives/compare';
import type { OverlayMode } from '@/ui/scene/galaxy/galaxyMap.model';

/** <summary>How one star is drawn under a lens: its colour, how strongly it glows from 0 to 1, whether it fades back, and whether its value is unknown because the corporation has not visited it.</summary> */
export interface LensPaint {
  color: string;
  glow: number;
  dim: boolean;
  unknown: boolean;
}

/** <summary>A named lens the player can pick, built in or saved by the player, with an optional line explaining it.</summary> */
export interface LensView {
  id: string;
  name: string;
  description?: string;
  lens: MapLens;
  saved?: boolean;
}

const FACTION_IDS = Object.keys(FACTION_DEFINITIONS) as Array<keyof typeof FACTION_DEFINITIONS>;
const SECURITY_COLORS = ['#f87171', '#fb923c', '#4ade80'];
const UNKNOWN = '#475569';
const MATCH_GLOW_FLOOR = 0.45;
const KNOWN_GLOW_FLOOR = 0.2;
const TIER_NAMES = { outpost: 'Outpost', town: 'Town', hub: 'Hub' } as const;

/** <summary>Security bands by rank, lowest first.</summary> */
export const SECURITY_NAMES = [SPACE_NAME.nullsec, SPACE_NAME.lowsec, SPACE_NAME.highsec];

/** <summary>The colour stops of each metric's scale, low to high.</summary> */
export const LENS_RAMPS: Record<LensMetricId, readonly string[]> = {
  price: ['#22d3ee', '#cbd5e1', '#fbbf24'],
  stock: ['#f97316', '#cbd5e1', '#38bdf8'],
  role: ['#fb923c', '#cbd5e1', '#38bdf8'],
  marketSize: ['#334155', '#7dd3fc', '#e0f2fe'],
  npcTraffic: ['#1e293b', '#818cf8', '#e0e7ff'],
  events: ['#fb923c', '#cbd5e1', '#2dd4bf'],
  security: SECURITY_COLORS,
  jumps: ['#67e8f9', '#0e7490', '#1e293b'],
  belts: ['#334155', '#fdba74', '#fb923c'],
  danger: ['#334155', '#f87171', '#ef4444'],
  faction: FACTION_IDS.map(id => FACTION_DEFINITIONS[id].color),
};

const EMPTY_LENS = (good: string): MapLens => ({ colorBy: null, good, filters: [] });

/** <summary>The view the lens opens on when it was off: one that reads every system, visited or not.</summary> */
export const STARTER_VIEW_ID = 'size';

/** <summary>The lenses every player starts with: plain colour views, then two ready-made questions.</summary> */
export function builtInViews(good: string): LensView[] {
  const view = (id: string, name: string, colorBy: LensMetricId | null, filters: MapLens['filters'] = []): LensView => ({ id, name, lens: { colorBy, good, filters } });
  return [
    { id: 'none', name: 'No lens', lens: EMPTY_LENS(good) },
    view('prices', 'Prices', 'price'),
    view('stock', 'Stock', 'stock'),
    view('roles', 'Makers and users', 'role'),
    view('size', 'Market size', 'marketSize'),
    view('npc', 'NPC trade', 'npcTraffic'),
    { ...view('events', 'Market events', 'events'), description: 'Every known shortage, glut and boom at once, across all goods.' },
    view('distance', 'Jumps away', 'jumps'),
    view('ore', 'Ore belts', 'belts'),
    view('factions', 'Factions', 'faction'),
    view('security', 'Security', 'security'),
    view('danger', 'Danger', 'danger'),
    { ...view('cheapNear', 'Cheap buys nearby', 'price', [{ id: 'cheap-b', metric: 'price', max: 0.95 }, { id: 'near-b', metric: 'jumps', max: 5 }]), description: 'Where the good sells under base within 5 jumps.' },
    { ...view('shortOutposts', 'Outposts short of a good', 'stock', [{ id: 'outposts-b', metric: 'marketSize', max: OUTPOST_BELOW }, { id: 'short-b', metric: 'stock', max: 0.6 }]), description: 'Small markets running low, where a delivery pays most.' },
  ];
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const channel = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${channel(ar, br)}${channel(ag, bg)}${channel(ab, bb)}`;
}

/** <summary>Where a value sits on a scale from 0 to 1, with the neutral middle at 0.5.</summary> */
export function scalePosition(value: number, domain: readonly [number, number, number]): number {
  const [low, mid, high] = domain;
  if (value <= mid) return mid === low ? 0.5 : 0.5 * Math.max(0, (value - low) / (mid - low));
  return high === mid ? 0.5 : 0.5 + 0.5 * Math.min(1, (value - mid) / (high - mid));
}

/** <summary>How many colour steps a scale has from end to end. Stepped colours look smooth on the map and let it reuse a few drawn images instead of one per star.</summary> */
export const LENS_COLOR_STEPS = 16;

/** <summary>The colour of a value on a metric's scale, rounded to one of the scale's steps.</summary> */
export function lensColor(metric: LensMetricId, value: number | null, domain: readonly [number, number, number] | null): string {
  if (value === null || !domain) return UNKNOWN;
  const ramp = LENS_RAMPS[metric];
  if (LENS_METRICS[metric].scale === 'category') return ramp[Math.round(value)] ?? UNKNOWN;
  const t = Math.round(scalePosition(value, domain) * LENS_COLOR_STEPS) / LENS_COLOR_STEPS;
  return t <= 0.5 ? mix(ramp[0], ramp[1], t * 2) : mix(ramp[1], ramp[2], (t - 0.5) * 2);
}

function glowFor(metric: LensMetricId, value: number | null, domain: readonly [number, number, number] | null): number {
  if (value === null || !domain) return 0;
  const def = LENS_METRICS[metric];
  if (def.scale === 'category') return 0.5;
  const t = scalePosition(value, domain);
  if (def.scale === 'diverging') return Math.min(1, Math.abs(t - 0.5) * 2);
  return def.better === 'low' ? 1 - t : t;
}

/**
 * <summary>How every star should be drawn for an evaluated lens. Systems that fail a question fade back; systems with an unknown colour value turn grey.</summary>
 * <returns>Paint keyed by system id, or null when the lens shows nothing.</returns>
 */
export function paintLens(lens: MapLens, evaluation: LensEvaluation, systemIds: string[]): Map<string, LensPaint> | null {
  if (!lens.colorBy && !evaluation.matches) return null;
  const paint = new Map<string, LensPaint>();
  for (const id of systemIds) {
    const matched = !evaluation.matches || evaluation.matches.has(id);
    if (!lens.colorBy) {
      paint.set(id, { color: matched ? '#e2e8f0' : UNKNOWN, glow: matched ? 0.8 : 0, dim: !matched, unknown: false });
      continue;
    }
    const value = evaluation.colorValues.get(id) ?? null;
    paint.set(id, {
      color: lensColor(lens.colorBy, value, evaluation.domain),
      glow: matched && value !== null ? Math.max(evaluation.matches ? MATCH_GLOW_FLOOR : KNOWN_GLOW_FLOOR, glowFor(lens.colorBy, value, evaluation.domain)) : 0,
      dim: !matched || value === null,
      unknown: value === null,
    });
  }
  return paint;
}

/** <summary>The older overlay a lens maps onto, for the map details that still read it: faction rings, ore dots and strong trade lanes.</summary> */
export function overlayForLens(lens: MapLens): OverlayMode {
  if (lens.colorBy === 'faction') return 'faction';
  if (lens.colorBy === 'belts' || lens.filters.some(filter => filter.metric === 'belts')) return 'resource';
  if (lens.colorBy === 'price' || lens.colorBy === 'stock' || lens.colorBy === 'role') return 'trade';
  return 'default';
}

const SAVED_KEY = 'idleverse-map-views';
const CURRENT_KEY = 'idleverse-map-lens';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

/** <summary>The lenses the player has saved, oldest first.</summary> */
export function loadSavedViews(): LensView[] {
  const views = readJson<LensView[]>(SAVED_KEY, []);
  return Array.isArray(views) ? views.filter(view => view && typeof view.name === 'string' && view.lens).map(view => ({ ...view, saved: true })) : [];
}

/** <summary>Stores the player's saved lenses.</summary> */
export function storeSavedViews(views: LensView[]) {
  writeJson(SAVED_KEY, views.map(view => ({ id: view.id, name: view.name, lens: view.lens })));
}

/** <summary>The lens the map showed last, if any.</summary> */
export function loadCurrentLens(): MapLens | null {
  const lens = readJson<MapLens | null>(CURRENT_KEY, null);
  return lens && Array.isArray(lens.filters) && typeof lens.good === 'string' ? lens : null;
}

/** <summary>Remembers the lens the map shows now.</summary> */
export function storeCurrentLens(lens: MapLens) {
  writeJson(CURRENT_KEY, lens);
}

/** <summary>A metric value in plain words, such as "92% of base" or "3 jumps".</summary> */
export function formatLensValue(metric: LensMetricId, value: number | null, basePrice = 0): string {
  if (value === null) return 'Unknown';
  switch (metric) {
    case 'price':
      return basePrice > 0 ? `${formatCredits(basePrice * value)} · ${Math.round(value * 100)}%` : `${Math.round(value * 100)}% of base`;
    case 'stock':
      return `${Math.round(value * 100)}% stocked`;
    case 'role':
      return Math.abs(value) < 0.15 ? 'Balanced' : value > 0 ? `Makes ${Math.round(value * 100)}%` : `Uses ${Math.round(-value * 100)}%`;
    case 'marketSize':
      return TIER_NAMES[marketTier(value)];
    case 'npcTraffic':
      return value < 1 ? 'No NPC trade' : `${compactNumber(value)} mk/h`;
    case 'events':
      return Math.abs(value) < 0.05 ? 'Barely felt' : value < 0 ? `Short ${Math.round(-value * 100)}%` : `Flooded ${Math.round(value * 100)}%`;
    case 'security':
      return SECURITY_NAMES[Math.round(value)] ?? 'Unknown';
    case 'jumps':
      return value === 1 ? '1 jump' : `${value} jumps`;
    case 'belts':
      return value === 1 ? '1 belt' : `${value} belts`;
    case 'danger':
      return value === 0 ? 'Quiet' : value === 1 ? '1 hostile group' : `${value} hostile groups`;
    case 'faction':
      return FACTION_DEFINITIONS[FACTION_IDS[Math.round(value)]]?.name ?? 'Unclaimed';
  }
}

/** <summary>Whether two lenses colour by the same metric and ask the same questions with the same bounds; the good is ignored.</summary> */
export function sameLens(a: MapLens, b: MapLens): boolean {
  if (a.colorBy !== b.colorBy || a.filters.length !== b.filters.length) return false;
  return a.filters.every((filter, index) => {
    const other = b.filters[index];
    return filter.metric === other.metric && filter.min === other.min && filter.max === other.max;
  });
}
