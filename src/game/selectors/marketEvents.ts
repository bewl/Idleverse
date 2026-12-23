import { licenceStep } from '@/game/licences/licences.logic';
import { eventRegions } from '@/game/paths/charter.rules';
import { treeValue } from '@/game/tree/effects';
import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { GALAXY_WIDTH_LY, getSystemById } from '@/game/galaxy/galaxy.gen';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { jumpCounts, jumpGraph } from '@/game/galaxy/jumpGraph';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { getLocalPrice, getMarketProfile, marketEventReliefNeeded } from '@/game/systems/market/market.logic';
import type { ChartKnowledge } from '@/game/galaxy/charted';
import { POST_FORECAST_HOURS, postWatchAreas } from '@/game/systems/factions/posts';
import { MARKET_EVENT_RAMP_SHARE, upcomingMarketEvents, activeMarketEvents, marketEventById, marketEventFaded, marketEventIntensity, type MarketEventKind, type MarketEventRelief } from '@/game/systems/market/marketEvents';

/** <summary>How far past an event's edge charted space can be and still hear rumours of it, in light-years.</summary> */
export const MARKET_EVENT_RUMOR_LY = 40;

/** <summary>A market event as the player knows it: known in full when it touches charted space, a rumour when it is only near it.</summary> */
export interface MarketEventMark {
  id: string;
  kind: MarketEventKind;
  centerSystemId: string;
  /** <summary>The centre system's position, in normalised galaxy units.</summary> */
  x: number;
  y: number;
  z: number;
  /** <summary>How far the event reaches, in normalised galaxy units.</summary> */
  radius: number;
  goods: readonly string[];
  /** <summary>How strongly the event is felt right now, from 0 to 1.</summary> */
  intensity: number;
  /** <summary>True when a charted system lies inside the event, so its goods and effects are known; false for a rumour.</summary> */
  known: boolean;
  startMs: number;
  endMs: number;
  /** <summary>The player's progress on relieving it, or null before their first trade that counts.</summary> */
  relief: MarketEventRelief | null;
}

/**
 * <summary>The market events the player knows of: those reaching a charted system in full, and those within rumour range of charted space as rumours. Events far from anything charted are left out.</summary>
 * <param name="foundedAtMs">When the corporation was founded, as activeMarketEvents takes it.</param>
 * <param name="reliefs">The player's relief records; events they relieved fade out and then drop off.</param>
 * <param name="regions">Regions whose charter keeps an event always running.</param>
 */
export function visibleMarketEvents(seed: number, nowMs: number, foundedAtMs: number, knowledge: ChartKnowledge, reliefs?: Readonly<Record<string, MarketEventRelief>>, regions: readonly number[] = []): MarketEventMark[] {
  const events = activeMarketEvents(seed, nowMs, foundedAtMs, regions);
  if (events.length === 0) return [];
  const chartedIds = new Set(Object.keys(knowledge.visitedSystems));
  chartedIds.add(knowledge.currentSystemId);
  const charted = [...chartedIds].map(id => getSystemById(seed, id));
  const rumorReach = MARKET_EVENT_RUMOR_LY / GALAXY_WIDTH_LY;
  const marks: MarketEventMark[] = [];
  for (const event of events) {
    const relief = reliefs?.[event.id];
    if (marketEventFaded(relief, nowMs)) continue;
    let nearest = Infinity;
    for (const system of charted) {
      const dx = system.x - event.x;
      const dy = system.y - event.y;
      nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy));
    }
    if (nearest > event.radius + rumorReach) continue;
    const center = getSystemById(seed, event.centerSystemId);
    marks.push({
      id: event.id,
      kind: event.kind,
      centerSystemId: event.centerSystemId,
      x: center.x,
      y: center.y,
      z: center.z,
      radius: event.radius,
      goods: event.goods,
      intensity: marketEventIntensity(event, nowMs, relief),
      known: nearest < event.radius,
      startMs: event.startMs,
      endMs: event.endMs,
      relief: relief ?? null,
    });
  }
  return marks;
}

/** <summary>How many hours ahead each step of the Market forecasts licence sees events, none first.</summary> */
export const FORECAST_HOURS: readonly number[] = [0, 8, 12, 20];

/** <summary>The step of the Market forecasts licence from which a forecast names the exact system; below it only the region is known.</summary> */
export const MARKET_FORECAST_EXACT_LEVEL = 2;

/** <summary>A market event Market Intelligence sees coming: what, where (exactly or by region) and when it begins.</summary> */
export interface MarketEventForecast {
  id: string;
  kind: MarketEventKind;
  goods: readonly string[];
  centerSystemId: string;
  regionName: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  startMs: number;
  /** <summary>True when the forecast names the centre system; false when only its region is known.</summary> */
  exact: boolean;
  /** <summary>The post that sees the event coming, or null when only the licence does.</summary> */
  watchedBy: string | null;
}

/**
 * <summary>The market events the corporation sees coming. The Market forecasts licence shows events near charted space hours ahead, naming the region at its first step and the exact system from the second. Each working post sees events within its reach a few hours ahead, always naming the system. Skills make both see farther.</summary>
 * <returns>Forecasts, soonest first; none without the licence or a working post.</returns>
 */
export function marketEventForecasts(state: GameState): MarketEventForecast[] {
  const level = licenceStep(state, 'market-forecasts');
  const watch = postWatchAreas(state);
  const sooner = treeValue(state, 'eventWatch');
  const licenceHorizon = level > 0 ? (FORECAST_HOURS[level] + sooner) * 3_600_000 : 0;
  const postHorizon = watch.length > 0 ? (POST_FORECAST_HOURS + sooner) * 3_600_000 : 0;
  const horizon = Math.max(licenceHorizon, postHorizon);
  if (horizon <= 0) return [];
  const seed = state.galaxy.seed;
  const upcoming = upcomingMarketEvents(seed, state.lastUpdatedAt, state.corp.foundedAt, horizon, eventRegions(state));
  if (upcoming.length === 0) return [];
  const chartedIds = new Set(Object.keys(state.galaxy.visitedSystems ?? {}));
  chartedIds.add(state.galaxy.currentSystemId);
  const charted = [...chartedIds].map(id => getSystemById(seed, id));
  const rumorReach = MARKET_EVENT_RUMOR_LY / GALAXY_WIDTH_LY;
  const forecasts: MarketEventForecast[] = [];
  for (const event of upcoming) {
    const lead = event.startMs - state.lastUpdatedAt;
    let nearest = Infinity;
    if (level > 0 && lead <= licenceHorizon) {
      for (const system of charted) nearest = Math.min(nearest, Math.hypot(system.x - event.x, system.y - event.y));
    }
    const byLicence = nearest <= event.radius + rumorReach;
    const watcher = lead <= postHorizon
      ? watch.find(area => Math.hypot(area.system.x - event.x, area.system.y - event.y) <= event.radius + area.reachLy / GALAXY_WIDTH_LY)
      : undefined;
    if (!byLicence && !watcher) continue;
    const center = getSystemById(seed, event.centerSystemId);
    forecasts.push({
      id: event.id,
      kind: event.kind,
      goods: event.goods,
      centerSystemId: event.centerSystemId,
      regionName: center.regionName,
      x: center.x,
      y: center.y,
      z: center.z,
      radius: event.radius,
      startMs: event.startMs,
      exact: level >= MARKET_FORECAST_EXACT_LEVEL || !!watcher,
      watchedBy: watcher?.post.name ?? null,
    });
  }
  return forecasts;
}

/** <summary>The jump range used to measure how far a supplier or buyer is from an event, in light-years.</summary> */
export const MARKET_EVENT_LINK_RANGE_LY = 15;

/** <summary>Each kind of event in a word, for cards and lists.</summary> */
export const MARKET_EVENT_KIND_LABEL: Record<MarketEventKind, string> = {
  shortage: 'Shortage',
  glut: 'Glut',
  boom: 'Construction boom',
};

/** <summary>Where an event is in its life: building up, holding at full strength, or winding down.</summary> */
export type MarketEventPhase = 'building' | 'peak' | 'easing';

/** <summary>An event's phase now and when its peak starts, when it starts easing, and when it ends.</summary> */
export interface MarketEventTimeline {
  phase: MarketEventPhase;
  peakStartMs: number;
  peakEndMs: number;
  endMs: number;
}

/** <summary>The nearest known market that can answer an event: a supplier for a shortage or boom, a buyer for a glut.</summary> */
export interface MarketEventLink {
  role: 'supplier' | 'buyer';
  systemId: string;
  good: string;
  /** <summary>Jumps from the supplier or buyer to the event's centre.</summary> */
  jumps: number;
  /** <summary>The good's price there against its base price.</summary> */
  priceRatio: number;
}

/** <summary>A short name for an event, such as "Tritanium shortage" or "Construction boom".</summary> */
export function marketEventTitle(mark: Pick<MarketEventMark, 'kind' | 'goods' | 'known'>): string {
  if (!mark.known) return 'Rumoured market event';
  if (mark.kind === 'boom') return MARKET_EVENT_KIND_LABEL.boom;
  const good = RESOURCE_REGISTRY[mark.goods[0]]?.name ?? mark.goods[0];
  return `${good} ${MARKET_EVENT_KIND_LABEL[mark.kind].toLowerCase()}`;
}

/** <summary>Where an event is in its life at a moment.</summary> */
export function marketEventTimeline(mark: Pick<MarketEventMark, 'startMs' | 'endMs'>, nowMs: number): MarketEventTimeline {
  const ramp = (mark.endMs - mark.startMs) * MARKET_EVENT_RAMP_SHARE;
  const peakStartMs = mark.startMs + ramp;
  const peakEndMs = mark.endMs - ramp;
  const phase: MarketEventPhase = nowMs < peakStartMs ? 'building' : nowMs < peakEndMs ? 'peak' : 'easing';
  return { phase, peakStartMs, peakEndMs, endMs: mark.endMs };
}

/** <summary>How much of an event reaches a point, from 1 at its centre to 0 at its edge.</summary> */
export function markReach(mark: Pick<MarketEventMark, 'x' | 'y' | 'radius'>, x: number, y: number): number {
  const distance = Math.hypot(x - mark.x, y - mark.y);
  if (distance >= mark.radius) return 0;
  const t = 1 - distance / mark.radius;
  return t * t * (3 - 2 * t);
}

const reachedCache = new WeakMap<readonly StarSystem[], Map<string, string[]>>();

/** <summary>The systems inside an event's reach, nearest the centre first.</summary> */
export function marketEventSystems(systems: readonly StarSystem[], mark: MarketEventMark): string[] {
  let bySystems = reachedCache.get(systems);
  if (!bySystems) {
    bySystems = new Map();
    reachedCache.set(systems, bySystems);
  }
  const cached = bySystems.get(mark.id);
  if (cached) return cached;
  const reached = systems
    .map(system => ({ id: system.id, distance: Math.hypot(system.x - mark.x, system.y - mark.y) }))
    .filter(entry => entry.distance < mark.radius)
    .sort((a, b) => a.distance - b.distance)
    .map(entry => entry.id);
  bySystems.set(mark.id, reached);
  return reached;
}

/** <summary>The known events that reach a system, strongest there first.</summary> */
export function marketEventsAt(marks: readonly MarketEventMark[], system: Pick<StarSystem, 'x' | 'y'>): MarketEventMark[] {
  return marks
    .filter(mark => mark.known && markReach(mark, system.x, system.y) > 0)
    .sort((a, b) => markReach(b, system.x, system.y) * b.intensity - markReach(a, system.x, system.y) * a.intensity);
}

/**
 * <summary>How strongly known events press on a system's market now: below 0 where shelves are emptied (shortages and booms), above 0 where they are flooded (gluts).</summary>
 * <returns>A value from -1 to 1, or null when no known event reaches the system.</returns>
 */
export function marketEventPressure(marks: readonly MarketEventMark[], system: Pick<StarSystem, 'x' | 'y'>): number | null {
  let pressure = 0;
  let touched = false;
  for (const mark of marks) {
    if (!mark.known) continue;
    const felt = markReach(mark, system.x, system.y) * mark.intensity;
    if (felt <= 0) continue;
    touched = true;
    pressure += mark.kind === 'glut' ? felt : -felt;
  }
  return touched ? Math.max(-1, Math.min(1, pressure)) : null;
}

const SUPPLIER_PRICE_AT_MOST = 1.02;
const BUYER_PRICE_AT_LEAST = 0.98;
const ROLE_THRESHOLD = 0.15;

/**
 * <summary>The nearest charted market outside an event that can answer it: one that makes the good or sells it near base for a shortage or boom, one that uses it or pays near base for a glut. Distance is in jumps from the event's centre at the standard jump range, and ties go to the better price.</summary>
 * <returns>The link, or null when the event is a rumour or no charted market qualifies.</returns>
 */
export function marketEventLink(state: GameState, systems: readonly StarSystem[], mark: MarketEventMark): MarketEventLink | null {
  if (!mark.known || mark.goods.length === 0) return null;
  const good = mark.goods[0];
  const base = state.systems.market.prices[good] ?? 0;
  if (base <= 0) return null;
  const role: MarketEventLink['role'] = mark.kind === 'glut' ? 'buyer' : 'supplier';
  const jumps = jumpCounts(jumpGraph(systems as StarSystem[], lyToUnits(MARKET_EVENT_LINK_RANGE_LY)), mark.centerSystemId);
  const charted = new Set(Object.keys(state.galaxy.visitedSystems ?? {}));
  charted.add(state.galaxy.currentSystemId);
  let best: MarketEventLink | null = null;
  for (const id of charted) {
    const hops = jumps.get(id);
    if (hops === undefined) continue;
    const system = getSystemById(state.galaxy.seed, id);
    if (markReach(mark, system.x, system.y) > 0) continue;
    const priceRatio = getLocalPrice(state, good, id) / base;
    const profile = getMarketProfile(state, good, id);
    const total = profile.producesPerHour + profile.usesPerHour;
    const balance = total > 0 ? (profile.producesPerHour - profile.usesPerHour) / total : 0;
    const fits = role === 'supplier'
      ? balance >= ROLE_THRESHOLD || priceRatio <= SUPPLIER_PRICE_AT_MOST
      : balance <= -ROLE_THRESHOLD || priceRatio >= BUYER_PRICE_AT_LEAST;
    if (!fits) continue;
    const better = !best || hops < best.jumps
      || (hops === best.jumps && (role === 'supplier' ? priceRatio < best.priceRatio : priceRatio > best.priceRatio));
    if (better) best = { role, systemId: id, good, jumps: hops, priceRatio };
  }
  return best;
}

/** <summary>How far the player is towards ending an event: weighted units traded, what it takes, and whether it is done.</summary> */
export interface MarketEventReliefStatus {
  units: number;
  needed: number;
  relieved: boolean;
}

/** <summary>The player's progress towards ending an event, sized from the event's centre when they have not traded towards it yet.</summary> */
export function marketEventReliefStatus(state: GameState, mark: MarketEventMark): MarketEventReliefStatus {
  if (mark.relief) return { units: mark.relief.units, needed: mark.relief.needed, relieved: mark.relief.relievedAt !== null };
  const event = marketEventById(state.galaxy.seed, mark.id);
  return { units: 0, needed: event ? marketEventReliefNeeded(state, event).needed : 0, relieved: false };
}
