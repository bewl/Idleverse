import { describe, expect, it, vi } from 'vitest';

const combat = vi.hoisted(() => ({ rating: 0 }));
vi.mock('@/game/systems/combat/combat.logic', async original => ({
  ...(await original<typeof import('@/game/systems/combat/combat.logic')>()),
  computeFleetCombatRating: () => combat.rating,
}));
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getMarketProfile } from '@/game/systems/market/market.logic';
import { getManufacturingSpeedMultiplier } from '@/game/systems/manufacturing/manufacturing.logic';
import { tradeGoodIds } from '@/game/selectors/trade';
import { selectLeads } from '@/game/selectors/leads';
import { computeNetWorth } from '@/game/selectors/hq';
import { marketEventForecasts } from '@/game/selectors/marketEvents';
import { upcomingMarketEvents } from '@/game/systems/market/marketEvents';
import {
  POST_HIGHSEC_STANDING,
  POST_MANUFACTURING_BONUS,
  POST_MARKET_DEPTH,
  POST_NULLSEC_DEPTH_BOOST,
  POST_RAID_CHANCE_PER_HOUR,
  POST_TIERS,
  advancePost,
  planPost,
  postNetWorth,
  postRaidChance,
  postTier,
  tickPostRaids,
  tradingPostSystems,
} from '@/game/systems/factions/posts';
import type { GameState } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';

function setup(security?: SystemSecurity): { state: GameState; systemId: string } {
  const state = structuredClone(createInitialState());
  const systems = generateGalaxy(state.galaxy.seed);
  const target = security ? systems.find(system => system.security === security)! : systems.find(system => system.id === state.galaxy.currentSystemId)!;
  state.galaxy.visitedSystems = { ...state.galaxy.visitedSystems, [target.id]: true };
  state.licences = { posts: 2 };
  for (const tier of [1, 2, 3] as const) {
    for (const [id, amount] of Object.entries(POST_TIERS[tier].cost)) state.resources[id] = (state.resources[id] ?? 0) + amount * 4;
  }
  const fleetId = Object.keys(state.systems.fleet.fleets)[0];
  state.systems.fleet.fleets[fleetId].currentSystemId = target.id;
  state.systems.fleet.fleets[fleetId].fleetOrder = null;
  if (target.factionId) state.systems.factions.rep[target.factionId] = POST_HIGHSEC_STANDING;
  return { state, systemId: target.id };
}

describe('posts', () => {
  it('needs the Posts licence, a fleet on site and the materials', () => {
    const { state, systemId } = setup('lowsec');
    expect(planPost(state, systemId).blockers).toEqual([]);
    const unlicensed = structuredClone(state);
    unlicensed.licences = {};
    expect(planPost(unlicensed, systemId).blockers.join(' ')).toContain('Posts licence');
    const noFleet = structuredClone(state);
    for (const fleet of Object.values(noFleet.systems.fleet.fleets)) fleet.currentSystemId = 'nowhere';
    expect(planPost(noFleet, systemId).blockers.join(' ')).toContain('fleet');
    const broke = structuredClone(state);
    broke.resources['hull-plate'] = 0;
    expect(planPost(broke, systemId).missing['hull-plate']).toBe(POST_TIERS[1].cost['hull-plate']);
  });

  it('needs standing with the faction in Lit space', () => {
    const { state, systemId } = setup('highsec');
    const system = generateGalaxy(state.galaxy.seed).find(candidate => candidate.id === systemId)!;
    state.systems.factions.rep[system.factionId!] = POST_HIGHSEC_STANDING - 1;
    expect(planPost(state, systemId).blockers.join(' ')).toContain('standing');
  });

  it('anchors a Relay that charts the space around it, then upgrades it tier by tier', () => {
    const { state, systemId } = setup('lowsec');
    const charted = Object.keys(state.galaxy.visitedSystems).length;
    const relay = advancePost(state, systemId)!;
    expect(postTier(relay.systems.factions.outposts[systemId])).toBe(1);
    expect(Object.keys(relay.galaxy.visitedSystems).length).toBeGreaterThan(charted);
    expect(relay.resources['hull-plate']).toBe(state.resources['hull-plate'] - POST_TIERS[1].cost['hull-plate']);
    const depot = advancePost(relay, systemId)!;
    expect(depot.systems.factions.outposts[systemId].name).toContain('Depot');
    const outpost = advancePost(depot, systemId)!;
    expect(postTier(outpost.systems.factions.outposts[systemId])).toBe(3);
    expect(planPost(outpost, systemId).action).toBeNull();
  });

  it('stops at the slot limit', () => {
    const { state, systemId } = setup('lowsec');
    state.licences = { posts: 1 };
    const one = advancePost(state, systemId)!;
    const other = generateGalaxy(state.galaxy.seed).find(system => system.security === 'lowsec' && system.id !== systemId)!;
    one.galaxy.visitedSystems[other.id] = true;
    Object.values(one.systems.fleet.fleets)[0].currentSystemId = other.id;
    expect(planPost(one, other.id).blockers.join(' ')).toContain('slot');
  });

  it('deepens the local market, opens it for selling and speeds up the factory', () => {
    const { state, systemId } = setup('lowsec');
    const good = tradeGoodIds(state.systems.market.prices)[0];
    const before = getMarketProfile(state, good, systemId).normalStock;
    const relay = advancePost(state, systemId)!;
    expect(getMarketProfile(relay, good, systemId).normalStock).toBeCloseTo(before);
    expect(tradingPostSystems(relay)).toEqual([]);
    const depot = advancePost(relay, systemId)!;
    expect(getMarketProfile(depot, good, systemId).normalStock).toBeCloseTo(before * POST_MARKET_DEPTH[2]);
    expect(tradingPostSystems(depot)).toEqual([systemId]);
    const outpost = advancePost(depot, systemId)!;
    expect(getManufacturingSpeedMultiplier(outpost) - getManufacturingSpeedMultiplier(depot)).toBeCloseTo(POST_MANUFACTURING_BONUS);
  });

  it('lets raiders damage Dark space posts only, and repair brings them back', () => {
    const low = setup('lowsec');
    const lowPost = advancePost(low.state, low.systemId, 0)!;
    expect(tickPostRaids(lowPost, 0, 3_600_000 * 24 * 30).raided).toEqual([]);

    const nul = setup('nullsec');
    const posted = advancePost(nul.state, nul.systemId, 0)!;
    const raid = tickPostRaids(posted, 0, 3_600_000 * 24 * 30);
    expect(raid.raided.length).toBe(1);
    const damaged = raid.state;
    expect(damaged.systems.factions.outposts[nul.systemId].damagedAt).toBeGreaterThan(0);
    expect(postTier(damaged.systems.factions.outposts[nul.systemId])).toBe(1);
    expect(selectLeads(damaged, generateGalaxy(damaged.galaxy.seed)).some(lead => lead.id === `post-repair|${nul.systemId}`)).toBe(true);
    const plan = planPost(damaged, nul.systemId);
    expect(plan.action).toBe('repair');
    const repaired = advancePost(damaged, nul.systemId)!;
    expect(repaired.systems.factions.outposts[nul.systemId].damagedAt).toBeNull();
  });

  it('deepens Dark space markets more', () => {
    const { state, systemId } = setup('nullsec');
    const good = tradeGoodIds(state.systems.market.prices)[0];
    const before = getMarketProfile(state, good, systemId).normalStock;
    const depot = advancePost(advancePost(state, systemId)!, systemId)!;
    expect(getMarketProfile(depot, good, systemId).normalStock).toBeCloseTo(before * (1 + (POST_MARKET_DEPTH[2] - 1) * POST_NULLSEC_DEPTH_BOOST));
  });

  it('forecasts market events within a working post\'s reach, even without Market Intelligence', () => {
    const { state } = setup();
    state.lastUpdatedAt = state.corp.foundedAt + 30 * 24 * 3_600_000;
    const event = upcomingMarketEvents(state.galaxy.seed, state.lastUpdatedAt, state.corp.foundedAt, 6 * 3_600_000)[0];
    expect(event).toBeDefined();
    state.galaxy.visitedSystems = { [state.galaxy.currentSystemId]: true };
    expect(marketEventForecasts(state).some(forecast => forecast.id === event.id)).toBe(false);
    state.systems.factions.outposts[event.centerSystemId] = { id: 'outpost-x', systemId: event.centerSystemId, name: 'Watch Relay', builtAt: 0, level: 1, storageBonus: 0, tier: 1, damagedAt: null };
    const seen = marketEventForecasts(state).find(forecast => forecast.id === event.id);
    expect(seen?.exact).toBe(true);
    expect(seen?.watchedBy).toBe('Watch Relay');
    state.systems.factions.outposts[event.centerSystemId].damagedAt = 1;
    expect(marketEventForecasts(state).some(forecast => forecast.id === event.id)).toBe(false);
  });

  it('counts half of what posts cost toward net worth', () => {
    const { state, systemId } = setup('lowsec');
    expect(postNetWorth(state)).toBe(0);
    const relay = advancePost(state, systemId)!;
    expect(postNetWorth(relay)).toBeGreaterThanOrEqual((POST_TIERS[1].cost.credits ?? 0) / 2);
    expect(computeNetWorth(relay)).toBeGreaterThan(computeNetWorth(state) - (POST_TIERS[1].cost.credits ?? 0));
  });

  it('halves the raid chance for each fleet guarding a Dark space post', () => {
    const { state, systemId } = setup('nullsec');
    combat.rating = 0;
    expect(postRaidChance(state, systemId)).toBeCloseTo(POST_RAID_CHANCE_PER_HOUR);
    combat.rating = 500;
    expect(postRaidChance(state, systemId)).toBeCloseTo(POST_RAID_CHANCE_PER_HOUR / 2);
    combat.rating = 0;
    const low = setup('lowsec');
    expect(postRaidChance(low.state, low.systemId)).toBe(0);
  });

  it('counts outposts anchored before tiers existed as full Outposts', () => {
    const { state, systemId } = setup('lowsec');
    state.systems.factions.outposts[systemId] = { id: `outpost-${systemId}`, systemId, name: 'Old', builtAt: 0, level: 1, storageBonus: 0.5 };
    expect(postTier(state.systems.factions.outposts[systemId])).toBe(3);
    expect(planPost(state, systemId).action).toBeNull();
  });
});
