import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Blueprint, GameState, ManufacturingJob, ReprocessingJob } from '@/types/game.types';
import type { Contract, ContractKind } from '@/types/paths.types';
import { INDUSTRIALIST_KEYS } from '@/game/tree/industrialist.keys';
import { treeKeyDef, type TreeKey } from '@/game/tree/keys';

const fake = vi.hoisted(() => ({ amounts: {} as Record<string, number> }));
vi.mock('@/game/tree/nodes', async importOriginal => ({ ...await importOriginal<object>(), treeNodes: () => Object.entries(fake.amounts).map(([key, amount], id) => ({ id, effects: { [key]: amount } })) }));

import { runTick } from '@/game/core/tickRunner';
import { acceptContract, contractOffers, contractWorth, deliverContract, earlyBonus, maxContracts, tickContracts } from '@/game/paths/contracts';
import { createDesign, designInputs, designPrice, maxDesigns, traitSlots } from '@/game/paths/designs';
import { baseSystemId } from '@/game/paths/places';
import { pathsOf, withPaths } from '@/game/paths/ranks';
import { planSupplyLine } from '@/game/paths/supplyLines';
import { afterHours, firstFleet, rankedCorp } from '@/game/paths/testing';
import { calculateSellValue, getPurchaseQuote } from '@/game/systems/market/market.logic';
import { BLUEPRINT_DEFINITIONS, MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { copyWork, factoryLines, getMaxResearchSlots, jobSeconds, jobSecondsLeft, runSecondsIn, usableCopies } from '@/game/systems/manufacturing/manufacturing.logic';
import { getReprocessingYield } from '@/game/systems/reprocessing/reprocessing.logic';
import { getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { earnCountXp, FULL_FACTORY_SECONDS } from '@/game/tree/build';
import { TREE_CONTENT } from '@/game/tree/nodes';
import { addShares, batchSeconds, fleetOreBonus, jobExtras, maxCopyRuns, settleBought } from '@/game/tree/industrialistRules';
import { useGameStore } from '@/stores/gameStore';

const PART = 'craft-hull-plate';
const MODULE = 'recipe-module-cargo-expander-i';
const SHIP = 'recipe-ship-hauler';
const LONG_LINE = 'craft-thruster-node';
const TECH = 'craft-advanced-hull-plate';
const [SOURCE] = Object.keys(BLUEPRINT_DEFINITIONS).filter(id => BLUEPRINT_DEFINITIONS[id].t2RecipeId === TECH);

const ranked = rankedCorp('industrialist', { industrialist: 5, mercenary: 3, trader: 3, explorer: 3 });
const strong: GameState = {
  ...ranked,
  unlocks: { ...ranked.unlocks, 'system-manufacturing': true, 'system-reprocessing': true, 'system-market': true },
  resources: { ...ranked.resources, ferrock: 100_000, ferrite: 100_000, silite: 100_000, 'hull-plate': 5_000, 'advanced-hull-plate': 5_000, 'cargo-expander-i': 5_000, 'ship-hauler': 500, vexirite: 5_000 },
  licences: { ...ranked.licences, 'trade-routes': 2, factory: 1, refinery: 1, electronics: 1, haulers: 1, frigates: 2, destroyers: 2, cruisers: 1, 'mining-frigates': 1, exhumers: 1, 'tech-parts': 2, 'blueprint-lab': 3 },
};
const FLEET = firstFleet(strong);
const HOME = baseSystemId(strong);

function skilled(state: GameState, amounts: Partial<Record<TreeKey, number>>): GameState {
  fake.amounts = amounts as Record<string, number>;
  return withPaths(state, { trees: { industrialist: { start: 0, nodes: Object.keys(amounts).map((_, id) => id), xp: 0 } } });
}
function works(state: GameState, patch: Partial<GameState['systems']['manufacturing']>): GameState {
  return { ...state, systems: { ...state.systems, manufacturing: { ...state.systems.manufacturing, ...patch } } };
}
function refining(state: GameState, queue: ReprocessingJob[]): GameState {
  return { ...state, systems: { ...state.systems, reprocessing: { ...state.systems.reprocessing, queue } } };
}
function mining(state: GameState, count = 1): GameState {
  const { fleet } = state.systems;
  const group = fleet.fleets[FLEET];
  const [model] = group.shipIds.map(id => fleet.ships[id]);
  const [belt] = getBeltsForSystem(HOME, state.galaxy.seed);
  const crew = Array.from({ length: count }, (_, i) => ({ ...model, id: `digger-${i}`, activity: 'mining' as const, assignedBeltId: belt }));
  return { ...state, systems: { ...state.systems, fleet: { ...fleet, ships: { ...fleet.ships, ...Object.fromEntries(crew.map(ship => [ship.id, ship])) }, fleets: { ...fleet.fleets, [FLEET]: { ...group, shipIds: crew.map(ship => ship.id) } } } } };
}
function blueprint(itemId: string, patch: Partial<Blueprint> = {}): Blueprint {
  return { id: `bp-${itemId}`, itemId, tier: MANUFACTURING_RECIPES[itemId].isTech2 ? 2 : 1, type: 'original', researchLevel: 0, copiesRemaining: null, isLocked: false, ...patch };
}
const total = (goods: Record<string, number>) => Object.values(goods).reduce((sum, units) => sum + units, 0);
const seconds = (recipeId: string, runs: number, setUp: (state: GameState) => GameState = state => state) => (state: GameState) => jobSeconds(setUp(state), recipeId, runs);
const extra = (recipeId: string, goodId: string, setUp: (state: GameState) => GameState = state => state) => (state: GameState) => jobExtras(setUp(state), MANUFACTURING_RECIPES[recipeId], 100)[goodId] ?? 0;
const studied = (state: GameState) => works(state, { blueprints: [blueprint(SOURCE, { researchLevel: 5 })] });
const sells = (goodId: string) => (state: GameState) => calculateSellValue(state, goodId, 10, HOME);
const PART_INPUT = Object.keys(MANUFACTURING_RECIPES[PART].inputs)[0];
const TECH_INPUT = Object.keys(MANUFACTURING_RECIPES[TECH].inputs)[0];
const offers = (kind: ContractKind) => (state: GameState) => contractOffers(state).filter(offer => offer.kind === kind);
const sum = (kind: ContractKind, read: (offer: Contract) => number) => (state: GameState) => offers(kind)(state).reduce((all, offer) => all + read(offer), 0);
const ordered = (state: GameState) => {
  const [offer] = offers('bulk')(state);
  return withPaths(state, { contracts: [{ ...offer, resourceId: 'hull-plate', units: 100, delivered: 0, takenAt: state.lastUpdatedAt, dueAt: state.lastUpdatedAt + 1e8 }] });
};
const inStore = (state: GameState, act: () => void): GameState => {
  useGameStore.setState({ state });
  act();
  return useGameStore.getState().state;
};
const haulers = (state: GameState) => {
  const s = mining(state, 60);
  const ships = Object.fromEntries(Object.entries(s.systems.fleet.ships).map(([id, ship]) => [id, { ...ship, shipDefinitionId: 'hauler', activity: 'idle' as const }]));
  return { ...s, resources: { ...s.resources, credits: 5e9 }, systems: { ...s.systems, fleet: { ...s.systems.fleet, ships } } };
};
const line = (recipeId: string) => (state: GameState) => planSupplyLine(haulers(state), FLEET, recipeId)!;
const ores = (state: GameState) => refining(state, [{ oreId: 'ferrock', amount: 100, progress: 0, isAuto: false }]);

type Probe = [amount: number, way: 'up' | 'down', read: (state: GameState) => number];
const PROBES: Partial<Record<TreeKey, Probe>> = {
  makeParts: [0.5, 'down', seconds(PART, 1)], makeModules: [0.5, 'down', seconds(MODULE, 1)], makeShips: [0.5, 'down', seconds(SHIP, 1)], makeTech: [0.5, 'down', seconds(TECH, 1)],
  makeBig: [0.5, 'down', seconds(PART, 10)], makeSmall: [0.5, 'down', seconds(PART, 9)],
  makeMining: [0.5, 'down', seconds(PART, 1, mining)], makeRefining: [0.5, 'down', seconds(PART, 1, ores)], makeOrdered: [0.5, 'down', seconds(PART, 1, ordered)],
  makeKnown: [0.05, 'down', seconds(TECH, 1, studied)],
  lines: [1, 'up', state => factoryLines(state).length],
  giveBack: [0.1, 'up', extra(PART, PART_INPUT)], giveBackTech: [0.1, 'up', extra(TECH, TECH_INPUT)], giveBackKnown: [0.01, 'up', extra(SOURCE, Object.keys(MANUFACTURING_RECIPES[SOURCE].inputs)[0], studied)],
  moreParts: [0.1, 'up', extra(PART, 'hull-plate')], moreModules: [0.1, 'up', extra(MODULE, 'cargo-expander-i')], moreTech: [0.1, 'up', extra(TECH, 'advanced-hull-plate')],
  refund: [0.5, 'up', state => inStore(works(state, { queue: [{ recipeId: PART, progress: 0, quantity: 10 }] }), () => useGameStore.getState().cancelManufacturingJob(0)).resources[PART_INPUT]],
  refineSpeed: [0.5, 'down', batchSeconds],
  refineCommon: [0.5, 'up', state => getReprocessingYield(state, 'ferrock', 1000).ferrite], refineRare: [0.5, 'up', state => total({ ...getReprocessingYield(state, 'platonite', 10_000), ferrite: 0, silite: 0 })],
  slagNoxium: [2, 'up', state => afterHours(ores(state), 0.2).resources.noxium ?? 0], slagMorphite: [20, 'up', state => afterHours(ores(state), 0.2).resources.morphite ?? 0],
  mineMany: [0.5, 'up', state => { const s = mining(state, 4); return fleetOreBonus(s, s.systems.fleet.fleets[FLEET], 'elsewhere'); }], mineHome: [0.5, 'up', state => fleetOreBonus(state, null, HOME)],
  endless: [1, 'up', state => { const s = afterHours(mining(state, 4), 0.2); return total(s.systems.mining.beltPool); }],
  sellOre: [0.5, 'up', sells('ferrock')], sellMinerals: [0.5, 'up', sells('ferrite')], sellParts: [0.5, 'up', sells('hull-plate')], sellModules: [0.5, 'up', sells('cargo-expander-i')], sellShips: [0.5, 'up', sells('ship-hauler')],
  buyInputs: [0.1, 'down', state => getPurchaseQuote(state, 'ferrite', HOME, 100)!.totalCost],
  bulkPrice: [0.5, 'up', sum('bulk', offer => offer.unitPrice!)], techPrice: [0.5, 'up', sum('tech', offer => offer.unitPrice!)], warPrice: [0.5, 'up', sum('warship', offer => offer.unitPrice!)],
  orderSize: [0.5, 'up', sum('bulk', offer => offer.units!)], orderMax: [2, 'up', maxContracts], orderChoice: [2, 'up', state => offers('bulk')(state).length], orderTime: [0.5, 'up', sum('tech', offer => offer.dueHours)],
  orderEarly: [0.5, 'up', state => {
    const [offer] = offers('bulk')(state);
    const taken = acceptContract({ ...state, resources: { ...state.resources, [offer.resourceId!]: 1e6 } }, offer.id, null)!;
    return tickContracts(deliverContract(taken, offer.id)!, taken.lastUpdatedAt).state.resources.credits;
  }],
  labSlots: [1, 'up', getMaxResearchSlots], copySpeed: [0.5, 'down', state => copyWork(state, 5)], copyRuns: [5, 'up', maxCopyRuns],
  coreBack: [1, 'up', state => {
    const job = { id: 'r', blueprintId: `bp-${SOURCE}`, targetLevel: 1, progress: 0, totalTime: 10 };
    return afterHours(works(state, { blueprints: [blueprint(SOURCE, { isLocked: true })], researchJobs: [job] }), 0.1).resources[BLUEPRINT_DEFINITIONS[SOURCE].datacoreId] ?? 0;
  }],
  noCopies: [1, 'up', state => usableCopies(works(state, { blueprints: [blueprint(TECH)] }), TECH).length],
  traitPrice: [0.1, 'up', state => designPrice(state, 'hauler', ['guns', 'holds'])], traitCost: [0.8, 'down', state => designInputs(state, 'cruiser', ['holds'])['hull-plate']],
  designTraits: [1, 'up', traitSlots], designMax: [2, 'up', maxDesigns], soleDesign: [0.4, 'up', state => designPrice(state, 'hauler', ['guns', 'holds'], 1)],
  lineReach: [3, 'up', state => line(PART)(state).profit], lineHours: [3, 'up', state => line(LONG_LINE)(state).factoryHours], lineMake: [0.5, 'up', state => line(PART)(state).runs],
};

describe('every Industrialist effect', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('has a probe here, or adds to a shared bonus', () => {
    expect((Object.keys(INDUSTRIALIST_KEYS) as TreeKey[]).filter(key => !PROBES[key] && !treeKeyDef(key).modifiers)).toEqual([]);
  });

  it.each(Object.entries(PROBES) as Array<[TreeKey, Probe]>)('%s changes the game', (key, [amount, way, read]) => {
    const before = read(strong);
    const after = read(skilled(strong, { [key]: amount }));
    if (way === 'up') expect(after).toBeGreaterThan(before);
    else expect(after).toBeLessThan(before);
  });

  it('keeps to the goods, jobs and fleets it names', () => {
    expect(seconds(MODULE, 1)(skilled(strong, { makeParts: 0.5 }))).toBe(seconds(MODULE, 1)(strong));
    expect(seconds(PART, 9)(skilled(strong, { makeBig: 0.5 }))).toBe(seconds(PART, 9)(strong));
    expect(seconds(PART, 1)(skilled(strong, { makeRefining: 0.5, makeOrdered: 0.5 }))).toBe(seconds(PART, 1)(strong));
    expect(jobExtras(skilled(strong, { giveBackTech: 0.1, moreTech: 0.1 }), MANUFACTURING_RECIPES[PART], 100)).toEqual({});
    const three = mining(skilled(strong, { mineMany: 0.5 }), 3);
    expect(fleetOreBonus(three, three.systems.fleet.fleets[FLEET], HOME)).toBe(1);
    expect(designPrice(skilled(strong, { soleDesign: 0.4 }), 'hauler', ['guns', 'holds'], 2)).toBe(designPrice(strong, 'hauler', ['guns', 'holds'], 2));
  });
});

describe('Industrialist cornerstones', () => {
  const corners = TREE_CONTENT.industrialist!.regions.flatMap(region => region.clusters.flatMap(cluster => cluster.cornerstone ? [cluster.cornerstone] : []));

  it.each(corners.map(([name, effects]) => [name, effects] as const))('%s has a price', (_, effects) => {
    expect(Object.values(effects).some(amount => amount! < 0)).toBe(true);
    expect(Object.values(effects).some(amount => amount! > 0)).toBe(true);
  });

  it('take their prices in the game', () => {
    expect(seconds(PART, 1)(skilled(strong, { makeSmall: -0.4 }))).toBeGreaterThan(seconds(PART, 1)(strong));
    expect(seconds(TECH, 1)(skilled(strong, { makeTech: -0.2 }))).toBeGreaterThan(seconds(TECH, 1)(strong));
    expect(batchSeconds(skilled(strong, { refineSpeed: -0.5 }))).toBe(2 * batchSeconds(strong));
    expect(sells('hull-plate')(skilled(strong, { sellParts: -0.25 }))).toBeLessThan(sells('hull-plate')(strong));
    expect(sells('cargo-expander-i')(skilled(strong, { sellModules: -0.25 }))).toBeLessThan(sells('cargo-expander-i')(strong));
    expect(sells('ship-hauler')(skilled(strong, { sellShips: -0.25 }))).toBeLessThan(sells('ship-hauler')(strong));
    expect(sum('tech', offer => offer.dueHours)(skilled(strong, { orderTime: -0.6 }))).toBeLessThan(sum('tech', offer => offer.dueHours)(strong));
    expect(maxDesigns(skilled(strong, { designMax: -7 }))).toBe(1);
  });

  it('allow one design under the one that asks for it, sold for more', () => {
    const state = skilled(strong, { soleDesign: 0.4, designMax: -7 });
    const first = createDesign(state, 'Only One', 'hauler', ['guns', 'holds'])!;
    expect(first.systems.market.prices['ship-design-1']).toBeGreaterThan(1.35 * designPrice(strong, 'hauler', ['guns', 'holds']));
    expect(createDesign(first, 'Another', 'frigate', ['guns', 'holds'])).toBeNull();
  });
});

describe('factory work under skills', () => {
  const job: ManufacturingJob = { recipeId: PART, progress: 0, quantity: 20 };

  it('finishes when the forecast says', () => {
    const state = works(skilled(strong, { makeParts: 0.3, makeBig: 0.2 }), { queue: [job] });
    const left = jobSecondsLeft(state, job, factoryLines(state)[0].speed);
    const early = runTick(state, Math.floor(left) - 1).newState;
    expect(early.systems.manufacturing.queue).toHaveLength(1);
    expect(runTick(early, 3).newState.systems.manufacturing.queue).toHaveLength(0);
  });

  it('runs two jobs at once at HQ with a second line', () => {
    const next = runTick(works(skilled(strong, { lines: 1 }), { queue: [job, job] }), 10).newState;
    expect(next.systems.manufacturing.queue.every(entry => entry.progress > 0)).toBe(true);
    const single = runTick(works(strong, { queue: [job, job] }), 10).newState;
    expect(single.systems.manufacturing.queue.filter(entry => entry.progress > 0)).toHaveLength(1);
  });

  it('tells how long one run takes in a job that fills some hours', () => {
    expect(runSecondsIn(skilled(strong, { makeBig: 0.5 }), PART, 7200)).toBeLessThan(runSecondsIn(strong, PART, 7200));
  });

  it('keeps fractions of goods until they make a whole one', () => {
    let state = strong;
    for (let i = 0; i < 3; i++) state = addShares(state, { morphite: 0.4 }).state;
    expect(state.resources.morphite ?? 0).toBe((strong.resources.morphite ?? 0) + 1);
    expect(pathsOf(state).leftovers!.morphite).toBeCloseTo(0.2);
  });

  it('earns experience by its length, less for each second after the first days', () => {
    const xpAt = (count: number) => pathsOf(earnCountXp(withPaths(strong, { counts: { factorySeconds: count }, treeCounts: {}, trees: {} }))).trees!.industrialist!.xp;
    expect(xpAt(2 * 3600)).toBeCloseTo(2 * xpAt(3600));
    expect(xpAt(2 * FULL_FACTORY_SECONDS)).toBeLessThan(2 * xpAt(FULL_FACTORY_SECONDS));
    expect(xpAt(20 * FULL_FACTORY_SECONDS)).toBeGreaterThan(xpAt(19 * FULL_FACTORY_SECONDS));
    const halfway = earnCountXp(withPaths(strong, { counts: { factorySeconds: FULL_FACTORY_SECONDS }, treeCounts: {}, trees: {} }));
    expect(pathsOf(earnCountXp(withPaths(halfway, { counts: { factorySeconds: 3 * FULL_FACTORY_SECONDS } }))).trees!.industrialist!.xp).toBeCloseTo(xpAt(3 * FULL_FACTORY_SECONDS));
  });
});

describe('selling under skills', () => {
  it('pays nothing extra for goods bought at HQ, until they are used up', () => {
    const empty = { ...strong, resources: { ...strong.resources, credits: 1e9, ferrite: 0 } };
    const bought = inStore(skilled(empty, { sellMinerals: 0.6 }), () => useGameStore.getState().buyResourceFromSystem('ferrite', HOME, 100));
    expect(bought.resources.ferrite).toBe(100);
    expect(calculateSellValue(bought, 'ferrite', 100, HOME)).toBe(calculateSellValue(withPaths(bought, { trees: {} }), 'ferrite', 100, HOME));
    const mixed = { ...bought, resources: { ...bought.resources, ferrite: 200 } };
    expect(calculateSellValue(mixed, 'ferrite', 100, HOME)).toBeGreaterThan(calculateSellValue(bought, 'ferrite', 100, HOME));
    expect(pathsOf(settleBought({ ...bought, resources: { ...bought.resources, ferrite: 0 } })).bought).toEqual({});
  });

  it('adds the early bonus only in the first half of an order\'s time', () => {
    const state = skilled(strong, { orderEarly: 0.2 });
    const [offer] = offers('bulk')(state);
    const taken = { ...offer, takenAt: state.lastUpdatedAt };
    expect(earlyBonus(state, taken)).toBe(Math.round(contractWorth(offer) * 0.2));
    expect(earlyBonus(state, taken, state.lastUpdatedAt + offer.dueHours * 1_900_000)).toBe(0);
  });
});
