import { beforeEach, describe, expect, it } from 'vitest';
import type { Blueprint, GameState } from '@/types/game.types';
import type { Contract } from '@/types/paths.types';
import { TECH_ORDER_RECIPES, acceptContract, contractOffers } from '@/game/paths/contracts';
import { openContracts } from '@/game/paths/contract.rules';
import { withPaths } from '@/game/paths/ranks';
import { afterHours, rankedCorp } from '@/game/paths/testing';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { selectLeads, type LeadOrder } from '@/game/selectors/leads';
import { orderMargin } from '@/game/selectors/pathLeads';
import { TECH_RESEARCH_LEVEL, labKeep, nextLabStep, recipeFor, techGoals } from '@/game/selectors/techLab';
import { copyRunsLeft, unitsMade, usableCopies } from '@/game/systems/manufacturing/manufacturing.logic';
import { useGameStore } from '@/stores/gameStore';

const COVERT = 'recipe-ship-covert-ops';
const SIX_HOURS = 6 * 3_600_000;

const copyOf = (runs: number): Blueprint => ({ id: 'copy', itemId: COVERT, tier: 2, type: 'copy', researchLevel: 0, copiesRemaining: runs, isLocked: false });
const game = () => useGameStore.getState();

function industrialist(rank: number, credits = 100_000_000): GameState {
  const base = rankedCorp('industrialist', { industrialist: rank });
  const licences = { ...base.licences, factory: 1, electronics: 1, 'tech-parts': 2, frigates: 2, destroyers: 2, 'blueprint-lab': 1 };
  return { ...base, licences, resources: { ...base.resources, credits }, unlocks: { ...base.unlocks, 'system-manufacturing': true } };
}

function withBlueprints(state: GameState, change: (blueprints: Blueprint[]) => Blueprint[]): GameState {
  const { manufacturing } = state.systems;
  return { ...state, systems: { ...state.systems, manufacturing: { ...manufacturing, blueprints: change(manufacturing.blueprints) } } };
}

const ordersOf = (state: GameState): LeadOrder[] => selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 30).map(lead => lead.order);

function boards(state: GameState, count: number): GameState[] {
  return Array.from({ length: count }, (_, index) => ({ ...state, lastUpdatedAt: state.lastUpdatedAt + index * SIX_HOURS }));
}

function takenOffer(state: GameState): Contract | null {
  const order = ordersOf(state).find(entry => entry.type === 'acceptContract');
  return order?.type === 'acceptContract' ? contractOffers(state).find(offer => offer.id === order.offerId) ?? null : null;
}

describe('orders Next moves picks', () => {
  it('never lose money, on forty boards in a row', () => {
    const state = withBlueprints(industrialist(3), blueprints => [...blueprints, copyOf(10)]);
    const picked = boards(state, 40).map(board => ({ board, offer: takenOffer(board) })).filter(entry => entry.offer);
    expect(picked.length).toBeGreaterThan(10);
    for (const { board, offer } of picked) expect(orderMargin(board, offer!)!.profit).toBeGreaterThan(0);
  });

  it('include Advanced goods only once a copy of the blueprint is ready', () => {
    const without = industrialist(3);
    const withCopy = withBlueprints(without, blueprints => [...blueprints, copyOf(10)]);
    const techTaken = (state: GameState) => boards(state, 40).map(takenOffer).filter(offer => offer?.kind === 'tech');
    expect(techTaken(without)).toEqual([]);
    const taken = techTaken(withCopy);
    expect(taken.length).toBeGreaterThan(0);
    expect(new Set(taken.map(offer => offer!.resourceId))).toEqual(new Set(['ship-covert-ops']));
  });

  it('are dropped from input buying when building them would lose money', () => {
    const board = boards(industrialist(3), 40).find(entry => contractOffers(entry).some(offer => offer.kind === 'bulk'))!;
    const offer = contractOffers(board).find(entry => entry.kind === 'bulk')!;
    const open = acceptContract({ ...board, resources: { ...board.resources, credits: 10_000_000 } }, offer.id, null)!;
    const asksFor = (state: GameState) => selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 30).some(lead => lead.id.startsWith('contract-'));
    const poor = withPaths(open, { contracts: openContracts(open).map(contract => ({ ...contract, unitPrice: 1 })) });
    expect(asksFor(open)).toBe(true);
    expect(asksFor(poor)).toBe(false);
  });
});

describe('Advanced orders', () => {
  const state = industrialist(3, 1_000_000_000);
  const offers = boards(state, 40).flatMap(board => contractOffers(board).filter(offer => offer.kind === 'tech').map(offer => ({ offer, margin: orderMargin(board, offer)! })));

  it('are all worth building, whatever they ask for', () => {
    expect(new Set(offers.map(entry => recipeFor(entry.offer.resourceId)))).toEqual(new Set(TECH_ORDER_RECIPES));
    for (const { offer, margin } of offers) expect(margin.profit, offer.resourceId).toBeGreaterThan(0);
  });

  it('pay about the same for an hour of factory time', () => {
    const rates = TECH_ORDER_RECIPES.map(recipeId => {
      const own = offers.filter(entry => recipeFor(entry.offer.resourceId) === recipeId);
      return own.reduce((sum, entry) => sum + entry.margin.profit, 0) / own.reduce((sum, entry) => sum + entry.margin.hours, 0);
    });
    expect(Math.max(...rates) / Math.min(...rates)).toBeLessThan(1.5);
  });

  it('ask for whole batches', () => {
    for (const { offer } of offers) expect(offer.units! % unitsMade(recipeFor(offer.resourceId)!, 1)).toBe(0);
  });
});

describe('the lab path to Advanced orders', () => {
  const GOALS = TECH_ORDER_RECIPES.length;
  const opened = (recipeId: string): Blueprint => ({ id: `tech-${recipeId}`, itemId: recipeId, tier: 2, type: 'original', researchLevel: 0, copiesRemaining: null, isLocked: false });

  it('buys cores, then researches', () => {
    const state = industrialist(2);
    expect(techGoals(state)).toHaveLength(GOALS);
    const buy = nextLabStep(state);
    if (buy?.kind !== 'buy-cores') throw new Error('expected cores first');
    expect(buy).toMatchObject({ recipeId: techGoals(state)[0], amount: TECH_RESEARCH_LEVEL });
    const stocked = { ...state, resources: { ...state.resources, [buy.datacoreId]: 5 } };
    expect(nextLabStep(stocked)).toMatchObject({ kind: 'research', recipeId: buy.recipeId, level: 1 });
  });

  it('copies each Advanced blueprint once it is open, until every ordered good has a copy', () => {
    const state = industrialist(2);
    const goals = techGoals(state);
    let lab = withBlueprints(state, blueprints => [...blueprints, ...goals.map(opened)]);
    for (const recipeId of goals) {
      expect(nextLabStep(lab)).toEqual({ kind: 'copy', recipeId, blueprintId: `tech-${recipeId}`, runs: 10 });
      lab = withBlueprints(lab, blueprints => [...blueprints, { ...copyOf(1), id: `copy-${recipeId}`, itemId: recipeId }]);
    }
    expect(nextLabStep(lab)).toBeNull();
  });

  it('keeps the cores the blueprints still need, and none once they are open', () => {
    const state = industrialist(2);
    expect(Object.values(labKeep(state)).reduce((sum, amount) => sum + amount, 0)).toBe(GOALS * TECH_RESEARCH_LEVEL);
    expect(labKeep(withBlueprints(state, blueprints => [...blueprints, ...techGoals(state).map(opened)]))).toEqual({});
  });

  it('waits for bulk orders and for the Blueprint lab licence', () => {
    expect(nextLabStep(industrialist(1))).toBeNull();
    const state = industrialist(2);
    const closed = { ...state, licences: { ...state.licences, 'blueprint-lab': 0 } };
    expect(nextLabStep(closed)).toBeNull();
  });
});

describe('Advanced blueprint copies', () => {
  const parts = Object.fromEntries(['advanced-hull-plate', 'advanced-thruster-node', 'advanced-condenser-coil', 'morphite', 'zydrine', 'sensor-cluster', 'ship-shuttle', 'ship-frigate', 'condenser-coil', 'thruster-node', 'hull-plate', 'targeting-bus', 'reactor-lattice', 'shield-emitter'].map(id => [id, 10_000]));

  beforeEach(() => {
    const state = withBlueprints(industrialist(3), blueprints => [...blueprints, copyOf(5)]);
    useGameStore.setState({ state: { ...state, resources: { ...state.resources, ...parts }, systems: { ...state.systems, manufacturing: { ...state.systems.manufacturing, queue: [] } } } });
  });

  it('are needed to build Advanced goods', () => {
    expect(game().queueManufacturing(COVERT, 1)).toBe(false);
    expect(game().queueManufacturingWithBpc(COVERT, 1, 'copy')).toBe(true);
  });

  it('make parts ten at a time', () => {
    const plate = 'craft-advanced-hull-plate';
    useGameStore.setState({ state: withBlueprints(game().state, blueprints => [...blueprints, { ...copyOf(3), id: 'plates', itemId: plate }]) });
    const before = game().state.resources['advanced-hull-plate'];
    expect(game().queueManufacturingWithBpc(plate, 2, 'plates')).toBe(true);
    const built = afterHours(game().state, 1);
    expect(built.resources['advanced-hull-plate']).toBe(before + 20);
    expect(built.systems.manufacturing.blueprints.find(blueprint => blueprint.id === 'plates')?.copiesRemaining).toBe(1);
  });

  it('cannot be promised to more runs than they have', () => {
    expect(game().queueManufacturingWithBpc(COVERT, 6, 'copy')).toBe(false);
    expect(game().queueManufacturingWithBpc(COVERT, 3, 'copy')).toBe(true);
    expect(copyRunsLeft(game().state, copyOf(5))).toBe(2);
    expect(game().queueManufacturingWithBpc(COVERT, 3, 'copy')).toBe(false);
  });

  it('lose one run for each ship built, and are gone after the last', () => {
    game().queueManufacturingWithBpc(COVERT, 3, 'copy');
    const built = afterHours(game().state, 2);
    expect(built.resources['ship-covert-ops']).toBe(3);
    expect(built.systems.manufacturing.blueprints.find(blueprint => blueprint.id === 'copy')?.copiesRemaining).toBe(2);
    useGameStore.setState({ state: built });
    game().queueManufacturingWithBpc(COVERT, 2, 'copy');
    expect(usableCopies(afterHours(game().state, 2), COVERT)).toEqual([]);
  });
});
