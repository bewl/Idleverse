import { eventRegions } from '@/game/paths/charter.rules';
import { isFirstMarket } from '@/game/paths/pairs';
import { hasStep } from '@/game/paths/charter.rules';
import { treeValue } from '@/game/tree/effects';
import { KEPT_NPC_TRADE, SOLD_NPC_TRADE, chartFate } from '@/game/paths/charts';
import type { GameState, TradeRoute } from '@/types/game.types';
import type { NpcLaneRecord, StarSystem } from '@/types/galaxy.types';
import { GALAXY_WIDTH_LY, generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { COMPONENT_RESOURCE_IDS, MINERAL_IDS, MODULE_RESOURCE_IDS, ORE_IDS } from '@/game/resources/resourceRegistry';
import {
  NPC_CORP_MAX_REACH_LY,
  NPC_CORP_MIN_GAP,
  NPC_SPECIALITY_GOODS,
  npcCorpAt,
  npcCorpById,
  npcCorpLevel,
  type NpcCorp,
} from '@/game/systems/corporations/npcCorps';
import { workingPostAt } from '@/game/systems/factions/posts';
import {
  PRICE_CAP_FACTOR,
  PRICE_FLOOR_FACTOR,
  marketProfile,
  marketSize,
  marketTier,
  stockAt,
  stockPriceFactor,
  type MarketProfile,
} from '@/game/systems/market/marketStock';
import { getDemandMultiplier, getMarketProfile, getRoleLean } from '@/game/systems/market/marketLean';
import {
  MARKET_EVENT_UNTRADED_GOODS,
  activeMarketEvents,
  marketEventIntensity,
  marketEventReach,
  marketEventStockFactor,
  type MarketEvent,
} from '@/game/systems/market/marketEvents';

/** <summary>Why an NPC route runs: ordinary trade on a price gap, or hauling goods into or out of a market event.</summary> */
export type NpcLaneKind = 'relief' | 'trade';

/** <summary>One NPC trade route: a good bought in one system and sold in another by convoys that shuttle on a fixed rhythm.</summary> */
export interface NpcLane {
  id: string;
  kind: NpcLaneKind;
  /** <summary>The corporation that flies it.</summary> */
  corpId: string;
  /** <summary>Where the route stands among its corporation's: from 0, kept to the last, to 1, dropped first when it shrinks.</summary> */
  rank: number;
  fromId: string;
  toId: string;
  good: string;
  /** <summary>The price gap the route follows, as a share of the buy price, with nobody trading.</summary> */
  gap: number;
  buyLean: number;
  sellLean: number;
  /** <summary>Units per hour the route carries at full size.</summary> */
  fullFlow: number;
  startMs: number;
  endMs: number;
  /** <summary>True when the same route ran just before this stretch, so it does not grow from nothing.</summary> */
  continues: boolean;
  /** <summary>True when the same route runs on after this stretch, so it does not wind down.</summary> */
  runsOn: boolean;
  /** <summary>How long one leg takes, in real milliseconds.</summary> */
  legMs: number;
  /** <summary>How many convoys share the route.</summary> */
  convoys: number;
  /** <summary>Where in its round trip the first convoy is at time zero, from 0 to 1.</summary> */
  offset: number;
}

/** <summary>The farthest any NPC trader looks for a better price, in light-years.</summary> */
export const NPC_LANE_RANGE_LY = NPC_CORP_MAX_REACH_LY;

/** <summary>NPC routes are planned in slots of this many hours.</summary> */
export const NPC_LANE_SLOT_HOURS = 6;

/** <summary>How many slots a route runs before its traders look for a new one.</summary> */
export const NPC_LANE_LIFE_SLOTS = 8;

/** <summary>How long a new route takes to grow to its full size, in hours.</summary> */
export const NPC_LANE_GROW_HOURS = 8;

/** <summary>How long a route takes to wind down before it closes, in hours.</summary> */
export const NPC_LANE_CLOSE_HOURS = 4;

/** <summary>The smallest price gap any NPC trader flies for.</summary> */
export const NPC_LANE_MIN_GAP = NPC_CORP_MIN_GAP;

/** <summary>How far above its corporation's exit gap a route starts to shrink, as a share of the route's own price gap.</summary> */
export const NPC_LANE_CUT_SPAN = 0.25;

/** <summary>How many times longer than usual NPC traders stay away after the player stops trading, by how many ends of the route have a working post.</summary> */
export const NPC_RETURN_POST_FACTOR: readonly [number, number, number] = [1, 3, Infinity];

/** <summary>How long a returning route takes to grow back from nothing, in hours, by how many ends of the route have a working post.</summary> */
export const NPC_RETURN_GROW_HOURS: readonly [number, number, number] = [8, 24, Infinity];

/** <summary>The most NPC traders together move a market's settling stock, as a share of its normal stock.</summary> */
export const NPC_SHIFT_LIMIT = 0.35;

/** <summary>The share of a market's hourly use or output that relief convoys carry at an event's peak.</summary> */
export const NPC_RELIEF_SHARE = 0.08;

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const SLOT_MS = NPC_LANE_SLOT_HOURS * HOUR_MS;
const FEWEST_CHOICES = 5;
const MOST_CHOICES = 12;
const PICKY_GAP = 0.12;
const GUEST_CHANCE = 0.2;
const SPECIALITY_FOCUS = 0.8;
const RUN_RAMP = 0.06;
const MAX_FLOW_SHARE = 0.25;
const RELIEF_SOURCE_SHARE = 0.15;
const RELIEF_MAX_REACH = 0.3;
const PRESS_SHARE = 0.1;
const GONE_SHARE = 0.02;
const DISTANCE_COST_PER_LY = 0.0005;
const RISK_COST: Record<StarSystem['security'], number> = { highsec: 0, lowsec: 0.02, nullsec: 0.05 };
const LEG_BASE_MS = 90_000;
const LEG_PER_LY_MS = 15_000;
const LEG_MAX_MS = 8 * MINUTE_MS;
const SECOND_CONVOY_ISK = 60_000;
const THIRD_CONVOY_ISK = 400_000;
const SLOT_CACHE_LIMIT = 4;
const GOODS: readonly string[] = [...new Set<string>([...ORE_IDS, ...MINERAL_IDS, ...COMPONENT_RESOURCE_IDS, ...MODULE_RESOURCE_IDS])]
  .filter(id => !MARKET_EVENT_UNTRADED_GOODS.includes(id));

type LaneRoute = Pick<NpcLane, 'fromId' | 'toId' | 'good' | 'corpId'>;
type LaneBody = Omit<NpcLane, 'startMs' | 'endMs' | 'continues' | 'runsOn'>;

interface LaneBook {
  seed: number;
  prices: Readonly<Record<string, number>>;
  goods: readonly string[];
  grid: Map<string, StarSystem[]>;
  leans: Map<string, Float64Array>;
  choices: Map<string, LaneRoute[]>;
  bodies: Map<string, LaneBody>;
  own: Map<number, Map<string, NpcLane | null>>;
  touching: Map<number, Map<string, NpcLane[]>>;
  relief: Map<string, LaneBody | null>;
  residents: Map<string, NpcCorp>;
  every: Map<number, readonly NpcLane[]>;
}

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

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function distanceLy(a: StarSystem, b: StarSystem): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * GALAXY_WIDTH_LY;
}

const CELL = NPC_LANE_RANGE_LY / GALAXY_WIDTH_LY;
const signatures = new WeakMap<object, string>();
const books = new Map<string, LaneBook>();
const BOOK_LIMIT = 4;

function priceSignature(prices: Readonly<Record<string, number>>): string {
  let signature = signatures.get(prices);
  if (signature === undefined) {
    signature = GOODS.map(id => prices[id] ?? 0).join(',');
    signatures.set(prices, signature);
  }
  return signature;
}

let lastBook: { seed: number; prices: object; book: LaneBook } | null = null;

function laneBook(state: GameState): LaneBook {
  const { seed } = state.galaxy;
  const { prices } = state.systems.market;
  if (lastBook && lastBook.seed === seed && lastBook.prices === prices) return lastBook.book;
  const book = findLaneBook(seed, prices);
  lastBook = { seed, prices, book };
  return book;
}

function findLaneBook(seed: number, prices: Record<string, number>): LaneBook {
  const key = `${seed}|${priceSignature(prices)}`;
  const cached = books.get(key);
  if (cached) return cached;
  const grid = new Map<string, StarSystem[]>();
  for (const system of generateGalaxy(seed)) {
    if (marketTier(marketSize(seed, system.id)) === 'outpost') continue;
    const cell = `${Math.floor(system.x / CELL)}|${Math.floor(system.y / CELL)}`;
    const list = grid.get(cell);
    if (list) list.push(system);
    else grid.set(cell, [system]);
  }
  const book: LaneBook = {
    seed,
    prices: { ...prices },
    goods: GOODS.filter(id => (prices[id] ?? 0) > 0),
    grid,
    leans: new Map(),
    choices: new Map(),
    bodies: new Map(),
    own: new Map(),
    touching: new Map(),
    relief: new Map(),
    residents: new Map(),
    every: new Map(),
  };
  if (books.size >= BOOK_LIMIT) books.clear();
  books.set(key, book);
  return book;
}

function marketsNear(book: LaneBook, system: StarSystem): StarSystem[] {
  const cx = Math.floor(system.x / CELL);
  const cy = Math.floor(system.y / CELL);
  const near: StarSystem[] = [];
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (const other of book.grid.get(`${x}|${y}`) ?? []) {
        if (other.id !== system.id && distanceLy(system, other) <= NPC_LANE_RANGE_LY) near.push(other);
      }
    }
  }
  return near;
}

function leansOf(book: LaneBook, systemId: string): Float64Array {
  let row = book.leans.get(systemId);
  if (!row) {
    row = Float64Array.from(book.goods, good => getDemandMultiplier(book.seed, systemId, good));
    book.leans.set(systemId, row);
  }
  return row;
}

function standingProfile(book: LaneBook, systemId: string, good: string): MarketProfile {
  return marketProfile(book.seed, systemId, good, book.prices[good] ?? 0, getRoleLean(book.seed, systemId, good));
}

/**
 * <summary>The price gap between a route's ends for given stocks.</summary>
 * <param name="buyShare">Stock at the buy end as a share of normal.</param>
 * <param name="sellShare">Stock at the sell end as a share of normal.</param>
 * <returns>The gap as a share of the buy price; negative when buying costs more than selling brings.</returns>
 */
export function npcLaneGap(lane: Pick<NpcLane, 'buyLean' | 'sellLean'>, buyShare: number, sellShare: number): number {
  const buy = clamp(lane.buyLean * stockPriceFactor(buyShare), PRICE_FLOOR_FACTOR, PRICE_CAP_FACTOR);
  const sell = clamp(lane.sellLean * stockPriceFactor(sellShare), PRICE_FLOOR_FACTOR, PRICE_CAP_FACTOR);
  return sell / buy - 1;
}

function fullFlowFor(lane: Pick<NpcLane, 'buyLean' | 'sellLean' | 'gap'>, from: MarketProfile, to: MarketProfile, keepGap: number): number {
  let low = 0;
  let high = MAX_FLOW_SHARE * Math.min(from.producesPerHour, to.usesPerHour);
  const open = (flow: number) => npcLaneGap(lane, 1 - flow / Math.max(1e-9, from.producesPerHour), 1 + flow / Math.max(1e-9, to.usesPerHour)) >= lane.gap * keepGap;
  if (open(high)) return high;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (open(middle)) low = middle;
    else high = middle;
  }
  return low;
}

function convoyCount(iskPerHour: number): number {
  return iskPerHour >= THIRD_CONVOY_ISK ? 3 : iskPerHour >= SECOND_CONVOY_ISK ? 2 : 1;
}

function laneId(route: LaneRoute): string {
  return `${route.fromId}|${route.toId}|${route.good}|${route.corpId}`;
}

function legTime(ly: number, corp: NpcCorp): number {
  return Math.min(LEG_MAX_MS, LEG_BASE_MS + ly * LEG_PER_LY_MS) * corp.tripTime;
}

function laneBody(book: LaneBook, route: LaneRoute): LaneBody {
  const id = laneId(route);
  const cached = book.bodies.get(id);
  if (cached) return cached;
  const corp = npcCorpById(book.seed, route.corpId)!;
  const buyLean = getDemandMultiplier(book.seed, route.fromId, route.good);
  const sellLean = getDemandMultiplier(book.seed, route.toId, route.good);
  const gap = sellLean / buyLean - 1;
  const fullFlow = fullFlowFor({ buyLean, sellLean, gap }, standingProfile(book, route.fromId, route.good), standingProfile(book, route.toId, route.good), 1 - corp.gapTaken);
  const body: LaneBody = {
    ...route,
    id,
    kind: 'trade',
    rank: hashUnit(book.seed, id, 'npc-rank'),
    gap,
    buyLean,
    sellLean,
    fullFlow,
    legMs: legTime(distanceLy(getSystemById(book.seed, route.fromId), getSystemById(book.seed, route.toId)), corp),
    convoys: convoyCount(fullFlow * (book.prices[route.good] ?? 0)),
    offset: hashUnit(book.seed, id, 'npc-offset'),
  };
  book.bodies.set(id, body);
  return body;
}

function routeChoices(book: LaneBook, origin: StarSystem, corp: NpcCorp, focused: boolean): LaneRoute[] {
  const key = `${origin.id}|${corp.id}|${focused}`;
  const cached = book.choices.get(key);
  if (cached) return cached;
  const near = marketsNear(book, origin).filter(other => distanceLy(origin, other) <= corp.reachLy && !origin.restrictedBorders.includes(other.regionIndex));
  const own = leansOf(book, origin.id);
  const wares = focused ? NPC_SPECIALITY_GOODS[corp.speciality] : book.goods;
  const best = book.goods.map((good, index) => ({ index, good, toId: '', score: -Infinity })).filter(entry => wares.includes(entry.good));
  for (const other of near) {
    const row = leansOf(book, other.id);
    const cost = distanceLy(origin, other) * DISTANCE_COST_PER_LY + RISK_COST[other.security] * corp.caution;
    for (const entry of best) {
      const gap = row[entry.index] / own[entry.index] - 1;
      if (gap < corp.minGap || gap - cost <= entry.score) continue;
      entry.score = gap - cost;
      entry.toId = other.id;
    }
  }
  const choices = best
    .filter(entry => entry.toId)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.round(MOST_CHOICES - (MOST_CHOICES - FEWEST_CHOICES) * Math.min(1, corp.minGap / PICKY_GAP)))
    .map(({ good, toId }) => ({ fromId: origin.id, toId, good, corpId: corp.id }));
  book.choices.set(key, choices);
  return choices;
}

function residentCorp(book: LaneBook, origin: StarSystem): NpcCorp {
  let corp = book.residents.get(origin.id);
  if (!corp) {
    corp = npcCorpAt(book.seed, origin, hashUnit(book.seed, origin.id, 'npc-resident'));
    book.residents.set(origin.id, corp);
  }
  return corp;
}

function routeInStretch(book: LaneBook, origin: StarSystem, stretch: number): LaneRoute | null {
  const corp = hashUnit(book.seed, origin.id, stretch, 'npc-guest') < GUEST_CHANCE
    ? npcCorpAt(book.seed, origin, hashUnit(book.seed, origin.id, stretch, 'npc-visitor'))
    : residentCorp(book, origin);
  const focused = hashUnit(book.seed, origin.id, stretch, 'npc-focus') < SPECIALITY_FOCUS ? routeChoices(book, origin, corp, true) : [];
  const choices = focused.length > 0 ? focused : routeChoices(book, origin, corp, false);
  if (choices.length === 0) return null;
  return choices[Math.floor(hashUnit(book.seed, origin.id, stretch, 'npc-route') * choices.length)];
}

function perSlot<T>(cache: Map<number, Map<string, T>>, slot: number): Map<string, T> {
  let entry = cache.get(slot);
  if (!entry) {
    if (cache.size >= SLOT_CACHE_LIMIT) cache.clear();
    entry = new Map();
    cache.set(slot, entry);
  }
  return entry;
}

function laneFrom(book: LaneBook, origin: StarSystem, slot: number): NpcLane | null {
  const cache = perSlot(book.own, slot);
  const cached = cache.get(origin.id);
  if (cached !== undefined) return cached;
  const phase = Math.floor(hashUnit(book.seed, origin.id, 'npc-phase') * NPC_LANE_LIFE_SLOTS);
  const stretch = Math.floor((slot + phase) / NPC_LANE_LIFE_SLOTS);
  const route = routeInStretch(book, origin, stretch);
  let lane: NpcLane | null = null;
  if (route) {
    const body = laneBody(book, route);
    const same = (other: LaneRoute | null) => !!other && laneId(other) === body.id;
    const startMs = (stretch * NPC_LANE_LIFE_SLOTS - phase) * SLOT_MS;
    lane = {
      ...body,
      startMs,
      endMs: startMs + NPC_LANE_LIFE_SLOTS * SLOT_MS,
      continues: same(routeInStretch(book, origin, stretch - 1)),
      runsOn: same(routeInStretch(book, origin, stretch + 1)),
    };
  }
  cache.set(origin.id, lane);
  return lane;
}

function tradeLanesAt(book: LaneBook, systemId: string, slot: number): NpcLane[] {
  const cache = perSlot(book.touching, slot);
  const cached = cache.get(systemId);
  if (cached) return cached;
  const system = getSystemById(book.seed, systemId);
  const lanes: NpcLane[] = [];
  if (marketTier(marketSize(book.seed, systemId)) !== 'outpost') {
    const own = laneFrom(book, system, slot);
    if (own) lanes.push(own);
    for (const origin of marketsNear(book, system)) {
      const lane = laneFrom(book, origin, slot);
      if (lane && lane.toId === systemId) lanes.push(lane);
    }
  }
  cache.set(systemId, lanes);
  return lanes;
}

function reliefBody(book: LaneBook, event: MarketEvent): LaneBody | null {
  const cached = book.relief.get(event.id);
  if (cached !== undefined) return cached;
  const good = event.goods.find(id => book.goods.includes(id));
  let body: LaneBody | null = null;
  if (good) {
    const center = getSystemById(book.seed, event.centerSystemId);
    const inbound = event.kind !== 'glut';
    let partner: StarSystem | null = null;
    let best = Infinity;
    for (const other of marketsNear(book, center)) {
      if (marketEventReach(event, other.x, other.y) > RELIEF_MAX_REACH || center.restrictedBorders.includes(other.regionIndex)) continue;
      const lean = getDemandMultiplier(book.seed, other.id, good);
      const cost = (inbound ? lean : -lean) + distanceLy(center, other) * DISTANCE_COST_PER_LY;
      if (cost < best) { best = cost; partner = other; }
    }
    if (partner) {
      const corp = residentCorp(book, center);
      const fromId = inbound ? partner.id : center.id;
      const toId = inbound ? center.id : partner.id;
      const from = standingProfile(book, fromId, good);
      const to = standingProfile(book, toId, good);
      const buyLean = getDemandMultiplier(book.seed, fromId, good);
      const sellLean = getDemandMultiplier(book.seed, toId, good);
      const fullFlow = inbound
        ? Math.min(NPC_RELIEF_SHARE * to.usesPerHour, RELIEF_SOURCE_SHARE * from.producesPerHour)
        : Math.min(NPC_RELIEF_SHARE * from.producesPerHour, RELIEF_SOURCE_SHARE * to.usesPerHour);
      body = {
        id: `relief|${event.id}`,
        kind: 'relief',
        corpId: corp.id,
        rank: 0,
        fromId,
        toId,
        good,
        gap: sellLean / buyLean - 1,
        buyLean,
        sellLean,
        fullFlow,
        legMs: legTime(distanceLy(center, partner), corp),
        convoys: convoyCount(fullFlow * (book.prices[good] ?? 0)),
        offset: hashUnit(book.seed, event.id, 'npc-offset'),
      };
    }
  }
  if (book.relief.size > 512) book.relief.clear();
  book.relief.set(event.id, body);
  return body;
}

const reliefByEvents = new WeakMap<readonly MarketEvent[], { book: LaneBook; lanes: Map<string, NpcLane[]> }>();

function reliefLanesAt(state: GameState, book: LaneBook, systemId: string): readonly NpcLane[] {
  const events = activeMarketEvents(state.galaxy.seed, state.lastUpdatedAt, state.corp.foundedAt, eventRegions(state));
  if (events.length === 0) return [];
  let cached = reliefByEvents.get(events);
  if (!cached || cached.book !== book) {
    const lanes = new Map<string, NpcLane[]>();
    for (const event of events) {
      const body = reliefBody(book, event);
      if (!body) continue;
      const lane: NpcLane = { ...body, startMs: event.startMs, endMs: event.endMs, continues: false, runsOn: false };
      for (const id of [lane.fromId, lane.toId]) lanes.set(id, [...(lanes.get(id) ?? []), lane]);
    }
    cached = { book, lanes };
    reliefByEvents.set(events, cached);
  }
  return cached.lanes.get(systemId) ?? [];
}

/** <summary>The NPC routes that load or unload in a system at the state's game time, including ones the player has pushed out.</summary> */
export function npcLanesAt(state: GameState, systemId: string): NpcLane[] {
  const book = laneBook(state);
  const trade = tradeLanesAt(book, systemId, Math.floor(state.lastUpdatedAt / SLOT_MS));
  const relief = reliefLanesAt(state, book, systemId);
  return relief.length > 0 ? [...trade, ...relief] : trade;
}

/** <summary>Every NPC trade route in the galaxy at a moment, including ones their corporations have no ships for. Market event relief is left out.</summary>
 * <param name="nowMs">The moment; left out, the state's game time.</param>
 */
export function npcTradeLanes(state: GameState, nowMs: number = state.lastUpdatedAt): readonly NpcLane[] {
  const book = laneBook(state);
  const slot = Math.floor(nowMs / SLOT_MS);
  let all = book.every.get(slot);
  if (!all) {
    const lanes: NpcLane[] = [];
    for (const cell of book.grid.values()) {
      for (const origin of cell) {
        const lane = laneFrom(book, origin, slot);
        if (lane) lanes.push(lane);
      }
    }
    if (book.every.size >= SLOT_CACHE_LIMIT) book.every.clear();
    book.every.set(slot, lanes);
    all = lanes;
  }
  return all;
}

/**
 * <summary>Works out some of the galaxy's trade routes ahead of time, so the first hourly tick does not have to do them all at once. What it works out is remembered; call it again until it is done.</summary>
 * <param name="skip">How many systems earlier calls got through.</param>
 * <param name="budgetMs">How long this call may take.</param>
 * <returns>How many systems are done now, or null when all are.</returns>
 */
export function warmNpcTrade(state: GameState, skip: number, budgetMs: number): number | null {
  const book = laneBook(state);
  const slot = Math.floor(state.lastUpdatedAt / SLOT_MS);
  const until = performance.now() + budgetMs;
  let done = 0;
  for (const cell of book.grid.values()) {
    for (const origin of cell) {
      if (done++ < skip) continue;
      laneFrom(book, origin, slot);
      if (performance.now() >= until) return done;
    }
  }
  return null;
}

/** <summary>How far a route has grown on its own schedule, from 0 to 1, before anything the player does to it.</summary> */
export function npcLaneSchedule(lane: NpcLane, nowMs: number): number {
  if (nowMs < lane.startMs || nowMs >= lane.endMs) return 0;
  const grown = lane.continues ? 1 : (nowMs - lane.startMs) / (NPC_LANE_GROW_HOURS * HOUR_MS);
  const left = lane.runsOn ? 1 : (lane.endMs - nowMs) / (NPC_LANE_CLOSE_HOURS * HOUR_MS);
  return clamp(Math.min(grown, left), 0, 1);
}

function corpOf(state: GameState, lane: Pick<NpcLane, 'corpId'>): NpcCorp {
  return npcCorpById(state.galaxy.seed, lane.corpId)!;
}

function wantedShare(state: GameState, lane: NpcLane, gap: number): number {
  return clamp((gap - corpOf(state, lane).exitGap) / (NPC_LANE_CUT_SPAN * lane.gap), 0, 1);
}

/** <summary>How much of a route its corporation has the ships to run, from 0 to 1: routes low on its list go first when it shrinks.</summary> */
export function npcLaneStaffed(state: GameState, lane: NpcLane): number {
  return lane.kind === 'relief' ? 1 : clamp((npcCorpLevel(state, corpOf(state, lane)) - lane.rank) / RUN_RAMP, 0, 1);
}

function laneEventId(lane: NpcLane): string {
  return lane.id.slice('relief|'.length);
}

/** <summary>The size a route would run at now with no player trading against it, from 0 to 1: its schedule, cut while its corporation is short of ships or market events close its price gap.</summary> */
export function npcLaneLevel(state: GameState, lane: NpcLane): number {
  const nowMs = state.lastUpdatedAt;
  const events = activeMarketEvents(state.galaxy.seed, nowMs, state.corp.foundedAt, eventRegions(state));
  if (lane.kind === 'relief') {
    const event = events.find(candidate => candidate.id === laneEventId(lane));
    return event ? marketEventIntensity(event, nowMs, state.galaxy.eventRelief?.[event.id]) : 0;
  }
  const scheduled = npcLaneSchedule(lane, nowMs) * npcLaneStaffed(state, lane);
  if (scheduled <= 0 || !events.some(event => event.goods.includes(lane.good))) return scheduled;
  const factorAt = (id: string) => {
    const system = getSystemById(state.galaxy.seed, id);
    return marketEventStockFactor(events, system.x, system.y, lane.good, nowMs, state.galaxy.eventRelief);
  };
  const from = factorAt(lane.fromId);
  const to = factorAt(lane.toId);
  return from === 1 && to === 1 ? scheduled : scheduled * wantedShare(state, lane, npcLaneGap(lane, from, to));
}

/** <summary>The share of its size a route keeps against the player's trading, from 0 (pushed out) to 1 (untouched).</summary> */
export function npcLaneShare(state: GameState, lane: NpcLane): number {
  return lane.kind === 'relief' ? 1 : state.galaxy.npcLanes?.[lane.id]?.share ?? 1;
}

/**
 * <summary>Units per hour a route carries now.</summary>
 * <param name="share">The share it keeps against the player's trading; left out, the share it has now.</param>
 */
export function npcLaneFlow(state: GameState, lane: NpcLane, share: number = npcLaneShare(state, lane)): number {
  return share <= 0 ? 0 : lane.fullFlow * npcLaneLevel(state, lane) * share * placeTradeFactor(state, lane);
}

function placeTradeFactor(state: GameState, lane: NpcLane): number {
  if (!state.paths?.charts && !state.paths?.charters?.length && !state.paths?.firstMarkets) return 1;
  let factor = 1;
  let closed = false;
  let busy = false;
  for (const id of [lane.fromId, lane.toId]) {
    const system = getSystemById(state.galaxy.seed, id);
    const fate = chartFate(state, system);
    if (fate) factor *= Math.sqrt(fate === 'sold' ? SOLD_NPC_TRADE : KEPT_NPC_TRADE);
    closed ||= hasStep(state, system, 'war', 5) || isFirstMarket(state, id);
    busy ||= hasStep(state, system, 'port', 4);
  }
  return closed ? 0 : busy ? factor * PORT_NPC_TRADE : factor;
}

/** <summary>What the fourth Free port step multiplies NPC trade in its region by.</summary> */
export const PORT_NPC_TRADE = 2;

/** <summary>Units one convoy of a route carries at a given flow.</summary> */
export function npcConvoyLoad(lane: NpcLane, flowPerHour: number): number {
  return (flowPerHour * 2 * lane.legMs) / lane.convoys / HOUR_MS;
}

/**
 * <summary>Where a route's convoys are between two visits to one of its ends.</summary>
 * <param name="end">The buy end, where convoys load, or the sell end, where they unload.</param>
 * <returns>Milliseconds since a convoy last loaded or unloaded there, and until the next one does.</returns>
 */
export function npcLaneVisit(lane: NpcLane, end: 'from' | 'to', nowMs: number): { sinceMs: number; untilMs: number } {
  const every = (2 * lane.legMs) / lane.convoys;
  const trips = lane.convoys * (nowMs / (2 * lane.legMs) + lane.offset - (end === 'to' ? 0.5 : 0));
  const phase = trips - Math.floor(trips);
  return { sinceMs: phase * every, untilMs: (1 - phase) * every };
}

/** <summary>What NPC traders do to one market for one good: units per hour taken and brought, the shift in settling stock as a share of normal, and how far the last convoy's visit leaves stock off that level right now.</summary> */
export interface NpcMarketShift {
  takenPerHour: number;
  addedPerHour: number;
  share: number;
  ripple: number;
}

const NO_SHIFT: NpcMarketShift = { takenPerHour: 0, addedPerHour: 0, share: 0, ripple: 0 };

/**
 * <summary>What NPC traders do to a market at the state's game time. Their steady flow keeps stock lower where they buy and higher where they sell, and each convoy moves its load in one step when it arrives.</summary>
 * <param name="shareOf">The share each route keeps against the player; left out, the share it has now.</param>
 */
export function npcMarketShift(state: GameState, profile: MarketProfile, systemId: string, resourceId: string, shareOf?: (lane: NpcLane) => number): NpcMarketShift {
  if (profile.normalStock <= 0) return NO_SHIFT;
  let takenPerHour = 0;
  let addedPerHour = 0;
  let ripple = 0;
  for (const lane of npcLanesAt(state, systemId)) {
    if (lane.good !== resourceId) continue;
    const flow = npcLaneFlow(state, lane, shareOf?.(lane));
    if (flow <= 0) continue;
    const loading = lane.fromId === systemId;
    const visit = npcLaneVisit(lane, loading ? 'from' : 'to', state.lastUpdatedAt);
    const phase = visit.sinceMs / (visit.sinceMs + visit.untilMs);
    ripple += npcConvoyLoad(lane, flow) * (loading ? phase - 0.5 : 0.5 - phase);
    if (loading) takenPerHour += flow;
    else addedPerHour += flow;
  }
  if (takenPerHour === 0 && addedPerHour === 0) return NO_SHIFT;
  const share = addedPerHour / Math.max(1e-9, profile.usesPerHour) - takenPerHour / Math.max(1e-9, profile.producesPerHour);
  return { takenPerHour, addedPerHour, share: clamp(share, -NPC_SHIFT_LIMIT, NPC_SHIFT_LIMIT), ripple };
}

/**
 * <summary>The share of its size a route settles at while the player's trades hold the stock at its ends off their level: it shrinks as the price gap closes and leaves once the gap no longer pays.</summary>
 * <param name="fromOff">How far the player's trades hold the buy end's stock off its level, as a share of normal; negative when the player buys there.</param>
 * <param name="toOff">The same for the sell end; positive when the player sells there.</param>
 * <returns>From 0 to 1.</returns>
 */
export function npcShareAgainst(state: GameState, lane: NpcLane, fromOff: number, toOff: number): number {
  if (lane.kind === 'relief') return 1;
  const flow = lane.fullFlow * npcLaneSchedule(lane, state.lastUpdatedAt) * npcLaneStaffed(state, lane);
  const from = getMarketProfile(state, lane.good, lane.fromId);
  const to = getMarketProfile(state, lane.good, lane.toId);
  const wantedAt = (share: number) => wantedShare(
    state,
    lane,
    npcLaneGap(lane, 1 + fromOff - (share * flow) / Math.max(1e-9, from.producesPerHour), 1 + toOff + (share * flow) / Math.max(1e-9, to.usesPerHour)),
  );
  if (wantedAt(1) >= 1) return 1;
  if (wantedAt(0) <= GONE_SHARE) return 0;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 20; i++) {
    const middle = (low + high) / 2;
    if (wantedAt(middle) >= middle) low = middle;
    else high = middle;
  }
  return low <= GONE_SHARE ? 0 : low;
}

function playerOffset(state: GameState, good: string, systemId: string): number {
  const entry = state.galaxy.marketStock?.[systemId]?.[good];
  if (!entry) return 0;
  const profile = getMarketProfile(state, good, systemId);
  if (profile.normalStock <= 0) return 0;
  const settled = entry.target ?? profile.normalStock;
  return (stockAt(profile, { ...entry, target: settled }, state.lastUpdatedAt, profile.normalStock) - profile.normalStock) / profile.normalStock;
}

/** <summary>How many ends of a route have a working post, which keeps NPC traders away for longer.</summary> */
export function npcLanePosts(state: GameState, lane: Pick<NpcLane, 'fromId' | 'toId'>): 0 | 1 | 2 {
  return ((workingPostAt(state, lane.fromId) ? 1 : 0) + (workingPostAt(state, lane.toId) ? 1 : 0)) as 0 | 1 | 2;
}

/** <summary>Hours a corporation stays away from a route after the player stops trading there: its own habit, longer with skills and with a working post at one end and for good with one at both.</summary> */
export function npcReturnHours(state: GameState, lane: Pick<NpcLane, 'fromId' | 'toId' | 'corpId'>): number {
  return corpOf(state, lane).returnHours * NPC_RETURN_POST_FACTOR[npcLanePosts(state, lane)] * (1 + treeValue(state, 'npcBack'));
}

/** <summary>When a route the player cut back starts to grow again: null while it is untouched, Infinity while posts at both ends keep it out.</summary> */
export function npcReturnAt(state: GameState, lane: NpcLane): number | null {
  const record = state.galaxy.npcLanes?.[lane.id];
  return record ? record.pressedAt + npcReturnHours(state, lane) * HOUR_MS : null;
}

/** <summary>Something that happened to an NPC route the player also trades on.</summary> */
export interface NpcLaneNews {
  kind: 'opened' | 'full' | 'closed' | 'pushed-out' | 'returning';
  laneId: string;
  corpId: string;
  good: string;
  fromId: string;
  toId: string;
  /** <summary>When it happened, in ms of game time.</summary> */
  at: number;
}

/** <summary>Whether a player's trade route buys or sells the same good in a market an NPC route uses the same way.</summary> */
export function routeMeetsLane(route: Pick<TradeRoute, 'resourceId' | 'fromSystemId' | 'toSystemId' | 'mode' | 'pickFromPost' | 'dropAtPost'>, lane: Pick<NpcLane, 'fromId' | 'toId' | 'good'>): boolean {
  if (route.resourceId !== lane.good) return false;
  const buys = route.mode !== 'export' && !route.pickFromPost;
  const sells = route.mode !== 'import' && !route.dropAtPost;
  return (buys && route.fromSystemId === lane.fromId) || (sells && route.toSystemId === lane.toId);
}

function scheduleNews(lane: NpcLane, sinceMs: number, nowMs: number): NpcLaneNews['kind'] | null {
  const passed = (at: number) => at > sinceMs && at <= nowMs;
  if (!lane.continues && passed(lane.startMs)) return 'opened';
  if (!lane.continues && passed(lane.startMs + NPC_LANE_GROW_HOURS * HOUR_MS)) return 'full';
  return !lane.runsOn && passed(lane.endMs - NPC_LANE_CLOSE_HOURS * HOUR_MS) ? 'closed' : null;
}

function laneFromId(state: GameState, book: LaneBook, id: string): NpcLane | null {
  const [fromId, toId, good, corpId] = id.split('|');
  if (!fromId || !toId || !good || !corpId || !book.goods.includes(good) || !npcCorpById(book.seed, corpId)) return null;
  const running = tradeLanesAt(book, fromId, Math.floor(state.lastUpdatedAt / SLOT_MS)).find(lane => lane.id === id);
  return running ?? { ...laneBody(book, { fromId, toId, good, corpId }), startMs: 0, endMs: 0, continues: false, runsOn: false };
}

/**
 * <summary>Moves NPC routes on by whole minutes. Routes the player's trading has squeezed shrink towards what the price gap still pays for; once the player stops, they stay away for a while and then grow back, slower where the corporation has a post and never while it has one at both ends.</summary>
 * <param name="nowMs">The end of the tick; the state's own time is its start.</param>
 * <returns>The state, unchanged when no minute passed or nothing moved, and news about routes the player also trades on.</returns>
 */
export function tickNpcTrade(state: GameState, nowMs: number): { state: GameState; news: NpcLaneNews[] } {
  const sinceMs = Math.floor(state.lastUpdatedAt / MINUTE_MS) * MINUTE_MS;
  const untilMs = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS;
  if (untilMs <= sinceMs) return { state, news: [] };
  const hours = (untilMs - sinceMs) / HOUR_MS;
  const now: GameState = { ...state, lastUpdatedAt: untilMs };
  const book = laneBook(now);
  const news: NpcLaneNews[] = [];
  const routes = now.systems.fleet.tradeRoutes ?? [];
  const tell = (lane: NpcLane, kind: NpcLaneNews['kind']) => {
    if (!routes.some(route => routeMeetsLane(route, lane)) || news.some(item => item.laneId === lane.id && item.kind === kind)) return;
    news.push({ kind, laneId: lane.id, corpId: lane.corpId, good: lane.good, fromId: lane.fromId, toId: lane.toId, at: untilMs });
  };

  const before = now.galaxy.npcLanes ?? {};
  const lanes = new Map<string, NpcLane>();
  for (const id of Object.keys(before)) {
    const lane = laneFromId(now, book, id);
    if (lane) lanes.set(id, lane);
  }
  for (const [systemId, goods] of Object.entries(now.galaxy.marketStock ?? {})) {
    for (const lane of npcLanesAt(now, systemId)) {
      if (lane.kind === 'trade' && goods[lane.good]) lanes.set(lane.id, lane);
    }
  }

  const next: Record<string, NpcLaneRecord> = {};
  let changed = Object.keys(before).some(id => !lanes.has(id));
  for (const [id, lane] of lanes) {
    const record = before[id] ?? { share: 1, pressedAt: 0 };
    const fromOff = playerOffset(now, lane.good, lane.fromId);
    const toOff = playerOffset(now, lane.good, lane.toId);
    const pressed = fromOff !== 0 || toOff !== 0 ? 1 - npcLaneGap(lane, 1 + fromOff, 1 + toOff) / lane.gap >= PRESS_SHARE : false;
    const target = pressed && npcLaneSchedule(lane, untilMs) > 0 && npcLaneStaffed(now, lane) > 0 ? npcShareAgainst(now, lane, fromOff, toOff) : 1;
    let share = record.share;
    let pressedAt = record.pressedAt;
    if (pressed) {
      pressedAt = untilMs;
      if (target < share) share = Math.max(target, share - hours * (1 + treeValue(now, 'npcAway')) / corpOf(now, lane).leaveHours);
    } else {
      const posts = npcLanePosts(now, lane);
      const growing = Math.min(hours, (untilMs - pressedAt) / HOUR_MS - npcReturnHours(now, lane));
      if (growing > 0) share = Math.min(1, share + growing / NPC_RETURN_GROW_HOURS[posts]);
    }
    if (share <= 0 && record.share > 0) tell(lane, 'pushed-out');
    if (share > 0 && record.share <= 0) tell(lane, 'returning');
    if (share >= 1) {
      changed ||= id in before;
      continue;
    }
    next[id] = share === record.share && pressedAt === record.pressedAt ? record : { share, pressedAt };
    changed ||= next[id] !== before[id];
  }

  for (const route of routes) {
    for (const systemId of [route.fromSystemId, route.toSystemId]) {
      for (const lane of npcLanesAt(now, systemId)) {
        if (lane.kind !== 'trade' || (next[lane.id]?.share ?? 1) <= 0 || npcLaneStaffed(now, lane) <= 0) continue;
        const kind = scheduleNews(lane, sinceMs, untilMs);
        if (kind) tell(lane, kind);
      }
    }
  }

  return { state: changed ? { ...state, galaxy: { ...state.galaxy, npcLanes: next } } : state, news };
}
