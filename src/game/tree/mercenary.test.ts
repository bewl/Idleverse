import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NpcGroupDef } from '@/types/combat.types';
import type { GameState, PlayerFleet } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { MERCENARY_KEYS } from '@/game/tree/mercenary.keys';
import { treeKeyDef, type TreeKey } from '@/game/tree/keys';

const fake = vi.hoisted(() => ({ amounts: {} as Record<string, number> }));
vi.mock('@/game/tree/nodes', async importOriginal => ({ ...await importOriginal<object>(), treeNodes: () => Object.entries(fake.amounts).map(([key, amount], id) => ({ id, effects: { [key]: amount } })) }));

import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { contractOffers } from '@/game/paths/contracts';
import { leadersInRegion } from '@/game/paths/leaders';
import { escortPay } from '@/game/paths/pairs';
import { baseSystemId, systemOf, systemsWithin } from '@/game/paths/places';
import { countWork } from '@/game/paths/paths.tick';
import { pathCount, pathsOf, withPaths } from '@/game/paths/ranks';
import { REBUILD_HOURS, assaultHours, assaultRound, strongholdIn, strongholdWorth, tickStrongholds } from '@/game/paths/strongholds';
import { afterHours, firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { computeFleetCombatRating, fleetReadyToFightAt, getAliveNpcGroupsInSystem, patrolTargetFor, resolveCombat, resolveHoldAmbushes, systemAmbushChance, tickCombat } from '@/game/systems/combat/combat.logic';
import { getFleetTransitWarpMultiplier } from '@/game/systems/fleet/fleet.logic';
import { tickFleet } from '@/game/systems/fleet/fleet.tick';
import { bestPatrolStop, patrolReach } from '@/game/systems/fleet/roaming.logic';
import { calculateSellValue } from '@/game/systems/market/market.logic';
import { patrolBounty } from '@/game/tree/mercenaryRules';

const HOUR = 3_600_000;
const NOW = 2800 * 7 * 24 * HOUR + HOUR;
const founded = withCruisers(rankedCorp('mercenary', { mercenary: 4, trader: 3 }), 8);
const corp: GameState = { ...founded, lastUpdatedAt: NOW, corp: { ...founded.corp, foundedAt: NOW } };
const FLEET = firstFleet(corp);
const GALAXY = generateGalaxy(corp.galaxy.seed);
const HOME = baseSystemId(corp);
const region = systemOf(corp.galaxy.seed, HOME)!.regionIndex;
const lawless = systemsWithin(corp.galaxy.seed, HOME, 30).filter(system => system.security !== 'highsec');
const near = (security: SystemSecurity) => lawless.find(system => system.security === security)!.id;

function put(state: GameState, patch: Partial<PlayerFleet>): GameState {
  const { fleets } = state.systems.fleet;
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...fleets, [FLEET]: { ...fleets[FLEET], ...patch } } } } };
}
function crewed(state: GameState, count: number): GameState {
  const { shipIds, wings } = state.systems.fleet.fleets[FLEET];
  const kept = shipIds.slice(-count);
  return put(state, { shipIds: kept, wings: (wings ?? []).map(wing => ({ ...wing, shipIds: wing.shipIds.filter(id => kept.includes(id)) })) });
}
function hurt(state: GameState, damage: number): GameState {
  const ships = Object.fromEntries(Object.entries(state.systems.fleet.ships).map(([id, ship]) => [id, { ...ship, hullDamage: damage }]));
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } };
}
const fleetOf = (state: GameState) => state.systems.fleet.fleets[FLEET];
const patrolling = (state: GameState, systemId = near('lowsec')) => put(state, { currentSystemId: systemId, fleetOrder: null, lastFightAt: NOW, combatOrder: { type: 'patrol', lastCombatAt: NOW, anchorSystemId: systemId } });
const rating = (state: GameState) => computeFleetCombatRating(state, FLEET);
const bounties = (state: GameState, fits: (group: NpcGroupDef, systemId: string) => boolean = () => true) => [...lawless.slice(0, 60), lawless.find(system => system.security === 'nullsec')!].reduce((sum, system) => sum + getAliveNpcGroupsInSystem(state, system.id, NOW).filter(group => group.id.startsWith('npc-') && fits(group, system.id)).reduce((all, group) => all + group.bounty, 0), 0);
const group = (strength = 60): NpcGroupDef => ({ ...getAliveNpcGroupsInSystem(corp, near('nullsec'), NOW)[0], strength, bounty: strength * 200 });
const paid = (state: GameState, strength = 60, against = 100) => patrolBounty(state, fleetOf(state), group(strength), against);
const wait = (state: GameState) => fleetReadyToFightAt(fleetOf(patrolling(state)), state) - NOW;
const flying = (state: GameState) => getFleetTransitWarpMultiplier(state, fleetOf(state).shipIds, fleetOf(state));
const leaders = (state: GameState) => leadersInRegion(state, region);
const carried = (state: GameState) => leaders(state)[0].lootTable.reduce((sum, entry) => sum + entry.maxQty, 0);
const guards = (state: GameState) => contractOffers(state).filter(offer => offer.kind === 'protect');
const hold = (state: GameState) => strongholdIn(state, region)!;
const FIGHTS = Array.from({ length: 300 }, (_, i) => NOW + i * 60_000);
const drops = (read: (goods: Record<string, number>) => number) => (state: GameState) => FIGHTS.reduce((sum, at) => sum + read(resolveCombat(state, FLEET, group(40), at).lootGained), 0);
const kinds = (goods: Record<string, number>) => Object.keys(goods).filter(id => id !== 'morphite' && id !== 'ship-frigate').length;
const units = (goods: Record<string, number>) => Object.entries(goods).filter(([id]) => id !== 'morphite' && id !== 'ship-frigate').reduce((sum, [, amount]) => sum + amount, 0);
const fought = (state: GameState, at: number) => tickCombat(put(patrolling(state), { lastFightAt: 0, combatOrder: { type: 'patrol', lastCombatAt: 0 } }), 1, at).newState;
const repaired = (state: GameState, damage: number) => damage - tickFleet(put(hurt(state, damage), { combatOrder: { type: 'assault', lastCombatAt: 0, resting: true, targetGroupId: 'hold-x' } }), 60).newFleetState.ships[fleetOf(state).shipIds[0]].hullDamage;
const besieging = (state: GameState, damage = 0): GameState => {
  const target = hold(state);
  return put(hurt(state, damage), { currentSystemId: target.systemId, fleetOrder: null, combatOrder: { type: 'assault', targetGroupId: target.id, lastCombatAt: 0 } });
};
const lastRound = (state: GameState): GameState => {
  const target = hold(state);
  return tickStrongholds(withPaths(besieging(state), { strongholds: { [target.id]: { systemId: target.systemId, strength: target.strength, stage: target.stages.length - 1, damage: target.stages[target.stages.length - 1].health - 1 } } }), NOW).state;
};

type Probe = [amount: number, way: 'up' | 'down', read: (state: GameState) => number];
const PROBES: Partial<Record<TreeKey, Probe>> = {
  bounty: [0.1, 'up', bounties],
  bountyStrong: [0.1, 'up', state => bounties(state, one => one.strength >= 100)],
  bountyHome: [0.1, 'up', state => bounties(state, (_, systemId) => systemId === lawless[0].id)],
  bountyNull: [0.1, 'up', state => bounties(state, (_, systemId) => systemId === near('nullsec'))],
  bountySmall: [0.1, 'up', state => paid(crewed(state, 3))],
  bountyHurt: [0.1, 'up', state => paid(hurt(state, 25))],
  bountyUnderdog: [0.1, 'up', state => paid(state, 110)],
  bountyStreak: [0.01, 'up', state => paid(put(state, { winStreak: 5 }))],
  bountyAmbush: [0.5, 'up', state => {
    const ships = Object.values(state.systems.fleet.ships).filter(ship => fleetOf(state).shipIds.includes(ship.id));
    return resolveHoldAmbushes(state, FLEET, lawless.slice(0, 40).map(system => system.id), { ferrite: 1e9 }, () => ships, 'probe', NOW).reports.reduce((sum, report) => sum + report.bountyEarned, 0);
  }],
  regroup: [0.2, 'down', wait],
  regroupSmall: [0.2, 'down', state => wait(crewed(state, 3))],
  regroupHome: [0.2, 'down', wait],
  chase: [0.2, 'up', state => FIGHTS.slice(0, 60).filter(at => fleetOf(fought(state, at)).lastFightAt! < at).length],
  respawn: [0.3, 'down', state => Object.values(fought(state, NOW).galaxy.npcGroupStates)[0].respawnAt],
  moreGroups: [1, 'up', state => getAliveNpcGroupsInSystem(state, near('lowsec'), NOW).length],
  patrolReach: [2, 'up', state => {
    const anchors = systemsWithin(corp.galaxy.seed, HOME, 8);
    return anchors.reduce((sum, system) => { const stop = bestPatrolStop(corp, GALAXY, fleetOf(corp), system.id, patrolReach(state), NOW); return sum + (stop ? stop.target.bounty / (1 + stop.hops) : 0); }, 0);
  }],
  speedPatrol: [0.2, 'up', state => flying(patrolling(state))],
  leaderBounty: [0.2, 'up', state => leaders(state)[0].bounty],
  leaderCount: [1, 'up', state => leaders(state).length],
  leaderWeak: [0.2, 'down', state => leaders(state)[0].strength],
  leaderLoot: [1, 'up', carried],
  leaderMorphite: [2, 'up', carried],
  speedHunt: [0.2, 'up', state => flying(put(state, { combatOrder: { type: 'raid', targetGroupId: 'lead-1-x', lastCombatAt: 0 } }))],
  renown: [0.05, 'up', state => bounties({ ...state, galaxy: { ...state.galaxy, npcGroupStates: { 'lead-1-a': { respawnAt: NOW + HOUR }, 'lead-1-b': { respawnAt: NOW - HOUR } } } })],
  guardPay: [0.2, 'up', state => guards(state)[0].payPerHour!],
  guardBonus: [1, 'up', state => guards(state)[0].bonus!],
  guardShort: [0.5, 'down', state => guards(state)[0].guardHours!],
  guardRating: [0.2, 'down', state => guards(state)[0].minRating!],
  guardOffers: [1, 'up', state => guards(state).length],
  bountyGuard: [0.2, 'up', state => paid(withPaths(state, { contracts: [{ ...guards(corp)[0], fleetId: FLEET, takenAt: NOW }] }))],
  escortPay: [0.2, 'up', state => escortPay(state, 100, 4)],
  holdPay: [0.2, 'up', state => strongholdWorth(hold(state), state)],
  holdLoot: [1, 'up', state => lastRound(state).resources.morphite],
  holdAgain: [1, 'up', state => {
    const done = lastRound(state);
    const later = NOW + REBUILD_HOURS * HOUR;
    return later < hold(state).leavesAt && !strongholdIn(done, region, later)!.taken ? 1 : 0;
  }],
  siege: [0.2, 'down', state => assaultHours(hold(state), 200, state)],
  siegeHull: [0.2, 'down', state => assaultRound(200, hold(state).stages[0], state).hullDamage],
  siegeSpoils: [100, 'up', state => tickStrongholds(besieging(state), NOW).state.resources.credits],
  siegeRest: [10, 'up', state => fleetOf(tickStrongholds(besieging(state, 55), NOW).state).combatOrder?.resting ? 0 : 1],
  siegeRepair: [0.5, 'up', state => repaired(state, 40)],
  dare: [0.3, 'up', state => lawless.slice(0, 200).reduce((sum, system) => sum + (patrolTargetFor(crewed(state, 2), FLEET, system.id, NOW)?.strength ?? 0), 0)],
  fightDamage: [0.5, 'down', state => resolveCombat(state, FLEET, group(), NOW).avgHullDamage],
  ratingDamaged: [0.5, 'up', state => rating(hurt(state, 40))],
  ratingHurt: [0.2, 'up', state => rating(hurt(state, 25))],
  ratingSmall: [0.2, 'up', state => rating(crewed(state, 3))],
  ratingSolo: [0.2, 'up', state => rating(crewed(state, 1))],
  ratingMany: [0.2, 'up', rating],
  scars: [1, 'down', state => repaired(state, 25)],
  spoils: [0.3, 'up', drops(kinds)],
  spoilsSize: [0.3, 'up', drops(units)],
  fightMorphite: [0.3, 'up', drops(goods => goods.morphite ?? 0)],
  noSpoils: [1, 'down', drops(units)],
  prize: [0.3, 'up', drops(goods => goods['ship-frigate'] ?? 0)],
  fence: [0.1, 'up', state => calculateSellValue(state, 'ferrite', 1000)],
};

function skilled(state: GameState, amounts: Partial<Record<TreeKey, number>>): GameState {
  fake.amounts = amounts as Record<string, number>;
  return withPaths(state, { trees: { mercenary: { start: 0, nodes: Object.keys(amounts).map((_, id) => id), xp: 0 } } });
}

describe('every Mercenary effect', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('has a probe here', () => {
    expect((Object.keys(MERCENARY_KEYS) as TreeKey[]).filter(key => !PROBES[key] && !treeKeyDef(key).modifiers)).toEqual([]);
  });

  it.each(Object.entries(PROBES) as Array<[TreeKey, Probe]>)('%s changes the game', (key, [amount, way, read]) => {
    const before = read(corp);
    const after = read(skilled(corp, { [key]: amount }));
    if (way === 'up') expect(after).toBeGreaterThan(before);
    else expect(after).toBeLessThan(before);
  });
});

describe('the price of Mercenary cornerstones', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('is paid in bounty, strength or danger', () => {
    const pays = (amounts: Partial<Record<TreeKey, number>>, read: (state: GameState) => number) => read(skilled(corp, amounts)) - read(corp);
    expect(pays({ moreGroups: 1, bounty: -0.08 }, state => getAliveNpcGroupsInSystem(state, near('lowsec'), NOW)[0].bounty)).toBeLessThan(0);
    expect(pays({ ambush: -1 }, state => systemAmbushChance(state, near('lowsec'), NOW))).toBeGreaterThan(0);
    expect(pays({ bountyNull: 0.6, bounty: -0.15 }, state => bounties(state, (_, systemId) => systemId === near('lowsec')))).toBeLessThan(0);
    expect(pays({ leaderWeak: -0.5 }, state => leaders(state)[0].strength)).toBeGreaterThan(0);
    expect(pays({ guardRating: -0.4 }, state => guards(state)[0].minRating!)).toBeGreaterThan(0);
    expect(pays({ holdAgain: 1, holdPay: -0.3 }, state => strongholdWorth(hold(state), state))).toBeLessThan(0);
    expect(pays({ siege: 1, siegeHull: -1 }, state => assaultRound(200, hold(state).stages[0], state).hullDamage)).toBeGreaterThan(0);
    expect(pays({ fightDamage: -2 }, state => resolveCombat(state, FLEET, group(), NOW).avgHullDamage)).toBeGreaterThan(0);
    expect(pays({ ratingSolo: 1.5, ratingMany: -0.25 }, rating)).toBeLessThan(0);
  });

  it('takes every kind of goods away from a corporation that wants only cash', () => {
    expect(drops(goods => Object.keys(goods).length)(skilled(corp, { noSpoils: 1, spoils: 1, spoilsSize: 1, fightMorphite: 0.5, prize: 0.5 }))).toBe(0);
  });
});

describe('small print of Mercenary rules', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('pays a short contract the same in all', () => {
    const [usual] = guards(corp);
    const [short] = guards(skilled(corp, { guardShort: 0.5 }));
    expect(short.guardHours! * short.payPerHour!).toBeCloseTo(usual.guardHours! * usual.payPerHour!, -1);
    expect(short.bonus).toBe(usual.bonus);
  });

  it('leaves out bounties that need something the fleet is not', () => {
    const bold = skilled(corp, { bountySmall: 1, bountyHurt: 1, bountyUnderdog: 1, bountyGuard: 1 });
    expect(paid(bold)).toBe(paid(corp));
  });

  it('counts wins in a row, and starts again after a defeat', () => {
    const keen = skilled(corp, { bountyStreak: 0.01 });
    expect(fleetOf(fought(keen, NOW)).winStreak).toBe(1);
    const beaten = tickCombat({ ...put(patrolling(hurt(crewed(keen, 1), 75)), { lastFightAt: 0, winStreak: 9, combatOrder: { type: 'raid', lastCombatAt: 0 }, currentSystemId: near('nullsec') }) }, 1, NOW).newState;
    expect(fleetOf(beaten).winStreak).toBe(0);
    expect(fleetOf(fought(corp, NOW)).winStreak).toBeUndefined();
  });

  it('keeps a taken stronghold taken for a corporation without the skill', () => {
    const done = lastRound(corp);
    expect(strongholdIn(done, region, NOW + REBUILD_HOURS * HOUR)!.taken).toBe(true);
    expect(Object.values(pathsOf(done).strongholds!)[0].takenAt).toBeUndefined();
  });

  it('teaches more from strong pirates than from weak ones, and less once a corporation has won hundreds of fights', () => {
    const won = (state: GameState, strength: number): GameState => ({ ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, combatLog: [{ id: `combat-x-${strength}`, timestamp: NOW, fleetId: FLEET, fleetName: '', systemId: HOME, systemName: '', npcName: '', victory: true, bountyEarned: 0, lootGained: {}, avgHullDamage: 0, strength }] } } });
    const learned = (state: GameState, strength: number) => pathCount(countWork(state, won(state, strength), 0), 'fightLessons') - pathCount(state, 'fightLessons');
    expect(learned(corp, 200)).toBeGreaterThan(2 * learned(corp, 40));
    const seasoned = withPaths(corp, { counts: { ...pathsOf(corp).counts, fightsWon: 4000 } });
    expect(learned(seasoned, 200)).toBe(Math.round((14 + 200 * 0.34) * (750 / 4000) ** 1.5));
  });

  it('leaves patrols running for hours with every rule changed at once', () => {
    const wild = skilled(corp, { dare: 0.3, regroup: 0.6, chase: 0.5, moreGroups: 1, scars: 1, fightDamage: -2, bountyStreak: 0.02, patrolReach: 3 });
    const later = afterHours(patrolling(wild), 6, 120);
    expect(pathCount(later, 'fightsWon')).toBeGreaterThan(pathCount(wild, 'fightsWon') + 20);
  });
});
