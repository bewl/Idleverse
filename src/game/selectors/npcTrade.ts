import type { GameState, TradeRoute } from '@/types/game.types';
import { chartedName } from '@/game/galaxy/charted';
import { GALAXY_WIDTH_LY, getSystemById } from '@/game/galaxy/galaxy.gen';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { npcCorpKnown, npcCorpLabel } from '@/game/systems/corporations/npcCorps';
import { npcCorpColor } from '@/game/selectors/npcCorps';
import { getMarketProfile } from '@/game/systems/market/marketLean';
import {
  NPC_LANE_CLOSE_HOURS,
  NPC_LANE_GROW_HOURS,
  NPC_SHIFT_LIMIT,
  npcConvoyLoad,
  npcLaneFlow,
  npcLanePosts,
  npcLaneShare,
  npcLaneVisit,
  npcLanesAt,
  npcMarketShift,
  npcReturnAt,
  npcReturnHours,
  npcShareAgainst,
  routeMeetsLane,
  type NpcLane,
  type NpcLaneKind,
} from '@/game/systems/market/npcTrade';
import { settledPrices, type LaneMarket, type TradeOpportunity } from '@/game/selectors/trade';

/** <summary>What an NPC route is doing: growing, steady, winding down, held below full size by the player's trading, or pushed out by it.</summary> */
export type NpcTrend = 'growing' | 'steady' | 'closing' | 'held' | 'out';

/** <summary>One NPC route as a system's card lists it, seen from that system.</summary> */
export interface NpcTradeRow {
  laneId: string;
  kind: NpcLaneKind;
  /** <summary>Who flies it: the corporation, what the player may call it, its colour, and whether it is identified.</summary> */
  corp: { id: string; label: string; color: string; known: boolean };
  good: string;
  name: string;
  /** <summary>Whether the convoys take the good out of the system or bring it in.</summary> */
  direction: 'out' | 'in';
  otherId: string;
  otherName: string;
  /** <summary>How far the other end is, in light-years.</summary> */
  distanceLy: number;
  flowPerHour: number;
  /** <summary>The flow as a share of what the system makes of the good, or uses when it is brought in.</summary> */
  marketShare: number;
  iskPerHour: number;
  trend: NpcTrend;
  /** <summary>When the trend changes: fully grown, closed, or the traders' return. Null when nothing is due, Infinity when they will not return.</summary> */
  trendUntilMs: number | null;
  /** <summary>When the next convoy loads or unloads here, and how many units it moves; null when none is coming.</summary> */
  next: { atMs: number; units: number } | null;
}

/** <summary>What the NPC trade table is sorted by.</summary> */
export const NPC_TRADE_SORT_LABEL = 'Marks per hour';

const HOUR_MS = 3_600_000;
const PRESSED_RECENTLY_MS = 2 * 60_000;

function trendOf(state: GameState, lane: NpcLane): Pick<NpcTradeRow, 'trend' | 'trendUntilMs'> {
  const nowMs = state.lastUpdatedAt;
  const returnAt = npcReturnAt(state, lane);
  if (returnAt !== null) {
    const pressedAt = state.galaxy.npcLanes?.[lane.id]?.pressedAt ?? 0;
    const stillPressed = Number.isFinite(returnAt) && nowMs - pressedAt <= PRESSED_RECENTLY_MS;
    if (npcLaneShare(state, lane) <= 0) return { trend: 'out', trendUntilMs: stillPressed ? null : returnAt };
    if (nowMs < returnAt) return { trend: 'held', trendUntilMs: stillPressed ? null : returnAt };
    return { trend: 'growing', trendUntilMs: null };
  }
  const ramp = lane.kind === 'relief' ? (lane.endMs - lane.startMs) / 4 : null;
  const grownAt = lane.startMs + (ramp ?? NPC_LANE_GROW_HOURS * HOUR_MS);
  const closingAt = lane.endMs - (ramp ?? NPC_LANE_CLOSE_HOURS * HOUR_MS);
  if (!lane.continues && nowMs < grownAt) return { trend: 'growing', trendUntilMs: grownAt };
  if (!lane.runsOn && nowMs >= closingAt) return { trend: 'closing', trendUntilMs: lane.endMs };
  return { trend: 'steady', trendUntilMs: null };
}

/**
 * <summary>The NPC routes that load or unload in a system, for its card. Uncharted ends are not named.</summary>
 * <returns>Rows by marks per hour, routes the player pushed out last; empty for a system the corporation has not charted.</returns>
 */
export function systemNpcTrade(state: GameState, systemId: string): NpcTradeRow[] {
  if (systemId !== state.galaxy.currentSystemId && !state.galaxy.visitedSystems?.[systemId]) return [];
  const rows: NpcTradeRow[] = [];
  const here = getSystemById(state.galaxy.seed, systemId);
  for (const lane of npcLanesAt(state, systemId)) {
    const flowPerHour = npcLaneFlow(state, lane);
    const trend = trendOf(state, lane);
    if (flowPerHour < 0.5 && trend.trend !== 'out') continue;
    const out = lane.fromId === systemId;
    const otherId = out ? lane.toId : lane.fromId;
    const other = getSystemById(state.galaxy.seed, otherId);
    const profile = getMarketProfile(state, lane.good, systemId);
    rows.push({
      laneId: lane.id,
      kind: lane.kind,
      corp: { id: lane.corpId, label: npcCorpLabel(state, lane.corpId), color: npcCorpColor(state, lane.corpId), known: npcCorpKnown(state, lane.corpId) },
      good: lane.good,
      name: RESOURCE_REGISTRY[lane.good]?.name ?? lane.good,
      direction: out ? 'out' : 'in',
      otherId,
      otherName: chartedName(state.galaxy, other),
      distanceLy: Math.hypot(other.x - here.x, other.y - here.y) * GALAXY_WIDTH_LY,
      flowPerHour,
      marketShare: flowPerHour / Math.max(1e-9, out ? profile.producesPerHour : profile.usesPerHour),
      iskPerHour: flowPerHour * (state.systems.market.prices[lane.good] ?? 0),
      ...trend,
      next: flowPerHour > 0
        ? { atMs: state.lastUpdatedAt + npcLaneVisit(lane, out ? 'from' : 'to', state.lastUpdatedAt).untilMs, units: npcConvoyLoad(lane, flowPerHour) }
        : null,
    });
  }
  return rows.sort((a, b) => b.iskPerHour - a.iskPerHour);
}

/** <summary>What NPC convoys move through a system each hour, in marks at base prices: all goods, or only the one given.</summary> */
export function npcTrafficIsk(state: GameState, systemId: string, good = ''): number {
  let total = 0;
  for (const lane of npcLanesAt(state, systemId)) {
    if (!good || lane.good === good) total += npcLaneFlow(state, lane) * (state.systems.market.prices[lane.good] ?? 0);
  }
  return total;
}

/** <summary>How long after a convoy loads or unloads its change in stock is pointed out.</summary> */
export const NPC_MOVE_SHOWN_MS = 10_000;

/** <summary>Units NPC convoys moved in a system's market for a good in the last few seconds: above 0 when unloaded there, below 0 when loaded, 0 when none called.</summary> */
export function npcMoveNow(state: GameState, systemId: string, resourceId: string): number {
  let units = 0;
  for (const lane of npcLanesAt(state, systemId)) {
    if (lane.good !== resourceId) continue;
    const loads = lane.fromId === systemId;
    if (npcLaneVisit(lane, loads ? 'from' : 'to', state.lastUpdatedAt).sinceMs > NPC_MOVE_SHOWN_MS) continue;
    units += npcConvoyLoad(lane, npcLaneFlow(state, lane)) * (loads ? -1 : 1);
  }
  return units;
}

/** <summary>What a player's route would face in one case: the price gap it trades on, what it earns, and what NPC traders carry on the same markets.</summary> */
export interface NpcCase {
  gap: number;
  iskPerHour: number;
  npcPerHour: number;
}

/** <summary>A route measured three ways, each with the player flying it: with no NPC traders, with the ones there now, and once they have cut back in answer.</summary> */
export interface NpcComparison {
  playerPerHour: number;
  without: NpcCase;
  now: NpcCase;
  after: NpcCase;
  /** <summary>Units per hour the player must carry for the last NPC trader to leave; null when no amount the markets can take does it.</summary> */
  leavePerHour: number | null;
  /** <summary>Hours the biggest of them stays away once the player stops trading; Infinity while posts at both ends keep them out.</summary> */
  returnHours: number;
  /** <summary>How many ends of the biggest NPC route on these markets have a working post.</summary> */
  postEnds: number;
}

function meetingLanes(state: GameState, run: Pick<TradeOpportunity, 'resourceId' | 'fromSystemId' | 'toSystemId'>, buys: boolean, sells: boolean): NpcLane[] {
  const lanes = new Map<string, NpcLane>();
  if (buys) for (const lane of npcLanesAt(state, run.fromSystemId)) if (lane.good === run.resourceId && lane.fromId === run.fromSystemId) lanes.set(lane.id, lane);
  if (sells) for (const lane of npcLanesAt(state, run.toSystemId)) if (lane.good === run.resourceId && lane.toId === run.toSystemId) lanes.set(lane.id, lane);
  return [...lanes.values()];
}

/** <summary>Units per hour NPC traders carry now on the markets a run uses, in the same direction.</summary> */
export function npcFlowOnRun(state: GameState, run: Pick<TradeOpportunity, 'resourceId' | 'fromSystemId' | 'toSystemId' | 'mode'>): number {
  return meetingLanes(state, run, run.mode !== 'export', true).reduce((sum, lane) => sum + npcLaneFlow(state, lane), 0);
}

/**
 * <summary>Measures a run the player is setting up against the NPC traders on the same markets.</summary>
 * <param name="market">The markets the run joins, with NPC trade as it is now counted in.</param>
 * <param name="amount">Units per run.</param>
 * <returns>The comparison, or null when no NPC trader works these markets.</returns>
 */
export function compareWithNpcs(state: GameState, run: Pick<TradeOpportunity, 'resourceId' | 'fromSystemId' | 'toSystemId' | 'roundTripSeconds'>, market: LaneMarket, amount: number): NpcComparison | null {
  const buys = market.fixedBuyPrice === undefined;
  const sells = market.fixedSellPrice === undefined;
  const good = run.resourceId;
  const lanes = meetingLanes(state, run, buys, sells).filter(lane => npcLaneFlow(state, lane, 1) >= 0.5);
  if (lanes.length === 0) return null;
  const playerPerHour = (amount * 3600) / Math.max(1, run.roundTripSeconds);
  const biggest = lanes.filter(lane => lane.kind === 'trade').sort((a, b) => b.fullFlow - a.fullFlow)[0];
  const postEnds = npcLanePosts(state, biggest ?? { fromId: run.fromSystemId, toId: run.toSystemId });
  const met = new Set(lanes.map(lane => lane.id));
  const fromProfile = getMarketProfile(state, good, run.fromSystemId);
  const toProfile = getMarketProfile(state, good, run.toSystemId);

  const shareUnder = (lane: NpcLane, flow: number) => npcShareAgainst(
    state,
    lane,
    buys && lane.fromId === run.fromSystemId ? -(flow + market.takenPerHour) / Math.max(1e-9, fromProfile.producesPerHour) : 0,
    sells && lane.toId === run.toSystemId ? (flow + market.addedPerHour) / Math.max(1e-9, toProfile.usesPerHour) : 0,
  );
  const measure = (shareOf: (lane: NpcLane) => number): NpcCase => {
    const only = (lane: NpcLane) => (met.has(lane.id) ? shareOf(lane) : npcLaneShare(state, lane));
    const shift = (systemId: string, profile: typeof fromProfile) =>
      npcMarketShift(state, profile, systemId, good, only).share - npcMarketShift(state, profile, systemId, good).share;
    const lane = {
      ...market,
      buyTargetShare: Math.max(0.1, market.buyTargetShare + shift(run.fromSystemId, fromProfile)),
      sellTargetShare: Math.max(0.1, market.sellTargetShare + shift(run.toSystemId, toProfile)),
    };
    const settled = settledPrices(lane, playerPerHour);
    const priced = market.gain ? settledPrices({ ...lane, gain: 0 }, playerPerHour) : settled;
    return {
      gap: priced.sell / priced.buy - 1,
      iskPerHour: (settled.sell - settled.buy) * playerPerHour,
      npcPerHour: lanes.reduce((sum, lane) => sum + npcLaneFlow(state, lane, shareOf(lane)), 0),
    };
  };

  const pushable = lanes.filter(lane => lane.kind === 'trade');
  const allGone = (flow: number) => pushable.every(lane => npcLaneShare(state, lane) <= 0 || shareUnder(lane, flow) <= 0);
  let leavePerHour: number | null = null;
  let high = (1 - NPC_SHIFT_LIMIT) * Math.min(buys ? fromProfile.producesPerHour : Infinity, sells ? toProfile.usesPerHour : Infinity);
  if (pushable.length > 0 && allGone(high)) {
    let low = 0;
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2;
      if (allGone(middle)) high = middle;
      else low = middle;
    }
    leavePerHour = high;
  }

  return {
    playerPerHour,
    without: measure(() => 0),
    now: measure(lane => npcLaneShare(state, lane)),
    after: measure(lane => Math.min(npcLaneShare(state, lane), shareUnder(lane, playerPerHour))),
    leavePerHour,
    returnHours: biggest ? npcReturnHours(state, biggest) : 0,
    postEnds,
  };
}

/** <summary>The NPC traders on a player's running route: what they carry now, their full size, and what the biggest of them is doing. Null when there are none.</summary> */
export function npcOnRoute(state: GameState, route: TradeRoute): { flowPerHour: number; fullPerHour: number; trend: NpcTrend; trendUntilMs: number | null } | null {
  const lanes = new Map<string, NpcLane>();
  for (const systemId of [route.fromSystemId, route.toSystemId]) {
    for (const lane of npcLanesAt(state, systemId)) if (routeMeetsLane(route, lane) && npcLaneFlow(state, lane, 1) >= 0.5) lanes.set(lane.id, lane);
  }
  if (lanes.size === 0) return null;
  const all = [...lanes.values()].sort((a, b) => npcLaneFlow(state, b, 1) - npcLaneFlow(state, a, 1));
  return {
    flowPerHour: all.reduce((sum, lane) => sum + npcLaneFlow(state, lane), 0),
    fullPerHour: all.reduce((sum, lane) => sum + npcLaneFlow(state, lane, 1), 0),
    ...trendOf(state, all[0]),
  };
}
