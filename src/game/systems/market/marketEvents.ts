import { regionMap } from '@/game/paths/places';
import { GALAXY_SYSTEM_COUNT, GALAXY_WIDTH_LY, getSystemById, getSystemByIndex } from '@/game/galaxy/galaxy.gen';
import { COMPONENT_RESOURCE_IDS, MINERAL_IDS, MODULE_RESOURCE_IDS, ORE_IDS } from '@/game/resources/resourceRegistry';
import { marketSize, marketTier, type MarketTier } from '@/game/systems/market/marketStock';
import type { MarketEventRelief, SystemSecurity } from '@/types/galaxy.types';

export type { MarketEventRelief };

/** <summary>What a market event does: a shortage empties shelves, a glut floods them, and a construction boom buys up parts and modules.</summary> */
export type MarketEventKind = 'shortage' | 'glut' | 'boom';

/** <summary>One market event: an area of the galaxy where some goods run short or pile up for a while.</summary> */
export interface MarketEvent {
  id: string;
  kind: MarketEventKind;
  centerSystemId: string;
  /** <summary>The centre's position on the galactic plane, in normalised galaxy units.</summary> */
  x: number;
  y: number;
  /** <summary>How far the event reaches from its centre, in normalised galaxy units.</summary> */
  radius: number;
  goods: readonly string[];
  /** <summary>What the event multiplies a market's settling stock by at its centre and at its peak: below 1 empties shelves, above 1 floods them.</summary> */
  strength: number;
  startMs: number;
  endMs: number;
}

/** <summary>New events are scheduled in slots of this many hours.</summary> */
export const MARKET_EVENT_SLOT_HOURS = 4;

/** <summary>How many events start somewhere in the galaxy during each slot.</summary> */
export const MARKET_EVENTS_PER_SLOT = 2;

/** <summary>The shortest an event lasts, in hours.</summary> */
export const MARKET_EVENT_MIN_HOURS = 12;

/** <summary>The longest an event lasts, in hours.</summary> */
export const MARKET_EVENT_MAX_HOURS = 48;

/** <summary>How an event's centre stretches or shortens it: busy, safe space refills shelves quickly, while remote space is slow to recover.</summary> */
export const MARKET_EVENT_LENGTH_BY_SECURITY: Record<SystemSecurity, number> = { highsec: 0.8, lowsec: 1.1, nullsec: 1.5 };

/** <summary>How a market's tier stretches or shortens an event centred on it: hubs see the most traffic, outposts the least.</summary> */
export const MARKET_EVENT_LENGTH_BY_TIER: Record<MarketTier, number> = { hub: 0.8, town: 1, outpost: 1.15 };

/** <summary>The most an event's centre can stretch it.</summary> */
export const MARKET_EVENT_MAX_LENGTH_FACTOR = Math.max(...Object.values(MARKET_EVENT_LENGTH_BY_SECURITY)) * Math.max(...Object.values(MARKET_EVENT_LENGTH_BY_TIER));

/** <summary>How long a relieved event takes to fade away, in hours.</summary> */
export const MARKET_EVENT_RELIEF_FADE_HOURS = 2;

/** <summary>A new corporation sees no events for this many hours, so it learns the steady market first.</summary> */
export const MARKET_EVENT_GRACE_HOURS = 2;

/** <summary>The share of an event's life spent building up, and again winding down.</summary> */
export const MARKET_EVENT_RAMP_SHARE = 0.25;

/** <summary>The smallest and largest reach of an event, in light-years.</summary> */
export const MARKET_EVENT_RADIUS_LY: readonly [number, number] = [12, 30];

const HOUR_MS = 3_600_000;
const SLOT_MS = MARKET_EVENT_SLOT_HOURS * HOUR_MS;
const LOOKBACK_SLOTS = Math.ceil((MARKET_EVENT_MAX_HOURS * MARKET_EVENT_MAX_LENGTH_FACTOR) / MARKET_EVENT_SLOT_HOURS) + 1;
const RELIEF_FADE_MS = MARKET_EVENT_RELIEF_FADE_HOURS * HOUR_MS;
const BOOM_GOODS = 3;
const SLOT_CACHE_LIMIT = 512;

const KIND_ROLLS: ReadonlyArray<{ kind: MarketEventKind; upTo: number }> = [
  { kind: 'shortage', upTo: 0.45 },
  { kind: 'glut', upTo: 0.75 },
  { kind: 'boom', upTo: 1 },
];

const STRENGTH_RANGE: Record<MarketEventKind, readonly [number, number]> = {
  shortage: [0.2, 0.45],
  glut: [2, 3],
  boom: [0.4, 0.6],
};

/** <summary>Goods made only for the corporation's own use and never sold on station markets, so no event touches them.</summary> */
export const MARKET_EVENT_UNTRADED_GOODS: readonly string[] = ['pos-core'];

const TRADED_PARTS: readonly string[] = COMPONENT_RESOURCE_IDS.filter(id => !MARKET_EVENT_UNTRADED_GOODS.includes(id));
const RAW_GOODS: readonly string[] = [...ORE_IDS, ...MINERAL_IDS];
const SHORTAGE_GOODS: readonly string[] = [...RAW_GOODS, ...TRADED_PARTS];
const BOOM_POOL: readonly string[] = [...TRADED_PARTS, ...MODULE_RESOURCE_IDS];

function hashUnit(...parts: Array<string | number>): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ 0x2f, 0xbf58476d) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 15), 0x94d049bb) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 0x100000000;
}

function lerp(range: readonly [number, number], t: number): number {
  return range[0] + (range[1] - range[0]) * t;
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function pickGoods(pool: readonly string[], count: number, ...seedParts: Array<string | number>): string[] {
  const picked: string[] = [];
  for (let i = 0; picked.length < Math.min(count, pool.length) && i < count * 8; i++) {
    const good = pool[Math.floor(hashUnit(...seedParts, 'good', i) * pool.length)];
    if (!picked.includes(good)) picked.push(good);
  }
  return picked;
}

/** <summary>How much an event centred on a system is stretched or shortened by the system's security and market tier.</summary> */
export function marketEventLengthFactor(seed: number, systemId: string, security: SystemSecurity): number {
  return MARKET_EVENT_LENGTH_BY_SECURITY[security] * MARKET_EVENT_LENGTH_BY_TIER[marketTier(marketSize(seed, systemId))];
}

function generateEvent(seed: number, slot: number, index: number): MarketEvent {
  const roll = (part: string) => hashUnit(seed, 'market-event', slot, index, part);
  const kind = KIND_ROLLS.find(entry => roll('kind') < entry.upTo)?.kind ?? 'boom';
  const center = getSystemByIndex(seed, Math.floor(roll('center') * GALAXY_SYSTEM_COUNT));
  const startMs = slot * SLOT_MS + Math.floor(roll('start') * SLOT_MS);
  const hours = lerp([MARKET_EVENT_MIN_HOURS, MARKET_EVENT_MAX_HOURS], roll('length')) * marketEventLengthFactor(seed, center.id, center.security);
  const goods = kind === 'boom'
    ? pickGoods(BOOM_POOL, BOOM_GOODS, seed, slot, index)
    : pickGoods(kind === 'glut' ? RAW_GOODS : SHORTAGE_GOODS, 1, seed, slot, index);
  return {
    id: `mev-${slot}-${index}`,
    kind,
    centerSystemId: center.id,
    x: center.x,
    y: center.y,
    radius: lerp(MARKET_EVENT_RADIUS_LY, roll('radius')) / GALAXY_WIDTH_LY,
    goods,
    strength: lerp(STRENGTH_RANGE[kind], roll('strength')),
    startMs,
    endMs: startMs + Math.round(hours * HOUR_MS),
  };
}

/** <summary>Minutes after founding when the first shortage reaches HQ.</summary> */
export const FIRST_SHORTAGE_DELAY_MINUTES = 8;

/** <summary>How long the first shortage lasts.</summary> */
export const FIRST_SHORTAGE_HOURS = 5;

const FIRST_SHORTAGE_GOOD = 'ferrock';
const FIRST_SHORTAGE_RADIUS_LY = 14;
const FIRST_SHORTAGE_STRENGTH = 0.3;

/**
 * <summary>The shortage every new corporation meets: the ore its starting miners dig runs short around HQ a few minutes after founding, so selling pays more for a while and prices are seen to move.</summary>
 * <returns>The same event for the same seed and founding time; it sits outside the regular schedule and ignores its grace period.</returns>
 */
export function firstShortage(seed: number, foundedAtMs: number): MarketEvent {
  const home = getSystemById(seed, 'home');
  const startMs = foundedAtMs + FIRST_SHORTAGE_DELAY_MINUTES * 60_000;
  return {
    id: `mev-first-${foundedAtMs}`,
    kind: 'shortage',
    centerSystemId: home.id,
    x: home.x,
    y: home.y,
    radius: FIRST_SHORTAGE_RADIUS_LY / GALAXY_WIDTH_LY,
    goods: [FIRST_SHORTAGE_GOOD],
    strength: FIRST_SHORTAGE_STRENGTH,
    startMs,
    endMs: startMs + FIRST_SHORTAGE_HOURS * HOUR_MS,
  };
}

const slotCache = new Map<string, MarketEvent[]>();

function eventsInSlot(seed: number, slot: number): MarketEvent[] {
  const key = `${seed}:${slot}`;
  const cached = slotCache.get(key);
  if (cached) return cached;
  const events = Array.from({ length: MARKET_EVENTS_PER_SLOT }, (_, index) => generateEvent(seed, slot, index));
  if (slotCache.size >= SLOT_CACHE_LIMIT) slotCache.clear();
  slotCache.set(key, events);
  return events;
}

/** <summary>Hours between the events of a region where one is always running.</summary> */
export const REGION_EVENT_SLOT_HOURS = 18;

/** <summary>How long each of those events lasts, in hours, so the next one starts before it ends.</summary> */
export const REGION_EVENT_HOURS = 30;

/** <summary>One event of a region where a charter keeps one always running.</summary> */
export function regionMarketEvent(seed: number, regionIndex: number, slot: number): MarketEvent | null {
  const systems = regionMap(seed).get(regionIndex) ?? [];
  if (systems.length === 0) return null;
  const roll = (part: string) => hashUnit(seed, 'region-event', regionIndex, slot, part);
  const kind = KIND_ROLLS.find(entry => roll('kind') < entry.upTo)?.kind ?? 'boom';
  const center = systems[Math.floor(roll('center') * systems.length)];
  const startMs = slot * REGION_EVENT_SLOT_HOURS * HOUR_MS;
  return {
    id: `mev-region-${regionIndex}-${slot}`, kind, centerSystemId: center.id, x: center.x, y: center.y,
    radius: lerp(MARKET_EVENT_RADIUS_LY, roll('radius')) / GALAXY_WIDTH_LY,
    goods: kind === 'boom' ? pickGoods(BOOM_POOL, BOOM_GOODS, seed, regionIndex, slot, 'region') : pickGoods(kind === 'glut' ? RAW_GOODS : SHORTAGE_GOODS, 1, seed, regionIndex, slot, 'region'),
    strength: lerp(STRENGTH_RANGE[kind], roll('strength')), startMs, endMs: startMs + REGION_EVENT_HOURS * HOUR_MS,
  };
}

let lastActive: { seed: number; nowMs: number; notBeforeMs: number; regions: string; events: MarketEvent[] } | null = null;

/**
 * <summary>Every market event under way at a moment. The schedule is fixed by the galaxy seed and the clock, so it needs no saving and stays right across time spent away.</summary>
 * <param name="foundedAtMs">When the corporation was founded: events that began before its grace period ends are left out.</param>
 * <param name="regions">Regions whose charter keeps an event always running.</param>
 * <returns>Events with nowMs between their start and end, oldest first; the same array for as long as the same events stay under way.</returns>
 */
export function activeMarketEvents(seed: number, nowMs: number, foundedAtMs: number, regions: readonly number[] = []): MarketEvent[] {
  const notBeforeMs = foundedAtMs + MARKET_EVENT_GRACE_HOURS * HOUR_MS;
  if (lastActive && lastActive.seed === seed && lastActive.nowMs === nowMs && lastActive.notBeforeMs === notBeforeMs && lastActive.regions === regions.join()) return lastActive.events;
  const events: MarketEvent[] = [];
  const first = firstShortage(seed, foundedAtMs);
  if (first.startMs <= nowMs && nowMs < first.endMs) events.push(first);
  if (nowMs >= notBeforeMs) {
    const lastSlot = Math.floor(nowMs / SLOT_MS);
    for (let slot = lastSlot - LOOKBACK_SLOTS; slot <= lastSlot; slot++) {
      for (const event of eventsInSlot(seed, slot)) {
        if (event.startMs >= notBeforeMs && event.startMs <= nowMs && nowMs < event.endMs) events.push(event);
      }
    }
  }
  const regionSlot = Math.floor(nowMs / (REGION_EVENT_SLOT_HOURS * HOUR_MS));
  for (const regionIndex of regions) {
    for (const slot of [regionSlot - 1, regionSlot]) {
      const event = regionMarketEvent(seed, regionIndex, slot);
      if (event && event.startMs <= nowMs && nowMs < event.endMs) events.push(event);
    }
  }
  const before = lastActive?.seed === seed ? lastActive.events : undefined;
  const same = before && before.length === events.length && before.every((event, index) => event.id === events[index].id);
  lastActive = { seed, nowMs, notBeforeMs, regions: regions.join(), events: same ? before : events };
  return lastActive.events;
}

/**
 * <summary>Events that have not begun yet but will within a horizon, read from the same fixed schedule as the events under way.</summary>
 * <param name="horizonMs">How far ahead to look.</param>
 * <param name="regions">Regions whose charter keeps an event always running.</param>
 * <returns>Events starting after nowMs and no later than nowMs + horizonMs, soonest first.</returns>
 */
export function upcomingMarketEvents(seed: number, nowMs: number, foundedAtMs: number, horizonMs: number, regions: readonly number[] = []): MarketEvent[] {
  if (horizonMs <= 0) return [];
  const notBeforeMs = foundedAtMs + MARKET_EVENT_GRACE_HOURS * HOUR_MS;
  const untilMs = nowMs + horizonMs;
  const events: MarketEvent[] = [];
  const first = firstShortage(seed, foundedAtMs);
  if (first.startMs > nowMs && first.startMs <= untilMs) events.push(first);
  for (let slot = Math.floor(nowMs / SLOT_MS); slot <= Math.floor(untilMs / SLOT_MS); slot++) {
    for (const event of eventsInSlot(seed, slot)) {
      if (event.startMs > nowMs && event.startMs <= untilMs && event.startMs >= notBeforeMs) events.push(event);
    }
  }
  const regionSlotMs = REGION_EVENT_SLOT_HOURS * HOUR_MS;
  for (const regionIndex of regions) {
    for (let slot = Math.floor(nowMs / regionSlotMs); slot <= Math.floor(untilMs / regionSlotMs); slot++) {
      const event = regionMarketEvent(seed, regionIndex, slot);
      if (event && event.startMs > nowMs && event.startMs <= untilMs) events.push(event);
    }
  }
  return events.sort((a, b) => a.startMs - b.startMs);
}

/**
 * <summary>The event a schedule id names, such as "mev-124850-0", or the first shortage's id, such as "mev-first-1766300000000".</summary>
 * <returns>The event, or null when the id is not one.</returns>
 */
export function marketEventById(seed: number, id: string): MarketEvent | null {
  const firstMatch = /^mev-first-(\d+)$/.exec(id);
  if (firstMatch) return firstShortage(seed, Number(firstMatch[1]));
  const regionMatch = /^mev-region-(\d+)-(\d+)$/.exec(id);
  if (regionMatch) return regionMarketEvent(seed, Number(regionMatch[1]), Number(regionMatch[2]));
  const match = /^mev-(-?\d+)-(\d+)$/.exec(id);
  if (!match) return null;
  const index = Number(match[2]);
  return index < MARKET_EVENTS_PER_SLOT ? eventsInSlot(seed, Number(match[1]))[index] ?? null : null;
}

/**
 * <summary>How strongly an event is felt at a moment: it builds up, holds at full strength, then winds down. Once the player relieves it, it fades away over a couple of hours instead.</summary>
 * <param name="relief">The player's relief record for the event, if any.</param>
 * <returns>0 before it starts, after it ends and once a relieved event has faded; 1 at its peak.</returns>
 */
export function marketEventIntensity(event: MarketEvent, nowMs: number, relief?: MarketEventRelief): number {
  if (nowMs <= event.startMs || nowMs >= event.endMs) return 0;
  const progress = (nowMs - event.startMs) / (event.endMs - event.startMs);
  const scheduled = progress < MARKET_EVENT_RAMP_SHARE ? smoothstep(progress / MARKET_EVENT_RAMP_SHARE)
    : progress > 1 - MARKET_EVENT_RAMP_SHARE ? smoothstep((1 - progress) / MARKET_EVENT_RAMP_SHARE)
    : 1;
  if (!relief || relief.relievedAt === null) return scheduled;
  return scheduled * (1 - smoothstep((nowMs - relief.relievedAt) / RELIEF_FADE_MS));
}

/** <summary>Whether a relieved event has faded away completely.</summary> */
export function marketEventFaded(relief: MarketEventRelief | undefined, nowMs: number): boolean {
  return !!relief && relief.relievedAt !== null && nowMs - relief.relievedAt >= RELIEF_FADE_MS;
}

/** <summary>Which way a trade has to go to relieve an event: selling into a shortage or boom, buying out of a glut.</summary> */
export function relievesEvent(kind: MarketEventKind, unitsDelta: number): boolean {
  return kind === 'glut' ? unitsDelta < 0 : unitsDelta > 0;
}

/**
 * <summary>How much of an event reaches a point on the galactic plane, fading smoothly from the centre to the edge.</summary>
 * <returns>1 at the centre, 0 at or beyond the event's radius.</returns>
 */
export function marketEventReach(event: MarketEvent, x: number, y: number): number {
  const dx = x - event.x;
  const dy = y - event.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  return distance >= event.radius ? 0 : smoothstep(1 - distance / event.radius);
}

/**
 * <summary>What the events under way multiply a market's settling stock by for one good at one point. Overlapping events combine, and relieved events fade out.</summary>
 * <param name="reliefs">The player's relief records, keyed by event id.</param>
 * <returns>1 when no event touches the good there.</returns>
 */
export function marketEventStockFactor(events: readonly MarketEvent[], x: number, y: number, resourceId: string, nowMs: number, reliefs?: Readonly<Record<string, MarketEventRelief>>): number {
  let factor = 1;
  for (const event of events) {
    if (!event.goods.includes(resourceId)) continue;
    const felt = marketEventReach(event, x, y) * marketEventIntensity(event, nowMs, reliefs?.[event.id]);
    if (felt > 0) factor *= 1 + (event.strength - 1) * felt;
  }
  return factor;
}
