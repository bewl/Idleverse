import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { availableStock, getLocalPrice, getMarketProfile, recordMarketTrade } from '@/game/systems/market/market.logic';
import {
  NPC_LANE_GROW_HOURS,
  NPC_LANE_MIN_GAP,
  NPC_SHIFT_LIMIT,
  npcConvoyLoad,
  npcLaneFlow,
  npcLaneGap,
  npcLaneSchedule,
  npcLaneStaffed,
  npcLaneVisit,
  npcLanesAt,
  npcMarketShift,
  npcReturnAt,
  npcReturnHours,
  npcShareAgainst,
  routeMeetsLane,
  tickNpcTrade,
  type NpcLane,
} from '@/game/systems/market/npcTrade';
import { compareWithNpcs, npcFlowOnRun, npcMoveNow, systemNpcTrade } from '@/game/selectors/npcTrade';
import { npcCorpById } from '@/game/systems/corporations/npcCorps';
import { processOfflineProgress } from '@/game/offline/offlineCalc';
import { runTick } from '@/game/core/tickRunner';
import { npcNewsEntries } from '@/game/notifications/notification.logic';
import type { GameState, TradeRoute } from '@/types/game.types';

const HOUR = 3_600_000;
const NOW = Date.UTC(2027, 0, 1);

function stateAt(ms: number): GameState {
  const state = structuredClone(createInitialState());
  state.lastUpdatedAt = ms;
  state.corp.foundedAt = ms;
  return state;
}

const base = stateAt(NOW);
const systems = generateGalaxy(base.galaxy.seed);
const lanes = systems.slice(0, 160).flatMap(system => npcLanesAt(base, system.id).filter(lane => lane.fromId === system.id));
const steady = lanes.find(lane => npcLaneSchedule(lane, NOW) === 1 && lane.endMs - NOW > 24 * HOUR && lane.fullFlow > 1 && npcLaneStaffed(base, lane) === 1 && lane.gap > 0.08)!;
const owner = npcCorpById(base.galaxy.seed, steady.corpId)!;
const away = npcReturnHours(base, steady);

function press(state: GameState, lane: NpcLane, units: number): GameState {
  const bought: GameState = { ...state, galaxy: recordMarketTrade(state, lane.good, lane.fromId, -units) };
  return { ...bought, galaxy: recordMarketTrade(bought, lane.good, lane.toId, units) };
}

function run(state: GameState, hours: number, each?: (state: GameState) => GameState): GameState {
  let current = state;
  const steps = Math.round(hours * 6);
  for (let i = 0; i < steps; i++) {
    if (each) current = each(current);
    const nowMs = current.lastUpdatedAt + HOUR / 6;
    current = { ...tickNpcTrade(current, nowMs).state, lastUpdatedAt: nowMs };
  }
  return current;
}

function withPosts(state: GameState, ids: string[]): GameState {
  const outposts = Object.fromEntries(ids.map(id => [id, { id: `post-${id}`, name: id, systemId: id, level: 1 } as never]));
  return { ...state, systems: { ...state.systems, factions: { ...state.systems.factions, outposts } } };
}

const keepPressing = (lane: NpcLane) => (state: GameState) => {
  const profile = getMarketProfile(state, lane.good, lane.fromId);
  return press({ ...state, galaxy: { ...state.galaxy, marketStock: {} } }, lane, profile.normalStock * 0.5);
};

describe('NPC routes', () => {
  it('follow real price gaps between towns and hubs', () => {
    expect(lanes.length).toBeGreaterThan(20);
    for (const lane of lanes.filter(candidate => candidate.kind === 'trade')) {
      expect(lane.gap).toBeGreaterThanOrEqual(NPC_LANE_MIN_GAP);
      expect(lane.sellLean).toBeGreaterThan(lane.buyLean);
      expect(lane.fromId).not.toBe(lane.toId);
    }
  });

  it('are listed the same way from both ends', () => {
    for (const lane of lanes.slice(0, 20)) {
      expect(npcLanesAt(base, lane.toId).map(other => other.id)).toContain(lane.id);
    }
  });

  it('leave most of the gap open at full size', () => {
    const from = getMarketProfile(base, steady.good, steady.fromId);
    const to = getMarketProfile(base, steady.good, steady.toId);
    const left = npcLaneGap(steady, 1 - steady.fullFlow / from.producesPerHour, 1 + steady.fullFlow / to.usesPerHour);
    expect(left).toBeGreaterThanOrEqual(steady.gap * (1 - owner.gapTaken) - 1e-6);
  });

  it('start from nothing, grow over hours, and wind down before they close', () => {
    const fresh = { ...steady, startMs: NOW, endMs: NOW + 48 * HOUR, continues: false, runsOn: false };
    expect(npcLaneSchedule(fresh, NOW)).toBe(0);
    expect(npcLaneSchedule(fresh, NOW + (NPC_LANE_GROW_HOURS / 2) * HOUR)).toBeCloseTo(0.5);
    expect(npcLaneSchedule(fresh, NOW + 20 * HOUR)).toBe(1);
    expect(npcLaneSchedule(fresh, NOW + 46 * HOUR)).toBeCloseTo(0.5);
    expect(npcLaneSchedule({ ...fresh, continues: true, runsOn: true }, NOW)).toBe(1);
  });

  it('raise prices where they buy and lower them where they sell', () => {
    const none = { ...base, galaxy: { ...base.galaxy, npcLanes: Object.fromEntries([...npcLanesAt(base, steady.fromId), ...npcLanesAt(base, steady.toId)].map(lane => [lane.id, { share: 0, pressedAt: NOW }])) } };
    const shift = (id: string) => npcMarketShift(base, getMarketProfile(base, steady.good, id), id, steady.good);
    if (shift(steady.fromId).addedPerHour === 0) expect(shift(steady.fromId).share).toBeLessThan(0);
    if (shift(steady.toId).takenPerHour === 0) expect(shift(steady.toId).share).toBeGreaterThan(0);
    expect(Math.abs(shift(steady.fromId).share)).toBeLessThanOrEqual(NPC_SHIFT_LIMIT);
    expect(getLocalPrice(none, steady.good, steady.fromId)).toBeGreaterThan(0);
  });

  it('move stock in one step when a convoy loads or unloads', () => {
    for (const [id, end] of [[steady.fromId, 'from'], [steady.toId, 'to']] as const) {
      const others = npcLanesAt(base, id).filter(lane => lane.good === steady.good && lane.id !== steady.id);
      const alone = { ...base, galaxy: { ...base.galaxy, npcLanes: Object.fromEntries(others.map(lane => [lane.id, { share: 0, pressedAt: NOW }])) } };
      const visit = npcLaneVisit(steady, end, NOW).untilMs;
      const before = { ...alone, lastUpdatedAt: NOW + visit - 50 };
      const after = { ...alone, lastUpdatedAt: NOW + visit + 50 };
      const load = npcConvoyLoad(steady, npcLaneFlow(after, steady));
      const change = availableStock(after, steady.good, id) - availableStock(before, steady.good, id);
      expect(Math.sign(change)).toBe(end === 'from' ? -1 : 1);
      expect(Math.abs(change) / load).toBeCloseTo(1, 1);
      expect(Math.sign(npcMoveNow(after, id, steady.good))).toBe(end === 'from' ? -1 : 1);
    }
  });

  it('carry small loads next to a normal stock', () => {
    const shares = lanes.map(lane => npcConvoyLoad(lane, lane.fullFlow) / Math.max(1e-9, getMarketProfile(base, lane.good, lane.fromId).normalStock));
    expect(Math.max(...shares)).toBeLessThan(0.05);
  });
});

describe('NPC traders and the player', () => {
  it('shrink as the player closes the gap and leave once it no longer pays', () => {
    const light = npcShareAgainst(base, steady, 0, 0);
    const some = npcShareAgainst(base, steady, -0.05, 0.05);
    const heavy = npcShareAgainst(base, steady, -0.5, 0.5);
    expect(light).toBe(1);
    expect(some).toBeLessThanOrEqual(light);
    expect(heavy).toBe(0);
  });

  it('take hours to leave, stay away, then grow back', () => {
    const early = run(base, owner.leaveHours / 4, keepPressing(steady));
    expect(early.galaxy.npcLanes?.[steady.id]?.share).toBeGreaterThan(0.5);
    const gone = run(early, owner.leaveHours, keepPressing(steady));
    expect(gone.galaxy.npcLanes?.[steady.id]?.share).toBe(0);
    const stopped = { ...gone, galaxy: { ...gone.galaxy, marketStock: {} } };
    expect(npcReturnAt(stopped, steady)! - stopped.lastUpdatedAt).toBeCloseTo(away * HOUR, -6);
    expect(run(stopped, away - 1).galaxy.npcLanes?.[steady.id]?.share).toBe(0);
    const back = run(stopped, away + 4).galaxy.npcLanes?.[steady.id]?.share ?? 1;
    expect(back).toBeGreaterThan(0.3);
    expect(back).toBeLessThan(0.7);
    expect(run(stopped, away + 9).galaxy.npcLanes?.[steady.id]).toBeUndefined();
  });

  it('stay away longer with a post at one end and for good with both', () => {
    const gone: GameState = { ...base, galaxy: { ...base.galaxy, npcLanes: { [steady.id]: { share: 0, pressedAt: NOW } } } };
    const one = withPosts(gone, [steady.fromId]);
    expect(run(one, away * 3 - 1).galaxy.npcLanes?.[steady.id]?.share).toBe(0);
    expect(run(one, away * 3 + 12).galaxy.npcLanes?.[steady.id]?.share).toBeCloseTo(0.5, 1);
    const both = withPosts(gone, [steady.fromId, steady.toId]);
    expect(npcReturnAt(both, steady)).toBe(Infinity);
    expect(run(both, 72).galaxy.npcLanes?.[steady.id]?.share).toBe(0);
  });

  it('reach the same place in one long step as in many short ones', () => {
    const gone: GameState = { ...base, galaxy: { ...base.galaxy, npcLanes: { [steady.id]: { share: 0, pressedAt: NOW } } } };
    const until = Math.round(away) + 4;
    const short = run(gone, until).galaxy.npcLanes?.[steady.id]?.share ?? 1;
    const long = tickNpcTrade(gone, NOW + until * HOUR).state.galaxy.npcLanes?.[steady.id]?.share ?? 1;
    expect(long).toBeCloseTo(short, 5);
  });

  it('report to a player whose route shares the market, and to nobody else', () => {
    const route = { id: 'r', name: 'r', fleetId: 'f', fromSystemId: steady.fromId, toSystemId: steady.toId, resourceId: steady.good, amountPerRun: 1, enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0 } as TradeRoute;
    expect(routeMeetsLane(route, steady)).toBe(true);
    expect(routeMeetsLane({ ...route, resourceId: 'other' }, steady)).toBe(false);
    const nearly: GameState = keepPressing(steady)(base);
    nearly.galaxy = { ...nearly.galaxy, npcLanes: { [steady.id]: { share: 0.001, pressedAt: NOW } } };
    const withRoute = { ...nearly, systems: { ...nearly.systems, fleet: { ...nearly.systems.fleet, tradeRoutes: [route] } } };
    const { news } = tickNpcTrade(withRoute, NOW + 5 * 60_000);
    expect(news.map(item => item.kind)).toContain('pushed-out');
    expect(npcNewsEntries(withRoute, news)[0].title).toMatch(/^You pushed .* out of /);
    expect(tickNpcTrade(nearly, NOW + 5 * 60_000).news).toEqual([]);
  });

  it('keep moving while the player is away, past the offline cap, and leave a note in Activity', () => {
    const route = { id: 'r', name: 'r', fleetId: 'none', fromSystemId: steady.fromId, toSystemId: steady.toId, resourceId: steady.good, amountPerRun: 1, enabled: false, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0 } as TradeRoute;
    const gone: GameState = {
      ...base,
      systems: { ...base.systems, fleet: { ...base.systems.fleet, tradeRoutes: [route] } },
      galaxy: { ...base.galaxy, npcLanes: { [steady.id]: { share: 0, pressedAt: NOW - (away - 4) * HOUR } } },
    };
    const short = processOfflineProgress(gone, NOW + 8 * HOUR).newState;
    expect(short.galaxy.npcLanes?.[steady.id]?.share).toBeCloseTo(0.5, 1);
    expect(short.notifications.entries.some(entry => entry.sourceSystem === 'npc-trade' && entry.title.includes('returning'))).toBe(true);
    const long = processOfflineProgress(gone, NOW + 48 * HOUR);
    expect(long.summary.wasCapped).toBe(true);
    expect(long.newState.galaxy.npcLanes?.[steady.id]).toBeUndefined();
  });

  it('run inside the game tick', () => {
    const gone: GameState = { ...base, galaxy: { ...base.galaxy, npcLanes: { [steady.id]: { share: 0.5, pressedAt: NOW - (away + 6) * HOUR } } } };
    expect(runTick(gone, 3600).newState.galaxy.npcLanes?.[steady.id]?.share).toBeGreaterThan(0.5);
  });
});

describe('NPC trade for the player to read', () => {
  const charted: GameState = { ...base, galaxy: { ...base.galaxy, visitedSystems: { [steady.fromId]: true } } };

  it('lists routes only for charted systems, without naming uncharted ends', () => {
    const rows = systemNpcTrade(charted, steady.fromId);
    const row = rows.find(candidate => candidate.laneId === steady.id)!;
    expect(row.direction).toBe('out');
    expect(row.otherName).toBe('Uncharted system');
    expect(row.next!.units).toBeGreaterThan(0);
    expect(systemNpcTrade(charted, systems[900].id)).toEqual([]);
  });

  it('compares a run with no NPCs, with the ones there now, and after they answer the player', () => {
    const from = getMarketProfile(base, steady.good, steady.fromId);
    const to = getMarketProfile(base, steady.good, steady.toId);
    const only: GameState = base;
    const price = base.systems.market.prices[steady.good];
    const shareAt = (id: string, profile: typeof from) => Math.max(0.1, 1 + npcMarketShift(only, profile, id, steady.good).share);
    const market = {
      basePrice: price, buyLean: steady.buyLean, sellLean: steady.sellLean,
      producesPerHour: from.producesPerHour, usesPerHour: to.usesPerHour, takenPerHour: 0, addedPerHour: 0,
      buyTargetShare: shareAt(steady.fromId, from), sellTargetShare: shareAt(steady.toId, to),
    };
    const trip = { resourceId: steady.good, fromSystemId: steady.fromId, toSystemId: steady.toId, roundTripSeconds: 3600 };
    const small = compareWithNpcs(only, trip, market, 1)!;
    expect(small.without.gap).toBeGreaterThan(small.now.gap);
    expect(small.without.npcPerHour).toBe(0);
    expect(small.after.npcPerHour).toBeCloseTo(small.now.npcPerHour, 0);
    expect(small.leavePerHour).not.toBeNull();
    const big = compareWithNpcs(only, trip, market, Math.ceil(small.leavePerHour! * 1.05))!;
    expect(big.after.npcPerHour).toBeLessThan(big.now.npcPerHour);
    expect(big.after.gap).toBeGreaterThan(big.now.gap);
    expect(npcFlowOnRun(only, { ...trip, mode: 'trade' } as never)).toBeCloseTo(small.now.npcPerHour, 3);
  });
});
