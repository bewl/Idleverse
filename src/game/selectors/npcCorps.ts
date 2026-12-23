import { licenceStep } from '@/game/licences/licences.logic';
import type { GameState } from '@/types/game.types';
import { chartedName, isCharted } from '@/game/galaxy/charted';
import { GALAXY_WIDTH_LY, generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { estimatePathSeconds } from '@/game/systems/fleet/fleet.orders';
import { npcCorpLedger } from '@/game/systems/corporations/npcCorpLife';
import {
  NPC_CONTACT_NEEDED,
  NPC_SPECIALITY_LABEL,
  npcCorpById,
  npcCorpContact,
  npcCorpKnown,
  npcCorpLabel,
  npcCorps,
  type NpcCorp,
} from '@/game/systems/corporations/npcCorps';
import { NPC_LANE_SLOT_HOURS, npcLaneFlow, npcLaneShare, npcLaneStaffed, npcLanesAt, npcTradeLanes, routeMeetsLane, type NpcLane } from '@/game/systems/market/npcTrade';
import { cachedPath, travelProfile } from '@/game/selectors/trade';

/** <summary>Something the player can learn about a corporation, and the licence step that shows it.</summary> */
export type CorpFactId = 'convoys' | 'isk' | 'home' | 'reach' | 'opens' | 'exit' | 'leave' | 'back' | 'taken' | 'trip' | 'nullsec' | 'hiddenRoutes' | 'next';

/** <summary>The step of the Corporation intel licence at which each fact first shows.</summary> */
export const CORP_FACT_LEVEL: Record<CorpFactId, number> = {
  convoys: 1, isk: 1, home: 2, reach: 2, opens: 3, exit: 3, leave: 3, back: 3, taken: 3, trip: 3, nullsec: 3, hiddenRoutes: 4, next: 5,
};

/** <summary>A value the player reads as a range: the fewer steps held, the wider. Low and high are equal when it is exact.</summary> */
export interface CorpReading {
  low: number;
  high: number;
}

/** <summary>One trade route of a corporation as its page lists it.</summary> */
export interface CorpRouteRow {
  laneId: string;
  good: string;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  flowPerHour: number;
  iskPerHour: number;
  /** <summary>False when neither end is charted, so only a late step shows it.</summary> */
  seen: boolean;
}

/** <summary>A route the player runs on the same markets as the corporation.</summary> */
export interface CorpSharedRoute {
  routeId: string;
  good: string;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  yoursPerHour: number;
  theirsPerHour: number;
  theirsFullPerHour: number;
}

/** <summary>One line of the corporations table: the player's own corporation, one the player knows, or one still unidentified.</summary> */
export interface CorpRow {
  id: string;
  kind: 'own' | 'known' | 'unidentified';
  name: string;
  factionName: string;
  color: string;
  speciality: string | null;
  contact: number;
  /** <summary>Running routes that touch a charted system; all of them for the player.</summary> */
  routesSeen: number;
  /** <summary>The goods it was seen carrying that are worth most an hour, at most two; empty for the player.</summary> */
  goodsSeen: string[];
  convoys: CorpReading | null;
  isk: CorpReading | null;
  homeId: string | null;
  homeName: string | null;
}

/** <summary>One fact on a corporation's page: its reading, or the licence step it needs, next to the average of all corporations.</summary> */
export interface CorpFact {
  id: CorpFactId;
  reading: CorpReading | null;
  needsLevel: number;
  typical: number;
}

/** <summary>Everything the player can see about one corporation.</summary> */
export interface CorpPage {
  row: CorpRow;
  facts: CorpFact[];
  routes: CorpRouteRow[];
  shared: CorpSharedRoute[];
  /** <summary>Marks per hour over time, oldest first; empty below level I.</summary> */
  history: Array<{ at: number; isk: number }>;
  /** <summary>Change in marks per hour over the last day, as a share; null when unknown.</summary> */
  dayChange: number | null;
  /** <summary>The route it opens next, with when and the region it loads in, or null when hidden or none is due soon. One that touches charted space comes before one that does not.</summary> */
  next: { route: CorpRouteRow; atMs: number; region: string } | null;
}

/** <summary>The colour of independent traders, who fly for no faction.</summary> */
export const INDEPENDENT_COLOR = '#94a3b8';

const OWN_COLOR = '#22d3ee';
const SPREAD = [Infinity, 0.8, 0.6, 0.4, 0.15, 0];
const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
const NEXT_SLOTS = 2;
const NULLSEC_RISK = 0.05;

/** <summary>The colour a corporation is drawn in: its faction's, or grey for independents.</summary> */
export function npcCorpColor(state: GameState, corpId: string): string {
  const factionId = npcCorpById(state.galaxy.seed, corpId)?.factionId;
  return factionId ? FACTION_DEFINITIONS[factionId].color : INDEPENDENT_COLOR;
}

/** <summary>How many steps of the Corporation intel licence the player holds.</summary> */
export function corpIntelLevel(state: GameState): number {
  return licenceStep(state, 'corporation-intel');
}

function lean(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return (hash % 1000) / 1000;
}

/**
 * <summary>What the player reads for a value at a licence step. The true value always lies in the range, but not always in the middle of it.</summary>
 * <param name="key">Names the value, so its range stays put from one look to the next.</param>
 * <returns>The range, or null below the level that shows it.</returns>
 */
export function corpReading(value: number, level: number, needsLevel: number, key: string): CorpReading | null {
  if (level < needsLevel) return null;
  const spread = SPREAD[Math.min(SPREAD.length - 1, level)];
  const below = lean(key);
  return { low: value * Math.max(0, 1 - spread * below), high: value * (1 + spread * (1 - below)) };
}

function seenLanes(state: GameState): Map<string, NpcLane[]> {
  const seen = new Map<string, Map<string, NpcLane>>();
  for (const systemId of new Set([...Object.keys(state.galaxy.visitedSystems ?? {}), state.galaxy.currentSystemId])) {
    if (!isCharted(state.galaxy, systemId)) continue;
    for (const lane of npcLanesAt(state, systemId)) {
      if (npcLaneFlow(state, lane) < 0.5) continue;
      const lanes = seen.get(lane.corpId) ?? new Map<string, NpcLane>();
      lanes.set(lane.id, lane);
      seen.set(lane.corpId, lanes);
    }
  }
  return new Map([...seen].map(([corpId, lanes]) => [corpId, [...lanes.values()]]));
}

function ownRow(state: GameState): CorpRow {
  const systems = generateGalaxy(state.galaxy.seed);
  let isk = 0;
  let routes = 0;
  const fleets = new Set<string>();
  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    if (!route.enabled) continue;
    routes++;
    fleets.add(route.fleetId);
    isk += unitsPerHour(state, route) * (state.systems.market.prices[route.resourceId] ?? 0);
  }
  const homeId = state.systems.factions.homeStationSystemId ?? state.galaxy.currentSystemId;
  return {
    id: 'own',
    kind: 'own',
    name: state.corp.name,
    factionName: 'Your corporation',
    color: OWN_COLOR,
    speciality: null,
    contact: NPC_CONTACT_NEEDED,
    routesSeen: routes,
    goodsSeen: [],
    convoys: { low: fleets.size, high: fleets.size },
    isk: { low: isk, high: isk },
    homeId,
    homeName: systems.find(system => system.id === homeId)?.name ?? null,
  };
}

function unitsPerHour(state: GameState, route: NonNullable<GameState['systems']['fleet']['tradeRoutes']>[number]): number {
  const systems = generateGalaxy(state.galaxy.seed);
  const profile = travelProfile(state, route.fleetId);
  const path = cachedPath(state.galaxy.seed, systems, route.fromSystemId, route.toSystemId, profile.jumpRangeLY);
  if (!path) return 0;
  return (route.amountPerRun * 3600) / Math.max(1, 2 * estimatePathSeconds(state, path, profile.warpMultiplier, systems));
}

function goodsSeen(state: GameState, seen: readonly NpcLane[]): string[] {
  const worth = new Map<string, number>();
  for (const lane of seen) worth.set(lane.good, (worth.get(lane.good) ?? 0) + npcLaneFlow(state, lane) * (state.systems.market.prices[lane.good] ?? 0));
  return [...worth].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([good]) => RESOURCE_REGISTRY[good]?.name ?? good);
}

function rowFor(state: GameState, corp: NpcCorp, seen: readonly NpcLane[]): CorpRow {
  const known = npcCorpKnown(state, corp.id);
  const level = known ? corpIntelLevel(state) : 0;
  const ledger = level >= 1 ? npcCorpLedger(state, corp.id) : null;
  const home = level >= CORP_FACT_LEVEL.home ? getSystemById(state.galaxy.seed, corp.homeId) : null;
  return {
    id: corp.id,
    kind: known ? 'known' : 'unidentified',
    name: npcCorpLabel(state, corp.id),
    factionName: corp.factionId ? FACTION_DEFINITIONS[corp.factionId].name : 'Independent',
    color: npcCorpColor(state, corp.id),
    speciality: known ? NPC_SPECIALITY_LABEL[corp.speciality] : null,
    contact: npcCorpContact(state, corp.id),
    routesSeen: seen.length,
    goodsSeen: goodsSeen(state, seen),
    convoys: ledger && corpReading(ledger.convoys, level, CORP_FACT_LEVEL.convoys, `${corp.id}|convoys`),
    isk: ledger && corpReading(ledger.iskPerHour, level, CORP_FACT_LEVEL.isk, `${corp.id}|isk`),
    homeId: home?.id ?? null,
    homeName: home ? (isCharted(state.galaxy, home.id) ? home.name : home.regionName) : null,
  };
}

/** <summary>The corporations table: the player's own first, then identified corporations and unidentified ones whose routes the player can see, each by what is known of their trade.</summary> */
export function corpRows(state: GameState): CorpRow[] {
  const seen = seenLanes(state);
  const rows = npcCorps(state.galaxy.seed)
    .filter(corp => npcCorpKnown(state, corp.id) || seen.has(corp.id))
    .map(corp => rowFor(state, corp, seen.get(corp.id) ?? []));
  const size = (row: CorpRow) => (row.isk ? (row.isk.low + row.isk.high) / 2 : 0);
  return [
    ownRow(state),
    ...rows.filter(row => row.kind === 'known').sort((a, b) => size(b) - size(a) || b.routesSeen - a.routesSeen),
    ...rows.filter(row => row.kind === 'unidentified').sort((a, b) => b.contact - a.contact || b.routesSeen - a.routesSeen),
  ];
}

function routeRow(state: GameState, lane: NpcLane): CorpRouteRow {
  const flowPerHour = npcLaneFlow(state, lane);
  const name = (id: string) => chartedName(state.galaxy, getSystemById(state.galaxy.seed, id));
  return {
    laneId: lane.id,
    good: RESOURCE_REGISTRY[lane.good]?.name ?? lane.good,
    fromId: lane.fromId,
    toId: lane.toId,
    fromName: name(lane.fromId),
    toName: name(lane.toId),
    flowPerHour,
    iskPerHour: flowPerHour * (state.systems.market.prices[lane.good] ?? 0),
    seen: isCharted(state.galaxy, lane.fromId) || isCharted(state.galaxy, lane.toId),
  };
}

const FACT_VALUES: ReadonlyArray<[CorpFactId, (corp: NpcCorp) => number]> = [
  ['reach', corp => corp.reachLy],
  ['opens', corp => corp.minGap],
  ['exit', corp => corp.exitGap],
  ['leave', corp => corp.leaveHours],
  ['back', corp => corp.returnHours],
  ['taken', corp => corp.gapTaken],
  ['trip', corp => corp.tripTime],
  ['nullsec', corp => corp.caution * NULLSEC_RISK],
];

function sharedRoutes(state: GameState, corpId: string): CorpSharedRoute[] {
  return (state.systems.fleet.tradeRoutes ?? []).flatMap(route => {
    const lanes = new Map<string, NpcLane>();
    for (const systemId of [route.fromSystemId, route.toSystemId]) {
      for (const lane of npcLanesAt(state, systemId)) if (lane.corpId === corpId && routeMeetsLane(route, lane) && npcLaneFlow(state, lane, 1) >= 0.5) lanes.set(lane.id, lane);
    }
    if (lanes.size === 0) return [];
    const all = [...lanes.values()];
    const name = (id: string) => chartedName(state.galaxy, getSystemById(state.galaxy.seed, id));
    return [{
      routeId: route.id,
      good: RESOURCE_REGISTRY[route.resourceId]?.name ?? route.resourceId,
      fromId: route.fromSystemId,
      toId: route.toSystemId,
      fromName: name(route.fromSystemId),
      toName: name(route.toSystemId),
      yoursPerHour: route.enabled ? unitsPerHour(state, route) : 0,
      theirsPerHour: all.reduce((sum, lane) => sum + npcLaneFlow(state, lane), 0),
      theirsFullPerHour: all.reduce((sum, lane) => sum + npcLaneFlow(state, lane, 1), 0),
    }];
  });
}

function nextRoute(state: GameState, corpId: string): CorpPage['next'] {
  const nowMs = state.lastUpdatedAt;
  const due: NpcLane[] = [];
  for (let slot = 1; slot <= NEXT_SLOTS; slot++) {
    for (const lane of npcTradeLanes(state, nowMs + slot * NPC_LANE_SLOT_HOURS * HOUR_MS)) {
      if (lane.corpId === corpId && lane.startMs > nowMs && !lane.continues && npcLaneStaffed(state, lane) > 0 && npcLaneShare(state, lane) > 0) due.push(lane);
    }
  }
  const here = getSystemById(state.galaxy.seed, state.galaxy.currentSystemId);
  const away = (lane: NpcLane) => {
    const from = getSystemById(state.galaxy.seed, lane.fromId);
    return Math.hypot(from.x - here.x, from.y - here.y) * GALAXY_WIDTH_LY;
  };
  const hidden = (lane: NpcLane) => Number(!isCharted(state.galaxy, lane.fromId) && !isCharted(state.galaxy, lane.toId));
  const lane = due.sort((a, b) => hidden(a) - hidden(b) || a.startMs - b.startMs || away(a) - away(b))[0];
  if (!lane) return null;
  const iskPerHour = lane.fullFlow * (state.systems.market.prices[lane.good] ?? 0);
  return { route: { ...routeRow(state, lane), flowPerHour: lane.fullFlow, iskPerHour }, atMs: lane.startMs, region: getSystemById(state.galaxy.seed, lane.fromId).regionName };
}

/** <summary>A corporation's page, or null when the player has neither identified it nor seen its routes. Facts of steps not held come without a reading.</summary> */
export function corpPage(state: GameState, corpId: string): CorpPage | null {
  const corp = npcCorpById(state.galaxy.seed, corpId);
  if (!corp) return null;
  const known = npcCorpKnown(state, corpId);
  const seen = seenLanes(state).get(corpId) ?? [];
  if (!known && seen.length === 0) return null;
  const level = known ? corpIntelLevel(state) : 0;
  const cast = npcCorps(state.galaxy.seed);
  const lanes = level >= CORP_FACT_LEVEL.hiddenRoutes
    ? [...new Map([...seen, ...npcCorpLedger(state, corpId).lanes.filter(lane => npcLaneFlow(state, lane) >= 0.5)].map(lane => [lane.id, lane])).values()]
    : seen;
  const samples = level >= 1 ? state.galaxy.npcCorps?.[corpId]?.history ?? [] : [];
  const lastSample = samples[samples.length - 1];
  const dayAgo = lastSample && [...samples].reverse().find(([at]) => lastSample[0] - at >= DAY_HOURS * HOUR_MS);
  return {
    row: rowFor(state, corp, seen),
    facts: !known ? [] : FACT_VALUES.map(([id, read]) => ({
      id,
      reading: corpReading(read(corp), level, CORP_FACT_LEVEL[id], `${corpId}|${id}`),
      needsLevel: CORP_FACT_LEVEL[id],
      typical: cast.reduce((sum, other) => sum + read(other), 0) / cast.length,
    })),
    routes: lanes.map(lane => routeRow(state, lane)).sort((a, b) => Number(b.seen) - Number(a.seen) || b.iskPerHour - a.iskPerHour),
    shared: sharedRoutes(state, corpId),
    history: samples.map(([at, isk]) => ({ at, isk })),
    dayChange: lastSample && dayAgo && dayAgo[1] > 0 ? lastSample[1] / dayAgo[1] - 1 : null,
    next: level >= CORP_FACT_LEVEL.next ? nextRoute(state, corpId) : null,
  };
}
