import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FactionId } from '@/types/faction.types';
import type { GameState, TradeRoute } from '@/types/game.types';
import type { Contract, PathsState } from '@/types/paths.types';
import type { StarSystem } from '@/types/galaxy.types';
import { TRADER_KEYS } from '@/game/tree/trader.keys';
import { treeKeyDef, type TreeKey } from '@/game/tree/keys';

const fake = vi.hoisted(() => ({ amounts: {} as Record<string, number> }));
vi.mock('@/game/tree/nodes', async importOriginal => ({ ...await importOriginal<object>(), treeNodes: () => Object.entries(fake.amounts).map(([key, amount], id) => ({ id, effects: { [key]: amount } })) }));

import { getSystemById, systemDistance } from '@/game/galaxy/galaxy.gen';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { earnInfluence, priceSpan } from '@/game/paths/charter.rules';
import { contractOffers, contractsOpen, earlyBonus, maxContracts, tickContracts } from '@/game/paths/contracts';
import { creditOpen, creditTotal, loanTerms, maxLoans, tickLoans } from '@/game/paths/credit';
import { escortPay, openFirstMarkets } from '@/game/paths/pairs';
import { addPartner, deliverToPartner, partnerOffers, partnerRules, partnersOf } from '@/game/paths/partners';
import { baseSystemId, holderOf, systemsWithin } from '@/game/paths/places';
import { pathsOf, withPaths } from '@/game/paths/ranks';
import { routeSlotsLeft } from '@/game/paths/supplyLines';
import { firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { marketEventForecasts } from '@/game/selectors/marketEvents';
import { settledPrices, tradeOpportunities } from '@/game/selectors/trade';
import { contactFromContract, contactFromDataSite, dataSiteCorp } from '@/game/systems/corporations/npcCorpLife';
import { npcCorpContact, npcCorps } from '@/game/systems/corporations/npcCorps';
import { planPost, postTierDepth } from '@/game/systems/factions/posts';
import { creditEventRelief } from '@/game/systems/market/eventRelief';
import { quoteCourier } from '@/game/systems/market/freight.logic';
import { forecastRouteRun, getMarketProfile, marketEventReliefNeeded, marketEventReliefUnits, routeResumeMs } from '@/game/systems/market/market.logic';
import { activeMarketEvents, marketEventIntensity, type MarketEvent } from '@/game/systems/market/marketEvents';
import { marketSize, marketTier } from '@/game/systems/market/marketStock';
import { npcLaneFlow, npcLaneSchedule, npcLanesAt, tickNpcTrade } from '@/game/systems/market/npcTrade';
import { waitingFor } from '@/game/tree/build';
import { EASED_RUN_SHARE, FULL_RUN_SHARE, INTEREST_CAP, LONG_RUN_LY, SHORT_RUN_LY, costOfLoss, mostRunBonus, runBonuses, runExtra } from '@/game/tree/traderRules';

const HOUR = 3_600_000;
const ranked = rankedCorp('trader', { trader: 5, mercenary: 3, explorer: 3 });
const base: GameState = { ...ranked, licences: { ...ranked.licences, 'trade-routes': 3, 'market-forecasts': 3 } };
const { seed } = base.galaxy;
const HOME = baseSystemId(base);
const FLEET = firstFleet(base);
const NOW = base.lastUpdatedAt;
const near = systemsWithin(seed, HOME, 12);
const tierOf = (system: StarSystem) => marketTier(marketSize(seed, system.id));
const TOWN = near.find(system => tierOf(system) === 'town')!;
const HUBS = near.filter(system => tierOf(system) === 'hub');
const HUB = HUBS[0];
const RISKY = near.find(system => system.security !== 'highsec')!;

function pairOf(accept: (lightYears: number) => boolean): [StarSystem, StarSystem] {
  const safe = near.filter(system => system.security === 'highsec');
  for (const a of safe) for (const b of safe) if (a !== b && accept(systemDistance(a, b) / lyToUnits(1))) return [a, b];
  throw new Error('no such pair');
}
const CLOSE = pairOf(ly => ly <= SHORT_RUN_LY);
const APART = pairOf(ly => ly >= LONG_RUN_LY);

function route(from: string, to: string, patch: Partial<TradeRoute> = {}): TradeRoute {
  return { id: 'r', name: 'R', fleetId: FLEET, fromSystemId: from, toSystemId: to, resourceId: 'ferrite', amountPerRun: 10, enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0, ...patch };
}
const flying = (state: GameState, routes: TradeRoute[]): GameState => ({ ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: routes } } });
const others = (state: GameState, count: number) => flying(state, Array.from({ length: count }, (_, i) => route(HOME, TOWN.id, { id: `r${i}`, fleetId: `f${i}` })));
const bonus = (from: StarSystem, to: StarSystem, resourceId = 'ferrite') => (state: GameState) => runBonuses(state, FLEET)({ resourceId, fromSystemId: from.id, toSystemId: to.id });
const plain = bonus(CLOSE[0], CLOSE[1]);
const eased = (share: number) => FULL_RUN_SHARE + (share - FULL_RUN_SHARE) * EASED_RUN_SHARE;

const isDear = (id: string) => (base.systems.market.prices[id] ?? 0) >= 50_000;
const DEAR = Object.keys(base.systems.market.prices).find(isDear)!;
const supply = (id: string, patch: Partial<Contract> = {}): Contract => ({ id, kind: 'supply', corpId: npcCorps(seed)[0].id, systemId: TOWN.id, dueHours: 24, resourceId: 'ferrite', units: 100, unitPrice: 1000, takenAt: NOW, dueAt: NOW + 24 * HOUR, ...patch });
const holding = (state: GameState, contracts: Contract[]) => withPaths(state, { contracts });
const known = (state: GameState) => npcCorps(seed).slice(0, 6).reduce((s, corp) => contactFromContract(s, corp.id, NOW), state);
const partnered = (state: GameState) => addPartner(known(state), partnerOffers(known(state))[0].corp.id)!;
const owing = (state: GameState, amount: number) => withPaths(state, { loans: [{ id: 'l', amount, owed: amount, dueAt: NOW + 24 * HOUR }] } as Partial<PathsState>);
const offers = (state: GameState) => contractOffers(state).filter(offer => offer.kind === 'supply');
const sumOf = <T>(items: readonly T[], read: (item: T) => number) => items.reduce((sum, item) => sum + read(item), 0);
const depthAt = (system: StarSystem) => (state: GameState) => getMarketProfile(state, 'ferrite', system.id).normalStock;

const LONG_AGO = NOW - 90 * 24 * HOUR;
function shortage(): { event: MarketEvent; state: GameState } {
  for (let hour = 0; hour < 24 * 60; hour++) {
    const at = NOW + hour * HOUR;
    const event = activeMarketEvents(seed, at, LONG_AGO).find(entry => entry.kind === 'shortage' && getSystemById(seed, entry.centerSystemId).factionId && marketEventIntensity(entry, at) === 1);
    if (event) return { event, state: { ...base, lastUpdatedAt: at, corp: { ...base.corp, foundedAt: LONG_AGO } } };
  }
  throw new Error('no shortage');
}
const need = shortage();
const during = (state: GameState): GameState => ({ ...state, lastUpdatedAt: need.state.lastUpdatedAt, corp: need.state.corp });
const relieved = (state: GameState) => {
  const s = during(state);
  return creditEventRelief({ ...s, galaxy: { ...s.galaxy, eventRelief: { [need.event.id]: { kind: need.event.kind, neededValue: 1_000_000, deliveredValue: 1_000_000, endMs: need.event.endMs, relievedAt: s.lastUpdatedAt, credited: false } } } } as unknown as GameState).credits[0];
};

const lane = near.flatMap(system => npcLanesAt(base, system.id)).find(entry => entry.kind === 'trade' && npcLaneFlow(base, entry) > 0 && npcLaneSchedule(entry, NOW + HOUR) > 0)!;
const laneShare = (share: number, pressedHoursAgo: number, hours: number, crowd: number) => (state: GameState) => {
  const stock = Object.fromEntries([[lane.fromId, -crowd], [lane.toId, crowd]].map(([id, off]) => {
    const normal = getMarketProfile(state, lane.good, id as string).normalStock;
    return [id, { [lane.good]: { units: (1 + (off as number)) * normal, at: NOW, target: normal } }];
  }));
  const pressed = { ...state, galaxy: { ...state.galaxy, npcLanes: { [lane.id]: { share, pressedAt: NOW - pressedHoursAgo * HOUR } }, ...(crowd ? { marketStock: stock } : {}) } } as unknown as GameState;
  return tickNpcTrade(pressed, NOW + hours * HOUR).state.galaxy.npcLanes?.[lane.id]?.share ?? 1;
};
const back = (hours: number) => laneShare(0, hours, 6, 0);
const backAfter = [24, 48, 72, 96, 120, 168].find(hours => { const share = back(hours)(base); return share > 0 && share < 0.6; }) ?? 48;

type Probe = [amount: number, way: 'up' | 'down', read: (state: GameState) => number];
const PROBES: Partial<Record<TreeKey, Probe>> = {
  runPay: [0.2, 'up', plain], runCut: [0.2, 'down', plain], runShort: [0.2, 'up', plain], runLong: [0.2, 'up', bonus(APART[0], APART[1])], runRisky: [0.2, 'up', bonus(HUB, RISKY)],
  runHub: [0.2, 'up', bonus(TOWN, HUB)], runSmall: [0.2, 'up', bonus(HUB, TOWN)], runDear: [0.2, 'up', bonus(HUB, TOWN, DEAR)],
  runEvent: [0.2, 'up', state => bonus(HUB, getSystemById(seed, need.event.centerSystemId), need.event.goods[0])(during(state))],
  runGuard: [0.2, 'up', state => {
    const s = withCruisers(state, 2);
    const fleet = s.systems.fleet.fleets[FLEET];
    const wing = { ...(fleet.wings ?? [])[0], id: 'guard', name: 'Guard', type: 'combat', shipIds: ['test-cruiser-0', 'test-cruiser-1'], isDispatched: false };
    const fleets = { ...s.systems.fleet.fleets, [FLEET]: { ...fleet, wings: [...(fleet.wings ?? []).map(entry => ({ ...entry, shipIds: entry.shipIds.filter(id => !id.startsWith('test-')) })), wing] } };
    return plain({ ...s, systems: { ...s.systems, fleet: { ...s.systems.fleet, fleets } } } as GameState);
  }],
  runMany: [0.2, 'up', state => plain(others(state, 3))], runFew: [0.2, 'up', state => plain(others(state, 1))],
  runSteady: [0.2, 'up', state => plain(flying(state, [route(HOME, TOWN.id, { totalRunsCompleted: 50 })]))],
  runFriend: [0.2, 'up', state => bonus(HUB, TOWN)(liked(state, 100))], runFame: [0.2, 'up', state => bonus(HUB, TOWN)(liked(state, 300))],
  runLoan: [0.2, 'up', state => plain(owing(state, creditTotal(state)))],
  runSupply: [0.2, 'up', state => plain(holding(state, [supply('a'), supply('b')]))], runPartner: [0.2, 'up', state => plain(partnered(state))],
  slots: [1, 'up', routeSlotsLeft], restart: [0.5, 'down', routeResumeMs], insured: [0.5, 'down', state => costOfLoss(state, 0.2)], stops: [2, 'up', state => partnerRules(state).legs],
  convoyPay: [0.5, 'up', state => escortPay(state, 50, 5)],
  firstTime: [0.5, 'up', state => pathsOf(openFirstMarkets(state, [TOWN.id], NOW)).firstMarkets?.[TOWN.id] ?? 0],
  depth: [0.5, 'up', depthAt(HUB)], depthSmall: [0.5, 'up', depthAt(TOWN)], swing: [0.1, 'up', state => priceSpan(state, HOME)],
  relief: [0.5, 'down', state => marketEventReliefNeeded(during(state), need.event).needed], reliefPay: [0.5, 'up', state => relieved(state).isk], reliefRep: [0.5, 'up', state => relieved(state).standing],
  eventWatch: [24, 'up', state => marketEventForecasts(state).length],
  npcAway: [1, 'down', laneShare(1, 0, 1, 0.6)], npcBack: [1, 'down', back(backAfter)],
  courierFee: [0.5, 'down', state => quoteCourier(state, HUB.id, HOME, 100_000)!.fee],
  postDepth: [0.5, 'up', state => postTierDepth(state, 2, 'lowsec')], postCost: [0.5, 'down', state => planPost(state, TOWN.id).cost.credits],
  contact: [0.5, 'up', state => npcCorpContact(contactFromDataSite(state, HOME, NOW).state, dataSiteCorp(base, HOME)!.id)],
  loanFee: [0.5, 'down', state => loanTerms(state)[0].fee], loanShare: [0.2, 'up', creditTotal], loanMax: [1, 'up', maxLoans],
  creditSooner: [1, 'up', state => creditOpen(atRank(state, 1)) ? 1 : 0],
  interest: [0.1, 'up', state => tickLoans(state, NOW + 24 * HOUR).state.resources.credits],
  supplyPay: [0.5, 'up', state => sumOf(offers(state), offer => offer.unitPrice!)], supplySize: [0.5, 'up', state => sumOf(offers(state), offer => offer.units!)],
  supplyTime: [0.5, 'up', state => offers(state)[0].dueHours], supplyFast: [0.5, 'up', state => earlyBonus(state, supply('a'))],
  supplyOffers: [1, 'up', state => offers(state).length], supplySooner: [1, 'up', state => contractsOpen(atRank(state, 2), 'supply') ? 1 : 0], contractMax: [2, 'up', maxContracts],
  influence: [0.5, 'up', state => Object.values(pathsOf(earnInfluence(state, HOME, 10)).influence ?? {}).reduce((sum: number, points) => sum + points, 0)],
  partnerPay: [0.5, 'up', state => partnerOffers(known(state))[0].payPerHour], partnerQuota: [0.5, 'down', state => sumOf(partnerOffers(known(state)), offer => offer.unitsPerDay)],
  partnerMax: [1, 'up', state => partnerRules(state).most], partnerPatience: [2, 'up', state => partnerRules(state).patience],
  partnerPrice: [0.5, 'up', state => {
    const joined = partnered(state);
    const { resourceId, unitsPerDay, corpId } = partnersOf(joined)[0];
    return deliverToPartner({ ...joined, resources: { ...joined.resources, [resourceId]: unitsPerDay * 10 } }, corpId)!.resources.credits;
  }],
};

function liked(state: GameState, standing: number): GameState {
  const holder = holderOf(state, TOWN) as FactionId;
  return { ...state, systems: { ...state.systems, factions: { ...state.systems.factions, rep: { ...state.systems.factions.rep, [holder]: standing } } } };
}
function atRank(state: GameState, rank: number): GameState {
  return withPaths(state, { counts: pathsOf(rankedCorp('trader', { trader: rank })).counts });
}
function skilled(state: GameState, amounts: Partial<Record<TreeKey, number>>): GameState {
  fake.amounts = amounts as Record<string, number>;
  return withPaths(state, { trees: { trader: { start: 0, nodes: Object.keys(amounts).map((_, id) => id), xp: 0 } } });
}

describe('every Trader effect', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('has a probe here, or adds to a shared bonus', () => {
    expect((Object.keys(TRADER_KEYS) as TreeKey[]).filter(key => !PROBES[key] && !treeKeyDef(key).modifiers)).toEqual([]);
  });

  it.each(Object.entries(PROBES) as Array<[TreeKey, Probe]>)('%s changes the game', (key, [amount, way, read]) => {
    const before = read(base);
    const after = read(skilled(base, { [key]: amount }));
    if (way === 'up') expect(after).toBeGreaterThan(before);
    else expect(after).toBeLessThan(before);
  });
});

describe('what skills add to a run', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('only counts where it says', () => {
    const only = (key: TreeKey, read: (state: GameState) => number) => read(skilled(base, { [key]: 0.2 }));
    expect(only('runShort', bonus(APART[0], APART[1]))).toBe(0);
    expect(only('runLong', plain)).toBe(0);
    expect(only('runRisky', plain)).toBe(0);
    expect(only('runHub', bonus(HUB, TOWN))).toBe(0);
    expect(only('runSmall', bonus(HUBS[0], HUBS[1]))).toBe(0);
    expect(only('runDear', plain)).toBe(0);
    expect(only('runGuard', plain)).toBe(0);
    expect(only('runMany', plain)).toBe(0);
    expect(only('runMany', state => plain(others(state, 20)))).toBeCloseTo(eased(1));
    expect(only('runFew', state => plain(others(state, 2)))).toBe(0);
    expect(only('runSteady', state => plain(flying(state, [route(HOME, TOWN.id, { totalRunsCompleted: 49 })])))).toBe(0);
    expect(only('runFriend', state => bonus(HUB, TOWN)(liked(state, 99)))).toBe(0);
    expect(only('runFame', state => bonus(HUB, TOWN)(liked(state, 5000)))).toBeCloseTo(eased(2));
    expect(only('runLoan', plain)).toBe(0);
    expect(only('runLoan', state => plain(owing(state, creditTotal(state) * 0.2)))).toBe(0);
    expect(only('runSupply', state => plain(holding(state, Array.from({ length: 9 }, (_, i) => supply(`${i}`)))))).toBeCloseTo(eased(1.2));
  });

  it('counts in full up to a half together, then a fifth, and prices always in full', () => {
    expect(plain(skilled(base, { runPay: 0.3, runShort: 0.2 }))).toBeCloseTo(0.5);
    expect(plain(skilled(base, { runPay: 0.5, runShort: 0.4 }))).toBeCloseTo(0.58);
    expect(plain(skilled(base, { runPay: 0.5, runShort: 0.4, runCut: 0.3 }))).toBeCloseTo(0.28);
  });

  it('is never more than the most it says, which the search for runs relies on', () => {
    const state = liked(skilled(base, { runPay: 0.1, runShort: 0.1, runLong: 0.2, runFame: 0.05, runSmall: 0.1, runHub: 0.1, runCut: 0.05 }), 1000);
    for (const from of near.slice(0, 20)) for (const to of near.slice(0, 20)) if (from !== to) expect(bonus(from, to)(state)).toBeLessThanOrEqual(mostRunBonus(state) + 1e-9);
  });

  it('is paid on profit alone, never on a loss or on goods kept at HQ, and shows in the forecast', () => {
    const state = skilled(base, { runPay: 0.5 });
    expect(runExtra(state, route(HOME, TOWN.id), 200, 100)).toBe(50);
    expect(runExtra(state, route(HOME, TOWN.id), 90, 100)).toBe(0);
    expect(runExtra(state, route(HOME, TOWN.id, { mode: 'import' }), 200, 100)).toBe(0);
    const [best] = tradeOpportunities(base, HOME, FLEET, near);
    const plan = route(HOME, best.toSystemId, { resourceId: best.resourceId, amountPerRun: best.amount });
    const [before, after] = [forecastRouteRun(base, plan)!, forecastRouteRun(state, plan)!];
    expect(before.profit).toBeGreaterThan(0);
    expect(after.profit).toBeCloseTo(before.profit * 1.5, -1);
  });

  it('is counted in the prices a lane settles at', () => {
    const market = { basePrice: 100, buyLean: 0.9, sellLean: 1.1, producesPerHour: 10, usesPerHour: 10, takenPerHour: 0, addedPerHour: 0, buyTargetShare: 1, sellTargetShare: 1 };
    const [before, after] = [settledPrices(market, 0), settledPrices({ ...market, gain: 0.5 }, 0)];
    expect(after.sell - after.buy).toBeCloseTo((before.sell - before.buy) * 1.5);
  });
});

describe('prices of the big Trader skills', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('take from the profit, the routes or the hold', () => {
    expect(plain(skilled(base, { runCut: 0.25 }))).toBeCloseTo(-0.25);
    expect(bonus(APART[0], APART[1])(skilled(base, { runShort: 0.3, runLong: -0.6 }))).toBeCloseTo(-0.6);
    expect(plain(skilled(base, { runCut: 3 }))).toBeCloseTo(-0.9);
    expect(routeSlotsLeft(skilled(base, { slots: -1 }))).toBe(routeSlotsLeft(base) - 1);
    expect(bonus(TOWN, HUB)(skilled(base, { runHub: -0.3 }))).toBeCloseTo(-0.3);
  });

  it('take from loans, contracts and partners', () => {
    expect(loanTerms(skilled(base, { loanFee: -1 }))[0].fee).toBeCloseTo(loanTerms(base)[0].fee * 2);
    expect(creditTotal(skilled(base, { loanShare: -0.75 }))).toBe(0);
    expect(offers(skilled(base, { supplyTime: -0.5 }))[0].dueHours).toBe(12);
    expect(partnerRules(skilled(base, { partnerMax: -3 })).most).toBe(partnerRules(base).most - 3);
    expect(partnerOffers(known(skilled(base, { partnerPay: -0.3 })))[0].payPerHour).toBeLessThan(partnerOffers(known(base))[0].payPerHour);
  });

  it('pay interest on no more than the cap', () => {
    const rich = (credits: number) => ({ ...base, resources: { ...base.resources, credits } });
    const paid = (credits: number) => tickLoans(skilled(rich(credits), { interest: 0.1 }), NOW + 24 * HOUR).state.resources.credits - credits;
    expect(paid(INTEREST_CAP)).toBeCloseTo(INTEREST_CAP * 0.1, -1);
    expect(paid(INTEREST_CAP * 5)).toBeCloseTo(INTEREST_CAP * 0.1, -1);
  });
});

describe('a supply contract under Trader skills', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('pays more when it is filled in the first half of its time', () => {
    const filled = (takenHoursAgo: number) => {
      const state = skilled(holding(base, [supply('a', { delivered: 100, takenAt: NOW - takenHoursAgo * HOUR, dueAt: NOW + (24 - takenHoursAgo) * HOUR } as Partial<Contract>)]), { supplyFast: 0.3 });
      return tickContracts(state, NOW).state.resources.credits - state.resources.credits;
    };
    expect(filled(6)).toBe(30_000);
    expect(filled(18)).toBe(0);
  });
});

describe('ranks that skills bring forward', () => {
  it('no longer hold back the skills that wait for them', () => {
    const early = atRank(base, 2);
    expect(waitingFor(skilled(early, {}), { supplyPay: 0.1 })).toHaveLength(1);
    expect(waitingFor(skilled(early, { supplySooner: 1 }), { supplyPay: 0.1 })).toEqual([]);
    expect(waitingFor(skilled(atRank(base, 1), { creditSooner: 1 }), { loanFee: 0.1 })).toEqual([]);
  });
});

describe('goods an event wants', () => {
  it('are the ones a run is paid more for', () => {
    const { x, y } = getSystemById(seed, need.event.centerSystemId);
    expect(marketEventReliefUnits(need.event, need.event.goods[0], x, y, 1)).toBeGreaterThan(0);
  });
});
