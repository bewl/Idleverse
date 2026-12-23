import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { npcCorpNewsEntries } from '@/game/notifications/notification.logic';
import { processOfflineProgress } from '@/game/offline/offlineCalc';
import { CORP_FACT_LEVEL, corpPage, corpReading, corpRows } from '@/game/selectors/npcCorps';
import { systemNpcTrade } from '@/game/selectors/npcTrade';
import { npcLaneFlow, npcLaneStaffed, npcLanesAt, npcTradeLanes } from '@/game/systems/market/npcTrade';
import {
  NPC_CONTACT_NEEDED,
  NPC_CORP_CORE_LEVEL,
  NPC_CORP_MAX_REACH_LY,
  NPC_CORP_TOP_LEVEL,
  NPC_SPECIALITY_GOODS,
  npcCorpById,
  npcCorpContact,
  npcCorpKnown,
  npcCorpLabel,
  npcCorps,
} from '@/game/systems/corporations/npcCorps';
import {
  NPC_CONTACT_PER_DATA_SITE,
  NPC_CONTACT_PER_FLEET_HOUR,
  NPC_CONTACT_PER_POST_HOUR,
  NPC_CONTACT_TRADE_WAIT_MS,
  contactFromDataSite,
  contactFromTrade,
  npcCorpLedger,
  tickNpcCorps,
} from '@/game/systems/corporations/npcCorpLife';
import type { GameState, TradeRoute } from '@/types/game.types';

const HOUR = 3_600_000;
const NOW = Date.UTC(2027, 0, 1);

const base: GameState = structuredClone(createInitialState());
base.lastUpdatedAt = NOW;
base.corp.foundedAt = NOW;
const seed = base.galaxy.seed;
const cast = npcCorps(seed);
const lane = Object.keys(base.galaxy.visitedSystems).flatMap(id => npcLanesAt(base, id)).find(candidate => candidate.kind === 'trade' && npcLaneFlow(base, candidate) > 1)!;

function withRecord(state: GameState, corpId: string, patch: Partial<NonNullable<GameState['galaxy']['npcCorps']>[string]>): GameState {
  const corp = npcCorpById(seed, corpId)!;
  const record = state.galaxy.npcCorps?.[corpId] ?? { level: corp.startLevel, usual: 0, contact: 0, history: [] };
  return { ...state, galaxy: { ...state.galaxy, npcCorps: { ...state.galaxy.npcCorps, [corpId]: { ...record, ...patch } } } };
}

function withIntel(state: GameState, level: number): GameState {
  return { ...state, licences: { ...state.licences, 'corporation-intel': level } };
}

function live(state: GameState, hours: number, change?: (state: GameState) => GameState): GameState {
  let current = state;
  for (let hour = 0; hour < hours; hour++) {
    if (change) current = change(current);
    const nowMs = current.lastUpdatedAt + HOUR;
    current = { ...tickNpcCorps(current, current, nowMs).state, lastUpdatedAt: nowMs };
  }
  return current;
}

describe('the cast', () => {
  it('is the same for a seed, differs between seeds, and has no two names alike', () => {
    expect(new Set(cast.map(corp => corp.name)).size).toBe(cast.length);
    expect(npcCorps(seed)).toBe(cast);
    expect(npcCorps(seed + 1).map(corp => corp.minGap)).not.toEqual(cast.map(corp => corp.minGap));
  });

  it('has traits that differ and always leave a route room to pay', () => {
    expect(new Set(cast.map(corp => corp.returnHours.toFixed(2))).size).toBeGreaterThan(10);
    for (const corp of cast) {
      expect(corp.exitGap).toBeLessThan(corp.minGap * 0.26);
      expect(corp.gapTaken).toBeLessThanOrEqual(0.5);
      expect(corp.reachLy).toBeLessThanOrEqual(NPC_CORP_MAX_REACH_LY);
    }
  });

  it('gives every corporation in several seeds routes to run', () => {
    for (const other of [seed, 7, 4242]) {
      const state = { ...base, galaxy: { ...base.galaxy, seed: other } };
      generateGalaxy(other);
      for (const corp of npcCorps(other)) expect(npcCorpLedger(state, corp.id).routes).toBeGreaterThan(0);
    }
  });

  it('flies its routes by its own rules', () => {
    let own = 0;
    const lanes = npcTradeLanes(base);
    for (const candidate of lanes) {
      const corp = npcCorpById(seed, candidate.corpId)!;
      expect(candidate.gap).toBeGreaterThanOrEqual(corp.minGap);
      if (NPC_SPECIALITY_GOODS[corp.speciality].includes(candidate.good)) own++;
    }
    expect(own / lanes.length).toBeGreaterThan(0.6);
  });
});

describe('size', () => {
  it('drifts over days, stays within its limits, and drops the same routes first', () => {
    const later = live(base, 24 * 10);
    const levels = cast.map(corp => later.galaxy.npcCorps![corp.id].level);
    expect(levels.some((level, index) => Math.abs(level - cast[index].startLevel) > 0.02)).toBe(true);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(NPC_CORP_CORE_LEVEL);
      expect(level).toBeLessThanOrEqual(NPC_CORP_TOP_LEVEL);
    }
    const small = withRecord(base, lane.corpId, { level: NPC_CORP_CORE_LEVEL });
    const big = withRecord(base, lane.corpId, { level: NPC_CORP_TOP_LEVEL });
    expect(npcCorpLedger(small, lane.corpId).routes).toBeLessThan(npcCorpLedger(big, lane.corpId).routes);
    for (const own of npcCorpLedger(base, lane.corpId).lanes) expect(npcLaneStaffed(small, own)).toBeLessThanOrEqual(npcLaneStaffed(big, own));
  });

  it('suffers when the player pushes a corporation out of its routes', () => {
    const pushed = (state: GameState): GameState => {
      const lanes = npcCorpLedger(state, lane.corpId).lanes.slice(0, 40);
      return { ...state, galaxy: { ...state.galaxy, npcLanes: Object.fromEntries(lanes.map(own => [own.id, { share: 0, pressedAt: state.lastUpdatedAt }])) } };
    };
    const first = live(base, 1);
    expect(live(first, 48, pushed).galaxy.npcCorps![lane.corpId].level).toBeLessThan(live(first, 48).galaxy.npcCorps![lane.corpId].level - 0.05);
  });

  it('keeps a history and moves on past the offline cap', () => {
    const { newState, summary } = processOfflineProgress(base, NOW + 72 * HOUR);
    expect(summary.wasCapped).toBe(true);
    const history = newState.galaxy.npcCorps![lane.corpId].history;
    expect(history.length).toBeGreaterThan(8);
    expect(history[history.length - 1][0]).toBeGreaterThan(NOW + 60 * HOUR);
  });
});

describe('contact', () => {
  it('starts at nothing, so no corporation is named', () => {
    expect(cast.some(corp => npcCorpKnown(base, corp.id))).toBe(false);
    expect(npcCorpLabel(base, lane.corpId)).toMatch(/^Unidentified/);
    expect(corpRows(base).filter(row => row.kind === 'known')).toEqual([]);
    const names = new Set(cast.map(corp => corp.name));
    for (const id of Object.keys(base.galaxy.visitedSystems)) for (const row of systemNpcTrade(base, id)) expect(names.has(row.corp.label)).toBe(false);
  });

  it('builds with trades by hand, at most once per wait, and identifies in the end', () => {
    const once = contactFromTrade(base, lane.fromId, lane.good, NOW).state;
    expect(npcCorpContact(once, lane.corpId)).toBe(1);
    expect(npcCorpContact(contactFromTrade(once, lane.fromId, lane.good, NOW + 1000).state, lane.corpId)).toBe(1);
    let state = once;
    let named = 0;
    for (let i = 1; i < NPC_CONTACT_NEEDED; i++) {
      const next = contactFromTrade(state, lane.fromId, lane.good, NOW + i * NPC_CONTACT_TRADE_WAIT_MS);
      state = next.state;
      named += next.news.filter(item => item.kind === 'identified' && item.corpId === lane.corpId).length;
    }
    expect(named).toBe(1);
    expect(npcCorpLabel(state, lane.corpId)).toBe(npcCorpById(seed, lane.corpId)!.name);
    expect(contactFromTrade(base, lane.fromId, 'credits', NOW).state).toBe(base);
  });

  it('builds with each completed run on a shared market', () => {
    const route = { id: 'r', name: 'r', fleetId: 'f', fromSystemId: lane.fromId, toSystemId: lane.toId, resourceId: lane.good, amountPerRun: 1, enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 3 } as TradeRoute;
    const at = (runs: number): GameState => ({ ...base, systems: { ...base.systems, fleet: { ...base.systems.fleet, tradeRoutes: [{ ...route, totalRunsCompleted: runs }] } } });
    expect(npcCorpContact(tickNpcCorps(at(3), at(5), NOW + 1000).state, lane.corpId)).toBe(2);
    expect(npcCorpContact(tickNpcCorps(at(5), at(5), NOW + 1000).state, lane.corpId)).toBe(0);
  });

  it('identifies at once a corporation the player pushes out', () => {
    const out: GameState = { ...base, galaxy: { ...base.galaxy, npcLanes: { [lane.id]: { share: 0, pressedAt: NOW } } } };
    const { state, news } = tickNpcCorps(base, out, NOW + 1000);
    expect(npcCorpKnown(state, lane.corpId)).toBe(true);
    expect(npcCorpNewsEntries(state, news)[0].title).toBe(`Identified: ${npcCorpById(seed, lane.corpId)!.name}`);
  });

  it('builds slowly from a parked fleet and a working post, and by a big step from an archive', () => {
    const fleet = { ...Object.values(base.systems.fleet.fleets)[0], fleetOrder: null, currentSystemId: lane.fromId };
    const empty: GameState = { ...base, systems: { ...base.systems, fleet: { ...base.systems.fleet, fleets: {} } } };
    const parked: GameState = { ...base, systems: { ...base.systems, fleet: { ...base.systems.fleet, fleets: { [fleet.id]: fleet } } } };
    const posted: GameState = { ...empty, systems: { ...empty.systems, factions: { ...empty.systems.factions, outposts: { p: { id: 'p', name: 'p', systemId: lane.fromId, level: 1 } as never, [lane.fromId]: { id: 'p', name: 'p', systemId: lane.fromId, level: 1 } as never } } } };
    expect(npcCorpContact(live(empty, 1), lane.corpId)).toBe(0);
    expect(npcCorpContact(live(parked, 1), lane.corpId)).toBe(NPC_CONTACT_PER_FLEET_HOUR);
    expect(npcCorpContact(live(posted, 1), lane.corpId)).toBeGreaterThanOrEqual(NPC_CONTACT_PER_POST_HOUR);
    const looted = contactFromDataSite(base, base.galaxy.currentSystemId, NOW).state;
    expect(Math.max(...cast.map(corp => npcCorpContact(looted, corp.id)))).toBe(NPC_CONTACT_PER_DATA_SITE);
  });
});

describe('what the player can read', () => {
  const known = withRecord(live(base, 30), lane.corpId, { contact: NPC_CONTACT_NEEDED, knownSince: NOW });

  it('gives ranges that hold the true value and narrow to it', () => {
    let width = Infinity;
    for (let level = 1; level <= 5; level++) {
      const reading = corpReading(100, level, 1, 'some-key')!;
      expect(reading.low).toBeLessThanOrEqual(100);
      expect(reading.high).toBeGreaterThanOrEqual(100);
      expect(reading.high - reading.low).toBeLessThan(width);
      width = reading.high - reading.low;
    }
    expect(width).toBe(0);
    expect(corpReading(100, 2, 3, 'some-key')).toBeNull();
  });

  it('opens facts level by level', () => {
    const at = (level: number) => corpPage(withIntel(known, level), lane.corpId)!;
    expect(at(0).row.isk).toBeNull();
    expect(at(0).history).toEqual([]);
    expect(at(0).facts.every(fact => fact.reading === null)).toBe(true);
    expect(at(1).row.isk).not.toBeNull();
    expect(at(1).row.homeName).toBeNull();
    expect(at(2).row.homeName).not.toBeNull();
    expect(at(3).facts.every(fact => fact.reading !== null)).toBe(true);
    expect(at(3).routes.every(route => route.seen)).toBe(true);
    expect(at(CORP_FACT_LEVEL.hiddenRoutes).routes.some(route => !route.seen)).toBe(true);
    expect(at(4).next).toBeNull();
    expect(at(5).row.isk!.low).toBe(at(5).row.isk!.high);
    expect(at(5).next === null || at(5).next!.atMs > known.lastUpdatedAt).toBe(true);
  });

  it('lists the player first and hides everything but the faction of an unidentified trader', () => {
    const rows = corpRows(withIntel(known, 5));
    expect(rows[0].kind).toBe('own');
    expect(rows.some(row => row.kind === 'known')).toBe(true);
    const hidden = rows.filter(row => row.kind === 'unidentified');
    expect(hidden.length).toBeGreaterThan(0);
    for (const row of hidden) {
      expect([row.isk, row.convoys, row.homeName, row.speciality]).toEqual([null, null, null, null]);
      expect(corpPage(withIntel(known, 5), row.id)!.facts).toEqual([]);
    }
  });
});
