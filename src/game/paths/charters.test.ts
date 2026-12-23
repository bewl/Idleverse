import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import type { CharterPlan } from '@/types/paths.types';
import { afterHours, rankedCorp } from '@/game/paths/testing';
import { EMPTY_PLAN, charterInForce, eventRegions } from '@/game/paths/charter.rules';
import { CAPITAL_POINTS, CHARTER_POINTS, buyPoint, charterBlocker, charterOf, influenceIn, maxPoints, nameCapital, openCharter, planPoints, pointCost, setPlan } from '@/game/paths/charters';
import { leadersInRegion } from '@/game/paths/leaders';
import { regionMap, systemOf } from '@/game/paths/places';
import { pathsOf, withPaths } from '@/game/paths/ranks';
import { bindOre, boundUnits, refineBound, sellableUnits } from '@/game/paths/bound';
import { signalRules } from '@/game/paths/signal.rules';
import { factoryLines } from '@/game/systems/manufacturing/manufacturing.logic';
import { getLocalPrice, getMarketProfile, marketTradeValue, recordMarketTrade } from '@/game/systems/market/market.logic';
import { activeMarketEvents, marketEventById } from '@/game/systems/market/marketEvents';
import { getSystemBeltIds } from '@/game/galaxy/galaxy.gen';

const ALL = { mercenary: 5, explorer: 5, trader: 5, industrialist: 5 } as const;
const REGION = 0;

function chartered(points = 12, ranks: Parameters<typeof rankedCorp>[1] = ALL): GameState {
  const base = rankedCorp('trader', ranks);
  const systemId = regionMap(base.galaxy.seed).get(REGION)!.find(system => getSystemBeltIds(system).length > 0)!.id;
  const post = { id: 'post', systemId, name: 'Test Outpost', builtAt: 0, level: 3, storageBonus: 0, tier: 3 as const, damagedAt: null };
  const held: GameState = { ...base, resources: { ...base.resources, credits: 500_000_000 }, systems: { ...base.systems, factions: { ...base.systems.factions, outposts: { [systemId]: post } } } };
  let state = openCharter(withPaths(held, { influence: { [REGION]: 1000 } }), REGION)!;
  for (let i = 0; i < points; i++) state = buyPoint(state, REGION)!;
  return state;
}

const plan = (steps: Partial<CharterPlan['steps']>, quiet: CharterPlan['quiet'] = []): CharterPlan => ({ steps: { ...EMPTY_PLAN.steps, ...steps }, quiet });
const placesOf = (state: GameState) => regionMap(state.galaxy.seed).get(REGION)!;

describe('region charters', () => {
  it('need rank 5 in a path and a working Outpost', () => {
    expect(charterBlocker(rankedCorp('trader', { trader: 4 }), REGION)).toContain('rank 5');
    expect(charterBlocker(rankedCorp('trader', { trader: 5 }), REGION)).toContain('Outpost');
    expect(charterOf(chartered(0), REGION)!.points).toBe(0);
  });

  it('cost more influence and marks with every point, up to 12, or 16 for the Capital', () => {
    const state = chartered(12);
    const spent = Array.from({ length: 12 }, (_, i) => pointCost(i));
    expect(influenceIn(state, REGION)).toBe(1000 - spent.reduce((sum, cost) => sum + cost.influence, 0));
    expect(state.resources.credits).toBe(500_000_000 - spent.reduce((sum, cost) => sum + cost.credits, 0));
    expect(maxPoints(charterOf(state, REGION)!)).toBe(CHARTER_POINTS);
    expect(buyPoint(state, REGION)).toBeNull();
    const capital = nameCapital(state, REGION)!;
    expect(maxPoints(charterOf(capital, REGION)!)).toBe(CAPITAL_POINTS);
    expect(buyPoint(capital, REGION)).not.toBeNull();
    expect(nameCapital(chartered(1, { trader: 5 }), REGION)).toBeNull();
  });

  it('take new steps at once and steps back after a day', () => {
    const state = chartered(6);
    expect(setPlan(state, REGION, plan({ war: 5, port: 2 }))).toBeNull();
    const first = setPlan(state, REGION, plan({ war: 3 }))!;
    expect(charterOf(first, REGION)!.plan.steps.war).toBe(3);
    const moved = setPlan(first, REGION, plan({ port: 4 }, ['raids']))!;
    expect(charterOf(moved, REGION)!.plan.steps.war).toBe(3);
    const later = charterOf(afterHours(moved, 25, 600), REGION)!;
    expect([later.plan.steps.war, later.plan.steps.port, planPoints(later.plan), later.next]).toEqual([0, 4, 5, undefined]);
  });

  it('only open the branches of paths at rank 5, and pause while the Outpost is damaged', () => {
    const state = chartered(3, { trader: 5 });
    expect(setPlan(state, REGION, plan({ forge: 1 }))).toBeNull();
    const open = setPlan(state, REGION, plan({ port: 3 }))!;
    const { outposts } = open.systems.factions;
    const [id] = Object.keys(outposts);
    const hit = { ...open, systems: { ...open.systems, factions: { ...open.systems.factions, outposts: { [id]: { ...outposts[id], damagedAt: 1 } } } } };
    expect([!!charterInForce(open, REGION), !!charterInForce(hit, REGION)]).toEqual([true, false]);
  });
});

describe('charter steps', () => {
  it('raise pirates, signals, factory lines and market stock', () => {
    const plain = chartered(12);
    const system = placesOf(plain)[3].id;
    const rich = setPlan(plain, REGION, plan({ war: 3, survey: 3, port: 3, forge: 3 }))!;
    expect(leadersInRegion(rich, REGION).length).toBe(3);
    expect(signalRules(rich, system).hours).toBe(4);
    expect(factoryLines(rich).length).toBe(factoryLines(plain).length + 1);
    expect(getMarketProfile(rich, 'ferrite', system).normalStock).toBeCloseTo(getMarketProfile(plain, 'ferrite', system).normalStock * 1.4);
    expect(eventRegions(rich)).toEqual([REGION]);
    const { seed } = rich.galaxy;
    const events = activeMarketEvents(seed, rich.lastUpdatedAt, rich.corp.foundedAt, [REGION]).filter(event => event.id.startsWith('mev-region'));
    expect(events.length).toBeGreaterThan(0);
    expect(systemOf(seed, events[0].centerSystemId)!.regionIndex).toBe(REGION);
    expect(marketEventById(seed, events[0].id)).toEqual(events[0]);
  });

  it('One market gives a region one price and one stock', () => {
    const state = setPlan(chartered(5), REGION, plan({ port: 5 }))!;
    const [a, b] = placesOf(state).slice(4, 6).map(system => system.id);
    expect(getLocalPrice(state, 'ferrite', a)).toBe(getLocalPrice(state, 'ferrite', b));
    const sold = { ...state, galaxy: recordMarketTrade(state, 'ferrite', a, 200_000) };
    expect(getLocalPrice(sold, 'ferrite', b)).toBeLessThan(getLocalPrice(state, 'ferrite', b));
    expect(getLocalPrice(sold, 'ferrite', b)).toBe(getLocalPrice(sold, 'ferrite', a));
    expect(marketTradeValue(state, 'ferrite', a, 1000)).toBeLessThanOrEqual(marketTradeValue(state, 'ferrite', b, -1000));
  });

  it('Company region doubles its line and keeps its ore from being sold, through refining', () => {
    const state = setPlan(chartered(5), REGION, plan({ forge: 5 }))!;
    const [home, outpost] = factoryLines(state);
    expect(outpost.speed).toBeCloseTo(home.speed * 2);
    const fleetId = Object.keys(state.systems.fleet.fleets)[0];
    const there = { ...state, resources: { ...state.resources, ferrock: 300, ferrite: 0 }, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: { ...state.systems.fleet.fleets[fleetId], currentSystemId: outpost.systemId!, cargoHold: {} } } } } };
    const dug = bindOre(there, { [fleetId]: { ferrock: 200 } });
    expect([boundUnits(dug, 'ferrock'), sellableUnits(dug, 'ferrock')]).toEqual([200, 100]);
    const refined = refineBound({ ...dug, resources: { ...dug.resources, ferrock: 0, ferrite: 90 } }, 'ferrock', 300, { ferrite: 90 });
    expect(sellableUnits(refined, 'ferrite')).toBeCloseTo(30);
  });

  it('Dark sky blanks the region once a week but keeps HQ, posts and fleets charted', () => {
    const base = chartered(5);
    const visitedSystems = Object.fromEntries(placesOf(base).map(system => [system.id, true]));
    const state = setPlan({ ...base, galaxy: { ...base.galaxy, visitedSystems } }, REGION, plan({ survey: 5 }))!;
    const later = afterHours(state, 0.2);
    const left = placesOf(later).filter(system => later.galaxy.visitedSystems[system.id]).length;
    expect(left).toBeLessThan(6);
    expect(later.galaxy.visitedSystems[charterOf(later, REGION)!.systemId]).toBe(true);
    expect(pathsOf(later).darkWiped?.[REGION]).toBeDefined();
  });
});
