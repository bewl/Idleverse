import type { GameState } from '@/types/game.types';
import type { NpcCorpRecord } from '@/types/galaxy.types';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { treeValue } from '@/game/tree/effects';
import { workingPostAt } from '@/game/systems/factions/posts';
import {
  npcLaneFlow,
  npcLaneLevel,
  npcLaneShare,
  npcLaneStaffed,
  npcLanesAt,
  npcTradeLanes,
  routeMeetsLane,
  type NpcLane,
} from '@/game/systems/market/npcTrade';
import {
  NPC_CONTACT_NEEDED,
  NPC_CORP_CORE_LEVEL,
  NPC_CORP_TOP_LEVEL,
  npcCorpById,
  npcCorpKnown,
  npcCorpPresence,
  npcCorps,
  type NpcCorp,
} from '@/game/systems/corporations/npcCorps';

/** <summary>Contact from one trade run on a market the corporation uses for the same good.</summary> */
export const NPC_CONTACT_PER_RUN = 1;

/** <summary>Contact from buying or selling by hand on such a market, counted at most once every NPC_CONTACT_TRADE_WAIT_MS.</summary> */
export const NPC_CONTACT_PER_TRADE = 1;

/** <summary>How long after a purchase or sale by hand the next one can count as contact, in ms.</summary> */
export const NPC_CONTACT_TRADE_WAIT_MS = 10 * 60_000;

/** <summary>Contact per hour from a fleet parked in a system where the corporation loads or unloads.</summary> */
export const NPC_CONTACT_PER_FLEET_HOUR = 0.25;

/** <summary>Contact per hour from a working post in such a system.</summary> */
export const NPC_CONTACT_PER_POST_HOUR = 0.5;

/** <summary>Contact from looting an archive in space where the corporation works.</summary> */
export const NPC_CONTACT_PER_DATA_SITE = 3;

/** <summary>How many hours apart entries in a corporation's history are.</summary> */
export const NPC_HISTORY_HOURS = 6;

/** <summary>The most entries kept in a corporation's history.</summary> */
export const NPC_HISTORY_MAX = 56;

/** <summary>How far a corporation's routes must have grown or shrunk before Activity tells of it, as a share.</summary> */
export const NPC_NEWS_CHANGE = 0.2;

const HOUR_MS = 3_600_000;
const SIZE_HOURS = 72;
const USUAL_HOURS = 240;
const PLAYER_LOSS_WEIGHT = 4;
const LONGEST_HOURLY = 30;
const RUNNING_FLOW = 0.5;
const PRESENT = 0.05;

/** <summary>What a corporation's routes add up to at a moment.</summary> */
export interface NpcCorpLedger {
  lanes: readonly NpcLane[];
  /** <summary>Routes carrying goods now.</summary> */
  routes: number;
  /** <summary>Convoys flying those routes.</summary> */
  convoys: number;
  /** <summary>Goods carried, in marks an hour at base prices.</summary> */
  iskPerHour: number;
}

/** <summary>Something worth telling about an NPC corporation.</summary> */
export interface NpcCorpNews {
  kind: 'identified' | 'grew' | 'shrank';
  corpId: string;
  at: number;
  /** <summary>Routes it runs now.</summary> */
  routes: number;
  /** <summary>Routes it ran when last told of.</summary> */
  was: number;
}

const grouped = new WeakMap<readonly NpcLane[], ReadonlyMap<string, readonly NpcLane[]>>();

function lanesByCorp(all: readonly NpcLane[]): ReadonlyMap<string, readonly NpcLane[]> {
  let groups = grouped.get(all);
  if (!groups) {
    const map = new Map<string, NpcLane[]>();
    for (const lane of all) {
      const list = map.get(lane.corpId);
      if (list) list.push(lane);
      else map.set(lane.corpId, [lane]);
    }
    grouped.set(all, map);
    groups = map;
  }
  return groups;
}

/** <summary>A corporation's routes across the whole galaxy at the state's game time, added up.</summary> */
export function npcCorpLedger(state: GameState, corpId: string): NpcCorpLedger {
  const lanes = lanesByCorp(npcTradeLanes(state)).get(corpId) ?? [];
  let routes = 0;
  let convoys = 0;
  let iskPerHour = 0;
  for (const lane of lanes) {
    const flow = npcLaneFlow(state, lane);
    if (flow < RUNNING_FLOW) continue;
    routes++;
    convoys += lane.convoys;
    iskPerHour += flow * (state.systems.market.prices[lane.good] ?? 0);
  }
  return { lanes, routes, convoys, iskPerHour };
}

function businessOf(state: GameState, lanes: readonly NpcLane[]): number {
  let earned = 0;
  for (const lane of lanes) {
    const worth = lane.fullFlow * lane.gap * (state.systems.market.prices[lane.good] ?? 0);
    const share = npcLaneShare(state, lane);
    const staffed = npcLaneStaffed(state, lane);
    const open = staffed > 0 ? npcLaneLevel(state, lane) / staffed : 1;
    earned += worth * open * share - worth * (1 - share) * (PLAYER_LOSS_WEIGHT - 1);
  }
  return Math.max(0, earned);
}

function freshRecord(corp: NpcCorp): NpcCorpRecord {
  return { level: corp.startLevel, usual: 0, contact: 0, history: [] };
}

function withContact(state: GameState, amounts: ReadonlyMap<string, number>, nowMs: number, byHand = false): { state: GameState; news: NpcCorpNews[] } {
  const news: NpcCorpNews[] = [];
  let records = state.galaxy.npcCorps ?? {};
  let changed = false;
  for (const [corpId, amount] of amounts) {
    const corp = npcCorpById(state.galaxy.seed, corpId);
    if (!corp || amount <= 0) continue;
    const record = records[corpId] ?? freshRecord(corp);
    if (record.contact >= NPC_CONTACT_NEEDED) continue;
    if (byHand && record.tradedAt !== undefined && nowMs - record.tradedAt < NPC_CONTACT_TRADE_WAIT_MS) continue;
    const contact = Math.min(NPC_CONTACT_NEEDED, record.contact + amount * Math.max(0, 1 + treeValue(state, 'contact')));
    const next: NpcCorpRecord = { ...record, contact, ...(byHand ? { tradedAt: nowMs } : {}) };
    if (contact >= NPC_CONTACT_NEEDED) {
      const { routes } = npcCorpLedger(state, corpId);
      next.knownSince = nowMs;
      next.toldRoutes = routes;
      news.push({ kind: 'identified', corpId, at: nowMs, routes, was: routes });
    }
    records = { ...records, [corpId]: next };
    changed = true;
  }
  return !changed ? { state, news } : { state: { ...state, galaxy: { ...state.galaxy, npcCorps: records } }, news };
}

/** <summary>Counts a purchase or sale by hand as contact with the corporations that load or unload the same good in that system.</summary>
 * <returns>The state, and news when it identified one.</returns>
 */
export function contactFromTrade(state: GameState, systemId: string, good: string, nowMs: number): { state: GameState; news: NpcCorpNews[] } {
  const met = npcLanesAt(state, systemId).filter(lane => lane.good === good && npcLaneFlow(state, lane) > 0);
  return withContact(state, new Map(met.map(lane => [lane.corpId, NPC_CONTACT_PER_TRADE])), nowMs, true);
}

/** <summary>The corporation an archive in a system would tell the player about: the one with the most presence there that is still unidentified, or null when none works there.</summary> */
export function dataSiteCorp(state: GameState, systemId: string): NpcCorp | null {
  const system = getSystemById(state.galaxy.seed, systemId);
  return npcCorps(state.galaxy.seed)
    .filter(corp => !npcCorpKnown(state, corp.id))
    .map(corp => ({ corp, presence: npcCorpPresence(state.galaxy.seed, corp, system) }))
    .filter(entry => entry.presence >= PRESENT)
    .sort((a, b) => b.presence - a.presence)[0]?.corp ?? null;
}

/** <summary>Counts an archive the player just looted in a system as contact with the corporation dataSiteCorp names.</summary>
 * <returns>The state, and news when it identified one.</returns>
 */
export function contactFromDataSite(state: GameState, systemId: string, nowMs: number): { state: GameState; news: NpcCorpNews[] } {
  const corp = dataSiteCorp(state, systemId);
  return corp ? withContact(state, new Map([[corp.id, NPC_CONTACT_PER_DATA_SITE]]), nowMs) : { state, news: [] };
}

/** <summary>Identifies the corporation behind a contract once it is filled.</summary> */
export function contactFromContract(state: GameState, corpId: string, nowMs: number): GameState {
  return withContact(state, new Map([[corpId, NPC_CONTACT_NEEDED]]), nowMs).state;
}

function contactDuring(before: GameState, after: GameState): Map<string, number> {
  const amounts = new Map<string, number>();
  const add = (corpId: string, amount: number) => amounts.set(corpId, (amounts.get(corpId) ?? 0) + amount);

  const runsBefore = new Map((before.systems.fleet.tradeRoutes ?? []).map(route => [route.id, route.totalRunsCompleted]));
  for (const route of after.systems.fleet.tradeRoutes ?? []) {
    const runs = route.totalRunsCompleted - (runsBefore.get(route.id) ?? route.totalRunsCompleted);
    if (runs <= 0) continue;
    const met = new Set<string>();
    for (const systemId of [route.fromSystemId, route.toSystemId]) {
      for (const lane of npcLanesAt(after, systemId)) if (routeMeetsLane(route, lane) && npcLaneFlow(after, lane) > 0) met.add(lane.corpId);
    }
    for (const corpId of met) add(corpId, runs * NPC_CONTACT_PER_RUN);
  }

  const lootedBefore = before.systems.fleet.discoveries ?? [];
  const looted = after.systems.fleet.discoveries ?? [];
  if (looted !== lootedBefore) {
    const old = new Set(lootedBefore.map(entry => entry.id));
    for (const entry of looted) {
      if (old.has(entry.id) || entry.anomalyType !== 'data-site' || !entry.id.startsWith('work-')) continue;
      const corp = dataSiteCorp(after, entry.systemId);
      if (corp) add(corp.id, NPC_CONTACT_PER_DATA_SITE);
    }
  }

  const lanesBefore = before.galaxy.npcLanes ?? {};
  for (const [id, record] of Object.entries(after.galaxy.npcLanes ?? {})) {
    if (record.share <= 0 && (lanesBefore[id]?.share ?? 1) > 0) add(id.split('|')[3] ?? '', NPC_CONTACT_NEEDED);
  }
  return amounts;
}

function contactFromPresence(state: GameState, hours: number): Map<string, number> {
  const rates = new Map<string, number>();
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    if (!fleet.fleetOrder && fleet.shipIds.length > 0) rates.set(fleet.currentSystemId, NPC_CONTACT_PER_FLEET_HOUR);
  }
  for (const post of Object.values(state.systems.factions?.outposts ?? {})) {
    if (workingPostAt(state, post.systemId)) rates.set(post.systemId, (rates.get(post.systemId) ?? 0) + NPC_CONTACT_PER_POST_HOUR);
  }
  const amounts = new Map<string, number>();
  for (const [systemId, rate] of rates) {
    for (const lane of npcLanesAt(state, systemId)) {
      if (npcLaneFlow(state, lane) > 0) amounts.set(lane.corpId, Math.max(amounts.get(lane.corpId) ?? 0, rate * hours));
    }
  }
  return amounts;
}

function grow(state: GameState, hours: number): { state: GameState; news: NpcCorpNews[] } {
  const nowMs = state.lastUpdatedAt;
  const news: NpcCorpNews[] = [];
  const before = state.galaxy.npcCorps ?? {};
  const records: Record<string, NpcCorpRecord> = {};
  for (const corp of npcCorps(state.galaxy.seed)) {
    const record = before[corp.id] ?? freshRecord(corp);
    const lanes = lanesByCorp(npcTradeLanes(state)).get(corp.id) ?? [];
    const business = businessOf(state, lanes);
    const usual = record.usual > 0 ? record.usual : business;
    const wanted = Math.max(NPC_CORP_CORE_LEVEL, Math.min(NPC_CORP_TOP_LEVEL, corp.startLevel + corp.ambition * (usual > 0 ? business / usual - 1 : 0)));
    const next: NpcCorpRecord = {
      ...record,
      level: record.level + (wanted - record.level) * (1 - Math.exp(-hours / SIZE_HOURS)),
      usual: usual + (business - usual) * (1 - Math.exp(-hours / USUAL_HOURS)),
    };
    const sampledAt = record.history[record.history.length - 1]?.[0] ?? -Infinity;
    const known = record.contact >= NPC_CONTACT_NEEDED;
    if (known || nowMs - sampledAt >= NPC_HISTORY_HOURS * HOUR_MS) {
      const ledger = npcCorpLedger(state, corp.id);
      if (nowMs - sampledAt >= NPC_HISTORY_HOURS * HOUR_MS) {
        next.history = [...record.history, [nowMs, Math.round(ledger.iskPerHour), ledger.routes] as [number, number, number]].slice(-NPC_HISTORY_MAX);
      }
      const was = record.toldRoutes ?? ledger.routes;
      if (known && Math.abs(ledger.routes - was) >= Math.max(1, was * NPC_NEWS_CHANGE)) {
        news.push({ kind: ledger.routes > was ? 'grew' : 'shrank', corpId: corp.id, at: nowMs, routes: ledger.routes, was });
        next.toldRoutes = ledger.routes;
      }
    }
    records[corp.id] = next;
  }
  return { state: { ...state, galaxy: { ...state.galaxy, npcCorps: records } }, news };
}

/**
 * <summary>Moves NPC corporations on. Contact comes from what the player did since the earlier state; every full hour each corporation's size drifts towards what its business supports, over days, and never below its core or above its top size.</summary>
 * <param name="before">The state the player's runs, looted sites and pushed-out routes are measured from.</param>
 * <param name="state">The state now, still carrying the time the tick began.</param>
 * <param name="nowMs">The end of the tick.</param>
 * <returns>The state and news about corporations the player has identified.</returns>
 */
export function tickNpcCorps(before: GameState, state: GameState, nowMs: number): { state: GameState; news: NpcCorpNews[] } {
  const met = withContact(state, contactDuring(before, state), nowMs);
  let current = met.state;
  const news = met.news;
  const firstHour = Math.floor(state.lastUpdatedAt / HOUR_MS);
  const lastHour = Math.floor(nowMs / HOUR_MS);
  const step = Math.max(1, Math.ceil((lastHour - firstHour) / LONGEST_HOURLY));
  for (let hour = firstHour; hour < lastHour;) {
    const next = Math.min(lastHour, hour + step);
    const at: GameState = { ...current, lastUpdatedAt: next * HOUR_MS };
    const present = withContact(at, contactFromPresence(at, next - hour), next * HOUR_MS);
    const grown = grow(present.state, next - hour);
    news.push(...present.news, ...grown.news);
    current = grown.state;
    hour = next;
  }
  return { state: current === state ? state : { ...current, lastUpdatedAt: state.lastUpdatedAt }, news };
}
