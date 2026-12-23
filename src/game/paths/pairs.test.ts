import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { afterHours, firstFleet, rankedCorp } from '@/game/paths/testing';
import { CLAIM_COST, CLAIM_DAYS, CLAIM_RICHNESS, claimPocket, claimsOf, escortPay, isFirstMarket, openFirstMarkets, pairOpen, tickClaims } from '@/game/paths/pairs';
import { baseSystemId, systemsWithin } from '@/game/paths/places';
import { startSupplyLine, supplyLineBlocker, supplyLinePlans } from '@/game/paths/supplyLines';
import { getBeltRichnessForSystem, getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { hasMarketStation } from '@/game/systems/market/stationGoods';
import { npcLaneFlow, npcLanesAt } from '@/game/systems/market/npcTrade';

describe('pairs of paths', () => {
  it('open at rank 3 in both', () => {
    expect(pairOpen(rankedCorp('trader', { trader: 3 }), 'escort')).toBe(false);
    const state = rankedCorp('trader', { trader: 3, mercenary: 3 });
    expect(pairOpen(state, 'escort')).toBe(true);
    expect(escortPay(state, 100, 4)).toBe(10_000);
    expect(escortPay(state, 0, 4)).toBe(0);
  });

  it('keep NPC traders out of newly charted markets for two days', () => {
    const state = rankedCorp('explorer', { explorer: 3, trader: 3 });
    const market = systemsWithin(state.galaxy.seed, baseSystemId(state), 12).find(system => hasMarketStation(state, system.id) && npcLanesAt(state, system.id).some(lane => npcLaneFlow(state, lane) > 0))!.id;
    const flow = (s: GameState) => npcLanesAt(s, market).reduce((sum, lane) => sum + npcLaneFlow(s, lane), 0);
    const first = openFirstMarkets(state, [market], state.lastUpdatedAt);
    expect(isFirstMarket(first, market)).toBe(true);
    expect([flow(state) > 0, flow(first)]).toEqual([true, 0]);
    expect(isFirstMarket({ ...first, lastUpdatedAt: first.lastUpdatedAt + 49 * 3_600_000 }, market)).toBe(false);
  });

  it('turn an ore pocket into a rich belt for two weeks', () => {
    const base = rankedCorp('explorer', { explorer: 3, industrialist: 3 });
    const systemId = systemsWithin(base.galaxy.seed, baseSystemId(base), 8).find(system => getBeltsForSystem(system.id, base.galaxy.seed).length > 0)!.id;
    const site = { id: 'pocket', systemId, type: 'ore-pocket' as const, name: 'Pocket', signatureRadius: 10, scanProgress: 100, revealed: true, depleted: false, bonusExpiresAt: null, linkedSystemId: null, massRemaining: null, expiresAt: null };
    const state = { ...base, galaxy: { ...base.galaxy, anomalies: { [systemId]: [site] } } } as GameState;
    const claimed = claimPocket(state, systemId)!;
    const [claim] = claimsOf(claimed);
    expect(getBeltRichnessForSystem(claimed.galaxy, claim.beltId, systemId)).toBe(CLAIM_RICHNESS);
    expect(claimed.resources.credits).toBe(state.resources.credits - CLAIM_COST);
    expect(claimPocket(claimed, systemId)).toBeNull();
    const over = tickClaims(claimed, claimed.lastUpdatedAt + CLAIM_DAYS * 86_400_000).state;
    expect(getBeltRichnessForSystem(over.galaxy, claim.beltId, systemId)).toBe(getBeltRichnessForSystem(state.galaxy, claim.beltId, systemId));
  });

  it('run buying, building and selling from one order', () => {
    const base = rankedCorp('industrialist', { industrialist: 3, trader: 3 });
    const state = { ...base, licences: { ...base.licences, 'trade-routes': 2, factory: 1, haulers: 1, 'mining-frigates': 1 } };
    const id = firstFleet(state);
    expect(supplyLineBlocker(state, id)).toBeNull();
    const [plan] = supplyLinePlans(state, id);
    expect(plan.profit).toBeGreaterThan(0);
    const started = startSupplyLine(state, id, plan.recipeId)!;
    expect(supplyLineBlocker(started, id)).not.toBeNull();
    const later = afterHours(started, 12);
    expect(later.systems.manufacturing.completedCount[plan.recipeId] ?? 0).toBeGreaterThan(0);
    expect(later.systems.fleet.tradeRoutes![0].totalRunsCompleted).toBeGreaterThan(plan.legs.length);
    expect(later.resources.credits).toBeGreaterThan(state.resources.credits);
  });
});
