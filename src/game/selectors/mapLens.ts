import { holderOf } from '@/game/paths/places';
import { eventRegions } from '@/game/paths/charter.rules';
import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { jumpCounts, jumpGraph } from '@/game/galaxy/jumpGraph';
import { availableStock, getLocalPrice, getMarketProfile } from '@/game/systems/market/market.logic';
import { HUB_FROM, OUTPOST_BELOW, marketSize } from '@/game/systems/market/marketStock';
import { getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { npcTrafficIsk } from '@/game/selectors/npcTrade';
import { marketEventPressure, visibleMarketEvents, type MarketEventMark } from '@/game/selectors/marketEvents';

/** <summary>A per-system value the map can colour by or filter on.</summary> */
export type LensMetricId = 'price' | 'stock' | 'role' | 'marketSize' | 'npcTraffic' | 'events' | 'security' | 'jumps' | 'belts' | 'danger' | 'faction';

/** <summary>How a metric's values spread: around a neutral middle, from low to high, or as unordered groups.</summary> */
export type LensScale = 'diverging' | 'sequential' | 'category';

/** <summary>The headings lens choices are grouped under, in menu order.</summary> */
export type LensGroup = 'Market' | 'Map' | 'Safety';

/** <summary>What a metric measures, how it is described to the player, and how the map should read it.</summary> */
export interface LensMetric {
  id: LensMetricId;
  label: string;
  description: string;
  group: LensGroup;
  needsGood: boolean;
  needsVisit: boolean;
  scale: LensScale;
  better: 'low' | 'high';
  domain?: readonly [number, number, number];
  inputScale?: number;
  inputUnit?: string;
}

/** <summary>Every metric, keyed by id. Diverging domains are low, neutral and high.</summary> */
export const LENS_METRICS: Record<LensMetricId, LensMetric> = {
  price: { id: 'price', group: 'Market', description: 'What the good sells for here, against its base price.', label: 'Price', needsGood: true, needsVisit: true, scale: 'diverging', better: 'low', domain: [0.8, 1, 1.2], inputScale: 100, inputUnit: '% of base' },
  stock: { id: 'stock', group: 'Market', description: 'How full the market is with the good, against its normal stock. Trading moves it.', label: 'Stock', needsGood: true, needsVisit: true, scale: 'diverging', better: 'high', domain: [0, 1, 2], inputScale: 100, inputUnit: '% of normal' },
  role: { id: 'role', group: 'Market', description: 'Whether the system makes the good or uses it up.', label: 'Makes or uses', needsGood: true, needsVisit: true, scale: 'diverging', better: 'high', domain: [-1, 0, 1] },
  events: { id: 'events', group: 'Market', description: 'Where known market events press on prices now: orange where shortages and booms empty shelves, teal where gluts flood them.', label: 'Market events', needsGood: false, needsVisit: false, scale: 'diverging', better: 'low', domain: [-1, 0, 1], inputScale: 100, inputUnit: '% pressure' },
  marketSize: { id: 'marketSize', group: 'Market', description: 'How big the market is: outposts sway easily, hubs take a fleet.', label: 'Market size', needsGood: false, needsVisit: false, scale: 'sequential', better: 'high' },
  npcTraffic: { id: 'npcTraffic', group: 'Market', description: 'Marks an hour that NPC convoys load and unload here, at base prices. The 15 busiest routes are drawn in full, thicker the more they carry.', label: 'NPC trade', needsGood: false, needsVisit: true, scale: 'sequential', better: 'high' },
  security: { id: 'security', group: 'Safety', description: 'Lit, Dim or Dark space.', label: 'Security', needsGood: false, needsVisit: false, scale: 'category', better: 'high' },
  jumps: { id: 'jumps', group: 'Map', description: 'Jumps from where you measure, at your jump range.', label: 'Jumps away', needsGood: false, needsVisit: false, scale: 'sequential', better: 'low', inputScale: 1, inputUnit: 'jumps' },
  belts: { id: 'belts', group: 'Map', description: 'How many asteroid belts the system has.', label: 'Ore belts', needsGood: false, needsVisit: true, scale: 'sequential', better: 'high' },
  danger: { id: 'danger', group: 'Safety', description: 'Hostile groups active in the system now.', label: 'Hostile groups', needsGood: false, needsVisit: true, scale: 'sequential', better: 'low' },
  faction: { id: 'faction', group: 'Map', description: 'Which faction holds the system.', label: 'Faction', needsGood: false, needsVisit: false, scale: 'category', better: 'high' },
};

/** <summary>One question a system must answer yes to: its metric value lies within min and max, both inclusive and either optional.</summary> */
export interface LensFilter {
  id: string;
  metric: LensMetricId;
  min?: number;
  max?: number;
}

/** <summary>What the map shows: the metric stars are coloured by, the good that good-based metrics read, and the questions that pick out matching systems.</summary> */
export interface MapLens {
  colorBy: LensMetricId | null;
  good: string;
  /** <summary>While stars are coloured by NPC trade, the one good whose routes count; empty or missing for all goods.</summary> */
  npcGood?: string;
  filters: LensFilter[];
}

/** <summary>Where jump counts are measured from and how far one jump reaches.</summary> */
export interface LensContext {
  originId: string;
  jumpRangeLY: number;
}

/** <summary>One system that answers every question, with its value for the colour metric and its jumps from the origin.</summary> */
export interface LensResult {
  systemId: string;
  value: number | null;
  jumps: number | null;
}

/** <summary>A lens worked out across the galaxy.</summary> */
export interface LensEvaluation {
  colorValues: Map<string, number | null>;
  matches: Set<string> | null;
  domain: readonly [number, number, number] | null;
  results: LensResult[];
}

/** <summary>A ready-made question the player can add to a lens.</summary> */
export interface LensQuestion {
  id: string;
  label: string;
  description: string;
  filter: Omit<LensFilter, 'id'>;
}

/** <summary>The questions offered when adding a filter, in menu order.</summary> */
export const LENS_QUESTIONS: readonly LensQuestion[] = [
  { id: 'cheap', label: 'Sells the good cheap', description: 'Price at most 95% of base. A good place to buy.', filter: { metric: 'price', max: 0.95 } },
  { id: 'pricey', label: 'Pays well for the good', description: 'Price at least 105% of base. A good place to sell.', filter: { metric: 'price', min: 1.05 } },
  { id: 'short', label: 'Short of the good', description: 'Stock at most 60% of normal. Prices rise until someone delivers.', filter: { metric: 'stock', max: 0.6 } },
  { id: 'glut', label: 'Overstocked with the good', description: 'Stock at least 125% of normal. Cheap to buy, poor to sell into.', filter: { metric: 'stock', min: 1.25 } },
  { id: 'makes', label: 'Makes the good', description: 'Produces more than it uses.', filter: { metric: 'role', min: 0.15 } },
  { id: 'uses', label: 'Uses the good', description: 'Uses more than it produces.', filter: { metric: 'role', max: -0.15 } },
  { id: 'eventShort', label: 'Hit by a shortage or boom', description: 'A known event is emptying shelves here. Deliveries sell high.', filter: { metric: 'events', max: -0.2 } },
  { id: 'eventGlut', label: 'Flooded by a glut', description: 'A known event is flooding shelves here. Cheap to buy.', filter: { metric: 'events', min: 0.2 } },
  { id: 'outposts', label: 'Outposts', description: 'Small markets your deliveries move quickly.', filter: { metric: 'marketSize', max: OUTPOST_BELOW } },
  { id: 'hubs', label: 'Hubs', description: 'Big markets that take a lot of cargo to move.', filter: { metric: 'marketSize', min: HUB_FROM } },
  { id: 'npcFree', label: 'No NPC trade', description: 'No NPC route loads or unloads here now.', filter: { metric: 'npcTraffic', max: 0 } },
  { id: 'npcBusy', label: 'Has NPC trade', description: 'At least one NPC route loads or unloads here now.', filter: { metric: 'npcTraffic', min: 1 } },
  { id: 'near', label: 'Within a few jumps', description: 'Within 5 jumps of where you measure. You can change the number.', filter: { metric: 'jumps', max: 5 } },
  { id: 'ore', label: 'Has ore belts', description: 'At least one asteroid belt to mine.', filter: { metric: 'belts', min: 1 } },
  { id: 'highsec', label: 'Lit space only', description: 'Safest space.', filter: { metric: 'security', min: 2 } },
  { id: 'notHighsec', label: 'Dim or Dark space', description: 'Riskier space, often better prices.', filter: { metric: 'security', max: 1 } },
  { id: 'quiet', label: 'No hostiles', description: 'No hostile groups active right now.', filter: { metric: 'danger', max: 0 } },
];

const SECURITY_RANK: Record<StarSystem['security'], number> = { nullsec: 0, lowsec: 1, highsec: 2 };
const FACTION_IDS = Object.keys(FACTION_DEFINITIONS);

/**
 * <summary>Jumps from one system to every system it can reach, by fewest jumps within the given jump range.</summary>
 * <returns>Jump counts keyed by system id; systems out of reach are left out.</returns>
 */
export function jumpsFrom(systems: StarSystem[], originId: string, jumpRangeLY: number): ReadonlyMap<string, number> {
  return jumpCounts(jumpGraph(systems, lyToUnits(jumpRangeLY)), originId);
}

/**
 * <summary>A system's value for one metric. Metrics that need a visit return null for systems the corporation has not visited, good-based metrics return null without a good, and NPC trade counts every good without one.</summary>
 * <param name="events">The market events the player knows of, for the events metric; worked out from the state when left out.</param>
 * <returns>The value, or null when it is unknown.</returns>
 */
export function lensValue(state: GameState, system: StarSystem, metric: LensMetricId, good: string, jumps: ReadonlyMap<string, number> | null, events: readonly MarketEventMark[] | null = null): number | null {
  const def = LENS_METRICS[metric];
  if (def.needsVisit && !state.galaxy.visitedSystems?.[system.id]) return null;
  if (def.needsGood && !good) return null;
  switch (metric) {
    case 'price': {
      const base = state.systems.market.prices[good] ?? 0;
      return base > 0 ? getLocalPrice(state, good, system.id) / base : null;
    }
    case 'stock': {
      const profile = getMarketProfile(state, good, system.id);
      return profile.normalStock > 0 ? availableStock(state, good, system.id) / profile.normalStock : null;
    }
    case 'role': {
      const profile = getMarketProfile(state, good, system.id);
      const total = profile.producesPerHour + profile.usesPerHour;
      return total > 0 ? (profile.producesPerHour - profile.usesPerHour) / total : null;
    }
    case 'marketSize':
      return marketSize(state.galaxy.seed, system.id);
    case 'npcTraffic':
      return npcTrafficIsk(state, system.id, good);
    case 'events':
      return marketEventPressure(events ?? knownMarketEvents(state), system);
    case 'security':
      return SECURITY_RANK[system.security];
    case 'jumps':
      return jumps?.get(system.id) ?? null;
    case 'belts':
      return system.bodies.filter(body => body.type === 'asteroid-belt').length;
    case 'danger':
      return getAliveNpcGroupsInSystem(state, system.id).length;
    case 'faction': {
      const holder = holderOf(state, system);
      const index = holder ? FACTION_IDS.indexOf(holder) : -1;
      return index >= 0 ? index : null;
    }
  }
}

/** <summary>The market events the player knows of at the state's time.</summary> */
export function knownMarketEvents(state: GameState): MarketEventMark[] {
  const knowledge = { visitedSystems: state.galaxy.visitedSystems ?? {}, currentSystemId: state.galaxy.currentSystemId };
  return visibleMarketEvents(state.galaxy.seed, state.lastUpdatedAt, state.corp.foundedAt, knowledge, state.galaxy.eventRelief, eventRegions(state)).filter(mark => mark.known);
}

/** <summary>Whether a value answers a filter: known and within its bounds.</summary> */
export function passesFilter(filter: LensFilter, value: number | null): boolean {
  if (value === null) return false;
  if (filter.min !== undefined && value < filter.min - 1e-9) return false;
  if (filter.max !== undefined && value > filter.max + 1e-9) return false;
  return true;
}

function goodFor(lens: MapLens, metric: LensMetricId): string {
  if (metric !== 'npcTraffic') return lens.good;
  return lens.colorBy === 'npcTraffic' ? lens.npcGood ?? '' : '';
}

function middleOf(values: Map<string, number | null>, fallback: number): number {
  const known = [...values.values()].filter((value): value is number => value !== null && value > 0).sort((a, b) => a - b);
  return known[Math.floor(known.length / 2)] ?? fallback;
}

/**
 * <summary>Works a lens out across the galaxy: every system's colour value, the systems that answer every question, the colour scale's range, and the matching systems ranked best first by the colour metric.</summary>
 * <param name="resultLimit">How many ranked results to return.</param>
 * <returns>The evaluation; matches is null when the lens asks no questions.</returns>
 */
export function evaluateLens(state: GameState, systems: StarSystem[], lens: MapLens, context: LensContext, resultLimit = 12): LensEvaluation {
  const jumps = jumpsFrom(systems, context.originId, context.jumpRangeLY);
  const events = lensUsesEvents(lens) ? knownMarketEvents(state) : null;
  const colorValues = new Map<string, number | null>();
  const matches = lens.filters.length > 0 ? new Set<string>() : null;
  let low = Infinity;
  let high = -Infinity;

  for (const system of systems) {
    if (lens.colorBy) {
      const value = lensValue(state, system, lens.colorBy, goodFor(lens, lens.colorBy), jumps, events);
      colorValues.set(system.id, value);
      if (value !== null) {
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
    if (matches && lens.filters.every(filter => passesFilter(filter, filter.metric === lens.colorBy ? colorValues.get(system.id) ?? null : lensValue(state, system, filter.metric, goodFor(lens, filter.metric), jumps, events)))) {
      matches.add(system.id);
    }
  }

  const metric = lens.colorBy ? LENS_METRICS[lens.colorBy] : null;
  const domain = !metric ? null
    : metric.domain ?? (low <= high ? [low, lens.colorBy === 'npcTraffic' ? middleOf(colorValues, (low + high) / 2) : (low + high) / 2, high] as const : null);

  const pool = matches ? [...matches] : lens.colorBy ? systems.map(system => system.id) : [];
  const results = pool
    .map(systemId => ({ systemId, value: colorValues.get(systemId) ?? null, jumps: jumps.get(systemId) ?? null }))
    .filter(result => !lens.colorBy || result.value !== null || matches !== null)
    .sort((a, b) => {
      if (a.value === null || b.value === null) return (a.value === null ? 1 : 0) - (b.value === null ? 1 : 0) || (a.jumps ?? 999) - (b.jumps ?? 999);
      const order = metric?.better === 'low' ? a.value - b.value : b.value - a.value;
      return order || (a.jumps ?? 999) - (b.jumps ?? 999);
    })
    .slice(0, resultLimit);

  return { colorValues, matches, domain, results };
}

/** <summary>A short plain-language reading of a filter, such as "Price at most 95% of base".</summary> */
export function describeFilter(filter: LensFilter): string {
  const def = LENS_METRICS[filter.metric];
  const shown = (value: number) => def.inputScale ? `${Math.round(value * def.inputScale)}${def.inputUnit === 'jumps' ? '' : '%'}` : String(value);
  switch (filter.metric) {
    case 'security':
      return filter.min === 2 ? 'Lit space only' : filter.max === 1 ? 'Dim or Dark space' : filter.max === 0 ? 'Dark space only' : 'Security';
    case 'marketSize':
      return filter.max !== undefined ? 'Outposts' : filter.min !== undefined ? 'Hubs' : 'Market size';
    case 'npcTraffic':
      return filter.max !== undefined ? 'No NPC trade' : 'Has NPC trade';
    case 'belts':
      return 'Has ore belts';
    case 'danger':
      return 'No hostiles';
    case 'role':
      return filter.min !== undefined ? 'Makes the good' : 'Uses the good';
    case 'jumps':
      return `Within ${filter.max ?? 0} jumps`;
    case 'events':
      return filter.max !== undefined ? 'Hit by a shortage or boom' : filter.min !== undefined ? 'Flooded by a glut' : 'Market events';
    default: {
      const word = filter.metric === 'price' ? 'Price' : 'Stock';
      if (filter.max !== undefined) return `${word} at most ${shown(filter.max)} ${def.inputUnit === '% of base' ? 'of base' : 'of normal'}`;
      if (filter.min !== undefined) return `${word} at least ${shown(filter.min)} ${def.inputUnit === '% of base' ? 'of base' : 'of normal'}`;
      return word;
    }
  }
}

/** <summary>Whether a lens reads any good-based metric, so the player must pick a good.</summary> */
export function lensNeedsGood(lens: MapLens): boolean {
  return (!!lens.colorBy && LENS_METRICS[lens.colorBy].needsGood) || lens.filters.some(filter => LENS_METRICS[filter.metric].needsGood);
}

/** <summary>Whether a lens reads any metric that only shows for systems the corporation has visited.</summary> */
export function lensNeedsVisit(lens: MapLens): boolean {
  return (!!lens.colorBy && LENS_METRICS[lens.colorBy].needsVisit) || lens.filters.some(filter => LENS_METRICS[filter.metric].needsVisit);
}

/** <summary>Whether a lens reads market events.</summary> */
export function lensUsesEvents(lens: MapLens): boolean {
  return lens.colorBy === 'events' || lens.filters.some(filter => filter.metric === 'events');
}

/** <summary>Whether a lens measures anything in jumps, so the origin matters.</summary> */
export function lensUsesJumps(lens: MapLens): boolean {
  return lens.colorBy === 'jumps' || lens.filters.some(filter => filter.metric === 'jumps');
}
