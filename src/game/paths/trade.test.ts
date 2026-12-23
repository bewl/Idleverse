import { afterEach, describe, expect, it } from 'vitest';
import type { GameState, TradeRoute } from '@/types/game.types';
import { afterHours, firstFleet, rankedCorp } from '@/game/paths/testing';
import { addPartner, creditPartners, partnerOffers, partnersOf, withRouteLegs } from '@/game/paths/partners';
import { countDesignSales, createDesign, designBlocker, designedHull, designsOf, removeDesign, syncDesigns } from '@/game/paths/designs';
import { pathCount } from '@/game/paths/ranks';
import { contactFromContract } from '@/game/systems/corporations/npcCorpLife';
import { npcCorpById, npcCorps } from '@/game/systems/corporations/npcCorps';
import { withNextLeg } from '@/game/systems/market/market.logic';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { deployShip } from '@/game/systems/fleet/fleet.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { getLocalPrice } from '@/game/systems/market/market.logic';

function known(state: GameState, count: number): GameState {
  return npcCorps(state.galaxy.seed).slice(0, count).reduce((s, corp) => contactFromContract(s, corp.id, s.lastUpdatedAt), state);
}

describe('trading partners', () => {
  it('are corporations the player has identified, and pay by the hour while deliveries arrive', () => {
    const base = rankedCorp('trader', { trader: 4 });
    expect(partnerOffers(base)).toEqual([]);
    const state = known(base, 4);
    const [offer] = partnerOffers(state);
    const joined = addPartner(state, offer.corp.id)!;
    expect(addPartner(joined, offer.corp.id)).toBeNull();
    const stocked = { ...joined, resources: { ...joined.resources, [offer.resourceId]: offer.unitsPerDay } };
    const later = afterHours(stocked, 25, 600);
    expect(partnersOf(later)[0].daysKept).toBe(1);
    expect(later.resources.credits).toBeGreaterThan(stocked.resources.credits + 24 * offer.payPerHour * 0.9);
    expect(pathCount(later, 'partnersAtOnce')).toBeGreaterThanOrEqual(1);
  });

  it('count goods sold in their home system, and leave after three days without any', () => {
    const state = known(rankedCorp('trader', { trader: 4 }), 4);
    const [offer] = partnerOffers(state);
    const joined = addPartner(state, offer.corp.id)!;
    const sold = creditPartners(joined, offer.resourceId, npcCorpById(state.galaxy.seed, offer.corp.id)!.homeId, 5);
    expect(partnersOf(sold)[0].delivered).toBe(5);
    expect(partnersOf(afterHours(joined, 73, 600))).toEqual([]);
  });
});

describe('routes with several stops', () => {
  it('turn over to the next run and need Trader rank 4', () => {
    const base = rankedCorp('trader', { trader: 4 });
    const route: TradeRoute = { id: 'r', name: 'R', fleetId: firstFleet(base), fromSystemId: 'a', toSystemId: 'b', resourceId: 'ferrite', amountPerRun: 10, enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0 };
    const give = (state: GameState) => ({ ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: [route] } } });
    const legs = [{ fromSystemId: 'a', toSystemId: 'b', resourceId: 'ferrite', amountPerRun: 10 }, { fromSystemId: 'b', toSystemId: 'a', resourceId: 'silite', amountPerRun: 20 }];
    expect(withRouteLegs(give(rankedCorp('trader', { trader: 3 })), 'r', legs)).toBeNull();
    const [turning] = withRouteLegs(give(base), 'r', legs)!.systems.fleet.tradeRoutes!;
    const next = withNextLeg(turning);
    expect([next.fromSystemId, next.resourceId, next.amountPerRun]).toEqual(['b', 'silite', 20]);
    expect(withNextLeg(next).resourceId).toBe('ferrite');
  });
});

describe('ship designs', () => {
  afterEach(() => { syncDesigns(rankedCorp('trader', {})); });

  it('make a hull that can be built, priced, flown and sold', () => {
    const base = rankedCorp('industrialist', { industrialist: 4 });
    expect(designBlocker(base, 'Frigate', 'frigate', ['guns', 'drive'])).toBe('That name is taken');
    expect(designBlocker(base, 'Kestrel', 'frigate', ['guns'])).toContain('2 traits');
    const state = createDesign(base, 'Kestrel', 'frigate', ['guns', 'drive'])!;
    const hull = HULL_DEFINITIONS['design-1'];
    expect(hull.baseCombatRating).toBeCloseTo(HULL_DEFINITIONS.frigate.baseCombatRating * 1.25 * 0.9, 1);
    expect(MANUFACTURING_RECIPES['recipe-ship-design-1'].outputs).toEqual({ 'ship-design-1': 1 });
    expect(getLocalPrice(state, 'ship-design-1', state.galaxy.currentSystemId)).toBeGreaterThan(0);
    const built = { ...state, licences: { ...state.licences, frigates: 1 }, resources: { ...state.resources, 'ship-design-1': 1 } };
    const flown = deployShip(built, 'design-1')!;
    expect(removeDesign(flown, 'design-1')).toBeNull();
    const sold = countDesignSales(state, 'ship-design-1', 3);
    expect(pathCount(sold, 'designsSold')).toBe(3);
    expect(designsOf(sold)[0].sold).toBe(3);
    expect(designsOf(removeDesign(state, 'design-1')!)).toEqual([]);
    expect(HULL_DEFINITIONS['design-1']).toBeUndefined();
  });

  it('give and take with every trait', () => {
    for (const trait of ['guns', 'holds', 'lasers', 'drive', 'sensors', 'mounts'] as const) {
      const before = HULL_DEFINITIONS.cruiser;
      const after = designedHull({ id: 'design-9', name: 'X', hullId: 'cruiser', traits: [trait] });
      const read = (hull: typeof before) => [hull.baseCombatRating, hull.baseCargoMultiplier, hull.baseMiningBonus, hull.warpSpeedBonus, hull.baseSensorStrength, hull.moduleSlots.high];
      const diffs = read(after).map((value, index) => value - read(before)[index]);
      expect(diffs.some(diff => diff > 0)).toBe(true);
      expect(diffs.some(diff => diff < 0)).toBe(true);
    }
  });
});
