import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Anomaly, AnomalyType, GameState, PlayerFleet } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { EXPLORER_KEYS } from '@/game/tree/explorer.keys';
import { treeKeyDef, type TreeKey } from '@/game/tree/keys';

const fake = vi.hoisted(() => ({ amounts: {} as Record<string, number> }));
vi.mock('@/game/tree/nodes', async importOriginal => ({ ...await importOriginal<object>(), treeNodes: () => Object.entries(fake.amounts).map(([key, amount], id) => ({ id, effects: { [key]: amount } })) }));

import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { generateAnomalies, signalPool } from '@/game/galaxy/anomaly.gen';
import { jumpCounts, jumpGraph } from '@/game/galaxy/jumpGraph';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { calcFleetLegDuration } from '@/game/galaxy/travel.logic';
import { chainLootScale, chainPay, followChains, maxChains, openChains } from '@/game/paths/chains';
import { keptSignals, nearestUncharted, starCharts } from '@/game/paths/charts';
import { callBack, expeditionLegs, expeditionStrength, forecastExpedition, maxDepth, maxSupplies, openExpeditions, startExpedition, supplyPrice, turnBackAt } from '@/game/paths/expeditions';
import { claimTerms, claimsOf } from '@/game/paths/pairs';
import { baseSystemId, hopsFrom, systemsWithin } from '@/game/paths/places';
import { withPaths } from '@/game/paths/ranks';
import { signalRules } from '@/game/paths/signal.rules';
import { afterHours, firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { ambushCargoLoss, systemAmbushChance } from '@/game/systems/combat/combat.logic';
import { getFleetScanStrength, tickExploration } from '@/game/systems/fleet/exploration.logic';
import { computeFleetJumpRange, getFleetTransitWarpMultiplier } from '@/game/systems/fleet/fleet.logic';
import { tickFleet } from '@/game/systems/fleet/fleet.tick';
import { nextSurveyStop } from '@/game/systems/fleet/roaming.logic';
import { canWorkSite, isSiteWaiting, signalCycle, siteGuardian, siteLoot, workSite } from '@/game/systems/fleet/sites.logic';

const HOUR = 3_600_000;
const strong = withCruisers(rankedCorp('explorer', { explorer: 5, industrialist: 3 }), 8);
const galaxy = generateGalaxy(strong.galaxy.seed);
const FLEET = firstFleet(strong);
const NOW = strong.lastUpdatedAt;

function put(state: GameState, patch: Partial<PlayerFleet>): GameState {
  const { fleets } = state.systems.fleet;
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...fleets, [FLEET]: { ...fleets[FLEET], ...patch } } } } };
}
function crewed(state: GameState, count: number): GameState {
  const { shipIds, wings } = state.systems.fleet.fleets[FLEET];
  const kept = shipIds.slice(0, count);
  return put(state, { shipIds: kept, wings: (wings ?? []).map(wing => ({ ...wing, shipIds: wing.shipIds.filter(id => kept.includes(id)) })) });
}
function hurt(state: GameState, damage: number): GameState {
  const ships = Object.fromEntries(Object.entries(state.systems.fleet.ships).map(([id, ship]) => [id, { ...ship, hullDamage: damage }]));
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } };
}
const near = (security: SystemSecurity): StarSystem => systemsWithin(strong.galaxy.seed, baseSystemId(strong), 30).find(system => system.security === security)!;
const PLACE: Record<SystemSecurity, StarSystem> = { highsec: near('highsec'), lowsec: near('lowsec'), nullsec: near('nullsec') };
const fleetOf = (state: GameState) => state.systems.fleet.fleets[FLEET];

function site(type: AnomalyType, security: SystemSecurity = 'lowsec', patch: Partial<Anomaly> = {}): Anomaly {
  return { id: `test-${type}-${security}`, systemId: PLACE[security].id, type, name: 'Test', signatureRadius: 20, scanProgress: 100, revealed: true, depleted: false, bonusExpiresAt: null, linkedSystemId: null, massRemaining: null, expiresAt: null, ...patch };
}
function at(state: GameState, anomaly: Anomaly): GameState {
  const here = put(state, { currentSystemId: anomaly.systemId, isScanning: true });
  return {
    ...here, unlocks: { ...here.unlocks, 'loot-data-sites': true, 'loot-relic-sites': true, 'system-exploration': true },
    galaxy: { ...here.galaxy, anomalies: { ...here.galaxy.anomalies, [anomaly.systemId]: [anomaly] }, signalCycles: { ...here.galaxy.signalCycles, [anomaly.systemId]: signalCycle(NOW) } },
  };
}
const total = (goods: Record<string, number>) => Object.values(goods).reduce((sum, units) => sum + units, 0);
const loot = (type: AnomalyType, security: SystemSecurity = 'lowsec', id?: string) => (state: GameState) => total(siteLoot(state, fleetOf(state), site(type, security, { lootScale: 10, ...(id ? { id } : {}) }), security).goods);
const worked = (state: GameState, anomaly: Anomaly) => workSite(at(state, anomaly), FLEET, anomaly.id, NOW)!;
const progress = (type: AnomalyType) => (state: GameState) => tickExploration(at(state, site(type, 'lowsec', { revealed: false, scanProgress: 0, signatureRadius: 90 })), 1).updatedAnomalies[PLACE.lowsec.id][0].scanProgress;
const odds = (type: AnomalyType, security: SystemSecurity) => (state: GameState) => signalPool(security, signalRules(state, PLACE[security].id)).find(entry => entry.type === type)?.odds ?? 0;
const rolled = (security: SystemSecurity) => (state: GameState) => {
  let found = 0;
  for (let day = 0; day < 40; day++) found += generateAnomalies(PLACE[security].id, security, day, galaxy.map(system => system.id), NOW, signalRules(state, PLACE[security].id)).length;
  return found;
};
const door = (read: (anomaly: Anomaly) => number) => (state: GameState) => {
  let sum = 0;
  let count = 0;
  for (let day = 0; day < 200; day++) for (const found of generateAnomalies(PLACE.nullsec.id, 'nullsec', day, galaxy.map(system => system.id), NOW, signalRules(state, PLACE.nullsec.id))) {
    if (found.type !== 'wormhole') continue;
    sum += read(found);
    count++;
  }
  return sum / count;
};
const trip = (depth: number, supplies = 0) => (state: GameState) => forecastExpedition(state, fleetOf(state), depth, supplies);
const chartAll = (state: GameState): GameState => ({ ...state, galaxy: { ...state.galaxy, visitedSystems: Object.fromEntries(galaxy.map(system => [system.id, true])) } });
const leg = (to: StarSystem) => (state: GameState) => {
  const from = galaxy.filter(system => system.id !== to.id).sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y));
  return calcFleetLegDuration(state, from[8], to, 1);
};
const flying = (state: GameState) => getFleetTransitWarpMultiplier(state, fleetOf(state).shipIds, fleetOf(state));
const work = Array.from({ length: 300 }, (_, i) => ({ id: `site-${i}`, systemId: baseSystemId(strong) }));
const chains = (state: GameState) => openChains(followChains(state, work, NOW).state);
const repaired = (activity: 'idle' | 'transport') => (state: GameState) => {
  const damaged = hurt(state, 50);
  const ships = Object.fromEntries(Object.entries(damaged.systems.fleet.ships).map(([id, ship]) => [id, { ...ship, activity }]));
  const s = put({ ...damaged, systems: { ...damaged.systems, fleet: { ...damaged.systems.fleet, ships } } }, { wings: [] });
  return 50 - tickFleet(s, 60).newFleetState.ships[fleetOf(s).shipIds[0]].hullDamage;
};
const surveyed = (state: GameState) => {
  const home = baseSystemId(strong);
  const range = Math.max(fleetOf(state).maxJumpRangeLY, computeFleetJumpRange(state, fleetOf(state).shipIds));
  const cycles = Object.fromEntries([...jumpCounts(jumpGraph(galaxy, lyToUnits(range)), home)].filter(([, hops]) => hops <= 3).map(([id]) => [id, signalCycle(NOW)]));
  const s = put(at(state, site('data-site', 'highsec')), { currentSystemId: home, surveyAnchorId: home });
  return nextSurveyStop(chartAll({ ...s, galaxy: { ...s.galaxy, signalCycles: cycles } }), galaxy, fleetOf(s), NOW) ? 1 : 0;
};
const guardedRelic = site('relic-site');
const away = (state: GameState) => {
  const home = fleetOf(state).currentSystemId;
  const hole = { ...site('wormhole'), id: 'hole', systemId: home, massRemaining: 10 };
  return startExpedition({ ...state, galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [home]: [hole] } } }, FLEET, home, 5, 0)!;
};
const pirates = galaxy.filter(system => system.security === 'nullsec').map(system => system.id);

type Probe = [amount: number, way: 'up' | 'down', read: (state: GameState) => number];
const PROBES: Partial<Record<TreeKey, Probe>> = {
  scanOre: [0.5, 'up', progress('ore-pocket')], scanData: [0.5, 'up', progress('data-site')], scanRelic: [0.5, 'up', progress('relic-site')],
  scanCombat: [0.5, 'up', progress('combat-site')], scanWormhole: [0.5, 'up', progress('wormhole')],
  scanSolo: [0.5, 'up', state => getFleetScanStrength(state, fleetOf(crewed(state, 1)))],
  scanSmall: [0.5, 'up', state => getFleetScanStrength(state, fleetOf(crewed(state, 3)))],
  scanMany: [0.5, 'up', state => getFleetScanStrength(state, fleetOf(state))],
  signals: [0.5, 'up', rolled('highsec')], signalsHigh: [0.5, 'up', rolled('highsec')], signalsLow: [0.5, 'up', rolled('lowsec')], signalsNull: [0.5, 'up', rolled('nullsec')],
  turnOre: [0.5, 'up', odds('ore-pocket', 'highsec')], turnData: [0.5, 'up', odds('data-site', 'lowsec')], turnRelic: [0.5, 'up', odds('relic-site', 'nullsec')],
  turnCombat: [0.5, 'up', odds('combat-site', 'lowsec')], turnWormhole: [0.5, 'up', odds('wormhole', 'nullsec')], doorsLow: [0.5, 'up', odds('wormhole', 'lowsec')],
  surveyReach: [2, 'up', surveyed],
  known: [1, 'up', state => progress('data-site')(chartAll(state))],
  loot: [0.5, 'up', loot('data-site')], lootOre: [0.5, 'up', loot('ore-pocket')], lootData: [0.5, 'up', loot('data-site')], lootRelic: [0.5, 'up', loot('relic-site')], lootNull: [0.5, 'up', loot('data-site', 'nullsec')],
  lootSolo: [0.5, 'up', state => loot('data-site')(crewed(state, 1))], lootSmall: [0.5, 'up', state => loot('data-site')(crewed(state, 3))],
  lootHurt: [0.5, 'up', state => loot('data-site')(hurt(state, 25))], lootFresh: [0.5, 'up', loot('data-site')],
  core: [1, 'up', loot('data-site')],
  relicIsk: [0.5, 'up', state => siteLoot(state, fleetOf(state), site('relic-site', 'nullsec'), 'nullsec').credits],
  news: [1000, 'up', state => siteLoot(state, fleetOf(state), site('ore-pocket', 'nullsec'), 'nullsec').credits],
  openBook: [1.4, 'up', state => siteLoot(state, fleetOf(state), site('data-site'), 'lowsec').credits],
  motherlode: [1, 'up', state => claimsOf(worked(state, site('ore-pocket', 'highsec'))).length],
  guard: [0.3, 'down', state => siteGuardian(site('combat-site'), 'lowsec', state).strength],
  margin: [0.15, 'up', state => {
    const anomaly = site('combat-site', 'nullsec');
    let wins = 0;
    for (let i = 0; i < 400; i++) if (canWorkSite(state, fleetOf(state), { ...anomaly, id: `m-${i}` })) wins++;
    for (let ships = 1; ships < 9; ships++) for (let i = 0; i < 100; i++) if (canWorkSite(crewed(state, ships), fleetOf(state), { ...anomaly, id: `n-${i}` })) wins++;
    return wins;
  }],
  siteDamage: [0.5, 'down', state => total(Object.fromEntries(Object.values(worked(state, site('combat-site')).systems.fleet.ships).map(ship => [ship.id, ship.hullDamage])))],
  combatRepair: [10, 'down', state => total(Object.fromEntries(Object.values(worked(hurt(state, 40), site('combat-site')).systems.fleet.ships).map(ship => [ship.id, ship.hullDamage])))],
  lootCombat: [0.5, 'up', state => siteGuardian(site('combat-site'), 'lowsec', state).bounty],
  retry: [0.5, 'down', state => isSiteWaiting(state, site('combat-site', 'lowsec', { attemptedAt: NOW - 0.7 * HOUR }), NOW) ? 1 : 0],
  wake: [1, 'up', state => worked(state, site('combat-site')).galaxy.anomalies[PLACE.lowsec.id].filter(entry => entry.woken && !entry.depleted).length],
  guardRelics: [1, 'up', state => worked(state, guardedRelic).systems.fleet.combatLog.length],
  ghost: [1, 'down', state => pirates.reduce((sum, id) => sum + systemAmbushChance(state, id, NOW), 0)],
  ambush: [0.5, 'down', state => pirates.reduce((sum, id) => sum + systemAmbushChance(state, id, NOW), 0)],
  cargoLoss: [0.5, 'down', ambushCargoLoss],
  chainChance: [0.9, 'up', state => {
    let started = 0;
    for (const entry of work) started += openChains(followChains(state, [entry], NOW).state).length;
    return started;
  }],
  chainLoot: [0.5, 'up', state => chainLootScale(state, 1, 3)], chainPay: [0.5, 'up', state => chainPay(state, 'lowsec')], chainMax: [1, 'up', maxChains],
  chainLong: [1, 'up', state => chains(state)[0].steps],
  chainNear: [3, 'down', state => {
    const hops = hopsFrom(strong.galaxy.seed, baseSystemId(strong));
    let far = 0;
    for (const entry of work) for (const chain of openChains(followChains(state, [entry], NOW).state)) far = Math.max(far, hops.get(chain.systemId) ?? 0);
    return far;
  }],
  chartPrice: [0.5, 'up', state => starCharts(state)[0].price],
  chartNear: [1, 'up', state => nearestUncharted({ ...state, galaxy: { ...state.galaxy, visitedSystems: {} } }, [baseSystemId(strong)]).length],
  keptSignals: [1, 'up', keptSignals],
  tripDamage: [0.3, 'down', state => trip(3)(state).damage], tripDamageFirst: [0.3, 'down', state => trip(1)(state).damage], tripDamageDeep: [0.3, 'down', state => trip(3)(state).damage],
  tripDamageHurt: [0.3, 'down', state => trip(1)(hurt(state, 45)).damage], damageCap: [0.6, 'down', state => trip(5)(hurt(crewed(state, 2), 50)).damage],
  tripLoot: [0.3, 'up', state => trip(3)(state).isk], tripLootDeep: [0.3, 'up', state => trip(3)(state).isk], tripLootLast: [0.3, 'up', state => trip(2)(state).isk],
  tripSmall: [0.3, 'up', state => trip(1)(crewed(state, 3)).isk], tripStreak: [0.3, 'up', state => trip(2)(state).isk], tripIsk: [0.3, 'up', state => trip(1)(state).isk],
  tripCores: [0.3, 'up', state => trip(1)(state).datacores], tripMorphite: [0.3, 'up', state => trip(3)(state).morphite],
  tripSearch: [0.5, 'up', state => trip(2)(crewed(state, 1)).isk], tripStrength: [0.3, 'up', state => expeditionStrength(state, fleetOf(state))],
  tripRepair: [5, 'down', state => trip(3)(state).damage], tripTime: [0.3, 'down', state => trip(2)(state).hours], tripBack: [0.3, 'down', state => expeditionLegs(state, 2).back],
  tripDepth: [1, 'up', maxDepth], tripSkip: [2, 'down', state => trip(3)(state).damage], turnBack: [10, 'up', state => turnBackAt(state) ?? 100],
  noTurnBack: [1, 'up', state => turnBackAt(state) ?? 1000], noCall: [1, 'down', state => callBack(away(state), openExpeditions(away(state))[0].id) ? 1 : 0],
  supplyCost: [0.3, 'down', supplyPrice], supplyCut: [0.5, 'down', state => trip(2, 2)(state).damage], supplyLoot: [0.5, 'up', state => trip(2, 2)(state).isk], supplyMax: [1, 'up', maxSupplies],
  doorLife: [1, 'up', door(found => found.expiresAt! - NOW)], doorMass: [1, 'up', door(found => found.massRemaining!)],
  speedScan: [0.3, 'up', state => flying(put(state, { isScanning: true }))], speedSmall: [0.3, 'up', state => flying(crewed(state, 3))], speedEmpty: [0.3, 'up', state => flying(put(state, { cargoHold: {}, wings: [] }))],
  speedNull: [0.3, 'down', leg(PLACE.nullsec)], align: [0.3, 'down', state => calcFleetLegDuration(state, galaxy[0], { ...galaxy[0], id: 'next' }, 1)],
  repair: [0.5, 'up', repaired('idle')], repairFly: [0.5, 'up', repaired('transport')],
  claimRich: [0.3, 'up', state => claimTerms(state).richness], claimDays: [0.3, 'up', state => claimTerms(state).days], claimCost: [0.3, 'down', state => claimTerms(state).cost], claimMax: [1, 'up', state => claimTerms(state).most],
};
const WITH_RULE: Partial<Record<TreeKey, [with_: Partial<Record<TreeKey, number>>, read: (state: GameState) => number]>> = {
  knownPrice: [{ known: 1 }, state => loot('data-site')(chartAll(state))],
};

function skilled(state: GameState, amounts: Partial<Record<TreeKey, number>>): GameState {
  fake.amounts = amounts as Record<string, number>;
  return withPaths(state, { trees: { explorer: { start: 0, nodes: Object.keys(amounts).map((_, id) => id), xp: 0 } } });
}

describe('every Explorer effect', () => {
  beforeEach(() => { fake.amounts = {}; });

  it('has a probe here, or adds to a shared bonus, or only names the price of another', () => {
    const missing = (Object.keys(EXPLORER_KEYS) as TreeKey[]).filter(key => !PROBES[key] && !WITH_RULE[key] && !treeKeyDef(key).modifiers && !key.endsWith('Price'));
    expect(missing).toEqual([]);
  });

  it.each(Object.entries(PROBES) as Array<[TreeKey, Probe]>)('%s changes the game', (key, [amount, way, read]) => {
    const before = read(strong);
    const after = read(skilled(strong, { [key]: amount }));
    if (way === 'up') expect(after).toBeGreaterThan(before);
    else expect(after).toBeLessThan(before);
  });

  it('takes the price where one is named', () => {
    const [rule, read] = WITH_RULE.knownPrice!;
    expect(read(skilled(strong, { ...rule, knownPrice: 0.25 }))).toBeLessThan(read(skilled(strong, rule)));
    expect(total(siteLoot(skilled(strong, { motherlode: 1 }), fleetOf(strong), site('ore-pocket'), 'lowsec').goods)).toBe(0);
    expect(total(siteLoot(skilled(strong, { openBook: 1.4 }), fleetOf(strong), site('data-site'), 'lowsec').goods)).toBe(0);
    expect(canWorkSite(skilled(at(strong, site('combat-site')), { ghost: 1 }), fleetOf(strong), site('combat-site'))).toBe(false);
    expect(maxSupplies(skilled(strong, { noCall: 1 }))).toBe(0);
    expect(trip(2)(skilled(strong, { tripSkip: 2 })).isk).toBe(0);
  });
});

describe('a woken hideout', () => {
  it('waits an hour, pays twice, then is done, and doesn\'t hold up the system', () => {
    const state = skilled(strong, { wake: 1 });
    const first = worked(state, site('combat-site'));
    const [woken] = first.galaxy.anomalies[PLACE.lowsec.id];
    expect(isSiteWaiting(first, woken, NOW + 1000)).toBe(true);
    expect(workSite(first, FLEET, woken.id, NOW + 1000)).toBeNull();
    expect(siteGuardian(woken, 'lowsec', first).bounty).toBe(2 * siteGuardian(site('combat-site'), 'lowsec', first).bounty);
    const second = workSite(hurt(first, 0), FLEET, woken.id, NOW + HOUR + 1000)!;
    expect(second.galaxy.anomalies[PLACE.lowsec.id][0].depleted).toBe(true);
    expect(second.systems.fleet.discoveries.filter(entry => entry.id.startsWith('work-')).length).toBe(2);
  });
});

describe('expeditions under skills', () => {
  it('come home sooner, and pass over the first wormholes', () => {
    const quick = away(skilled(strong, { tripTime: 0.5 }));
    expect(openExpeditions(quick)[0].returnsAt).toBeLessThan(openExpeditions(away(skilled(strong, {})))[0].returnsAt);
    const skipped = away(skilled(strong, { tripSkip: 2, tripTime: 0.75 }));
    expect(openExpeditions(skipped)[0].reached).toBe(2);
    const back = afterHours(skipped, 14, 300);
    expect(openExpeditions(back)).toEqual([]);
    expect(back.resources.credits).toBeGreaterThan(skipped.resources.credits + 3_000_000);
  });

  it('bring nothing home at 95% damage when they never turn back', () => {
    const plan = trip(5)(skilled(hurt(crewed(strong, 1), 69), { noTurnBack: 1 }));
    expect(plan.damage).toBe(95);
    expect(plan.isk).toBe(0);
  });
});
