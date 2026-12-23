import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { selectLeads } from '@/game/selectors/leads';
import { tickExploration } from '@/game/systems/fleet/exploration.logic';
import {
  SIGNAL_CYCLE_HOURS,
  WORMHOLE_MASS_PER_SHIP,
  forecastSites,
  jumpWormhole,
  refreshSignals,
  signalCycle,
  siteGuardian,
  siteLoot,
  systemWorkedOut,
  tickSiteWork,
} from '@/game/systems/fleet/sites.logic';
import type { Anomaly, AnomalyType, GameState, ShipInstance } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';

const CYCLE = SIGNAL_CYCLE_HOURS * 3_600_000;
const START = 1_700_000_000_000 - (1_700_000_000_000 % CYCLE) + 1000;
const FLEET = 'fleet-explorer';

function systemOf(state: GameState, security: SystemSecurity): string {
  const system = generateGalaxy(state.galaxy.seed).find(candidate => candidate.security === security && candidate.id !== state.galaxy.currentSystemId);
  if (!system) throw new Error(`no ${security} system`);
  return system.id;
}

function setup(hulls: string[], security: SystemSecurity = 'lowsec', wingType: 'combat' | 'recon' = 'recon'): { state: GameState; systemId: string } {
  const state = structuredClone(createInitialState());
  const systemId = systemOf(state, security);
  const starter = state.systems.fleet.ships['ship-starter'];
  const template = state.systems.fleet.fleets['fleet-starter'];
  const shipIds = hulls.map((hull, index) => {
    const id = `${FLEET}-ship-${index}`;
    const ship: ShipInstance = { ...structuredClone(starter), id, shipDefinitionId: hull, fleetId: FLEET, systemId, hullDamage: 0, assignedPilotId: null, activity: 'idle', assignedBeltId: undefined };
    state.systems.fleet.ships[id] = ship;
    return id;
  });
  state.systems.fleet.fleets[FLEET] = {
    ...structuredClone(template), id: FLEET, name: 'Pathfinder', shipIds, currentSystemId: systemId, commanderId: null, cargoHold: {}, fleetOrder: null, combatOrder: null, isScanning: true,
    wings: [{ ...structuredClone(template.wings[0]), id: `${FLEET}-wing`, name: 'Wing', type: wingType, shipIds, cargoHold: {}, escortWingId: null, isDispatched: false, commanderId: null }],
  };
  state.unlocks['system-exploration'] = true;
  state.lastUpdatedAt = START;
  return { state, systemId };
}

function site(systemId: string, type: AnomalyType, patch: Partial<Anomaly> = {}): Anomaly {
  return {
    id: `anomaly-${systemId}-test-${type}`, systemId, type, name: `Test ${type}`, signatureRadius: 20, scanProgress: 100, revealed: true, depleted: false,
    bonusExpiresAt: null, linkedSystemId: null, massRemaining: null, expiresAt: null, ...patch,
  };
}

function place(state: GameState, systemId: string, anomalies: Anomaly[]): GameState {
  return { ...state, galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [systemId]: anomalies }, signalCycles: { ...(state.galaxy.signalCycles ?? {}), [systemId]: signalCycle(START) } } };
}

describe('signal cycles', () => {
  it('keeps a system\'s signals within a cycle and rolls new ones in the next, keeping revealed sites not yet worked', () => {
    const ids = generateGalaxy(1).map(system => system.id);
    const first = refreshSignals(undefined, undefined, 'sys-9', 'nullsec', ids, START);
    expect(first.changed).toBe(true);
    expect(first.anomalies.length).toBeGreaterThanOrEqual(2);
    expect(refreshSignals(first.anomalies, first.cycle, 'sys-9', 'nullsec', ids, START + 60_000).changed).toBe(false);

    const waiting = { ...first.anomalies[0], revealed: true, type: 'data-site' as const };
    const spent = { ...first.anomalies[1], revealed: true, depleted: true };
    const next = refreshSignals([waiting, spent, ...first.anomalies.slice(2)], first.cycle, 'sys-9', 'nullsec', ids, START + CYCLE);
    expect(next.changed).toBe(true);
    expect(next.cycle).toBe(first.cycle + 1);
    expect(next.anomalies.some(anomaly => anomaly.id === waiting.id)).toBe(true);
    expect(next.anomalies.some(anomaly => anomaly.id === spent.id)).toBe(false);
  });

  it('gives a scanned-out system fresh signals once the cycle turns', () => {
    const { state, systemId } = setup(['covert-ops']);
    const scanned = place(state, systemId, [site(systemId, 'data-site', { depleted: true })]);
    const later = { ...scanned, lastUpdatedAt: START + CYCLE };
    const result = tickExploration(later, 1);
    expect(result.signalCycles?.[systemId]).toBe(signalCycle(START + CYCLE));
    expect(result.updatedAnomalies[systemId]?.some(anomaly => !anomaly.depleted)).toBe(true);
  });
});

describe('working sites', () => {
  it('loots a revealed archive with Hacking and logs what it recovered', () => {
    const { state, systemId } = setup(['covert-ops']);
    state.unlocks['loot-data-sites'] = true;
    const s = tickSiteWork(place(state, systemId, [site(systemId, 'data-site')]), START);
    expect(s.resources['datacore-electronic'] ?? 0).toBeGreaterThanOrEqual(2);
    expect(s.galaxy.anomalies[systemId][0].depleted).toBe(true);
    expect(s.systems.fleet.discoveries[0]).toMatchObject({ anomalyType: 'data-site', fleetName: 'Pathfinder' });
    expect(s.systems.fleet.discoveries[0].loot?.['datacore-electronic']).toBeGreaterThan(0);
  });

  it('leaves an archive alone without its licence', () => {
    const { state, systemId } = setup(['covert-ops']);
    state.unlocks['loot-data-sites'] = false;
    const s = tickSiteWork(place(state, systemId, [site(systemId, 'data-site')]), START);
    expect(s.galaxy.anomalies[systemId][0].depleted).toBe(false);
  });

  it('gives more research cores in riskier space', () => {
    const { state, systemId } = setup(['covert-ops']);
    const fleet = state.systems.fleet.fleets[FLEET];
    const data = site(systemId, 'data-site');
    const cores = (security: SystemSecurity) => Object.values(siteLoot(state, fleet, data, security).goods).reduce((sum, amount) => sum + amount, 0);
    expect(cores('nullsec')).toBeGreaterThan(cores('highsec'));
  });

  it('mines out an ore pocket into the region\'s ore', () => {
    const { state, systemId } = setup(['covert-ops'], 'lowsec');
    const before = { ...state.resources };
    const s = tickSiteWork(place(state, systemId, [site(systemId, 'ore-pocket')]), START);
    const gained = Object.entries(s.resources).filter(([id, amount]) => amount > (before[id] ?? 0));
    expect(gained.length).toBeGreaterThan(0);
  });

  it('fights a hideout only when it can win, and earns the bounty', () => {
    const weak = setup(['frigate'], 'nullsec', 'combat');
    const weakState = tickSiteWork(place(weak.state, weak.systemId, [site(weak.systemId, 'combat-site')]), START);
    expect(weakState.galaxy.anomalies[weak.systemId][0].depleted).toBe(false);
    expect(weakState.systems.fleet.ships[`${FLEET}-ship-0`].hullDamage).toBe(0);

    const strong = setup(['cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser'], 'lowsec', 'combat');
    const combat = site(strong.systemId, 'combat-site');
    expect(siteGuardian(combat, 'lowsec').strength * 1.15).toBeLessThanOrEqual(computeFleetCombatRating(strong.state, FLEET));
    const credits = strong.state.resources.credits ?? 0;
    const won = tickSiteWork(place(strong.state, strong.systemId, [combat]), START);
    const log = won.systems.fleet.combatLog[0];
    expect(log.npcName).toContain('(Hideout)');
    expect(log.victory).toBe(true);
    expect(won.galaxy.anomalies[strong.systemId][0].depleted).toBe(true);
    expect(won.resources.credits).toBeGreaterThan(credits);
  });
});

describe('wormholes', () => {
  it('takes a free fleet through to the far side, charting it and using up mass', () => {
    const { state, systemId } = setup(['covert-ops', 'covert-ops']);
    const far = generateGalaxy(state.galaxy.seed).find(system => system.security === 'nullsec' && !state.galaxy.visitedSystems[system.id]);
    if (!far) throw new Error('no uncharted Dark space system');
    const hole = site(systemId, 'wormhole', { linkedSystemId: far.id, massRemaining: 2000, expiresAt: START + CYCLE });
    const s = jumpWormhole(place(state, systemId, [hole]), FLEET, hole.id, START);
    expect(s).not.toBeNull();
    expect(s!.systems.fleet.fleets[FLEET].currentSystemId).toBe(far.id);
    expect(s!.systems.fleet.ships[`${FLEET}-ship-0`].systemId).toBe(far.id);
    expect(s!.galaxy.visitedSystems[far.id]).toBe(true);
    expect(s!.galaxy.anomalies[systemId][0].massRemaining).toBe(2000 - 2 * WORMHOLE_MASS_PER_SHIP);
  });

  it('refuses a fleet that is mining or a collapsed wormhole', () => {
    const { state, systemId } = setup(['covert-ops']);
    const hole = site(systemId, 'wormhole', { linkedSystemId: 'home', massRemaining: 2000, expiresAt: START - 1 });
    expect(jumpWormhole(place(state, systemId, [hole]), FLEET, hole.id, START)).toBeNull();
    const open = { ...hole, expiresAt: START + CYCLE };
    const mining = place(state, systemId, [open]);
    mining.systems.fleet.ships[`${FLEET}-ship-0`] = { ...mining.systems.fleet.ships[`${FLEET}-ship-0`], activity: 'mining' };
    expect(jumpWormhole(mining, FLEET, hole.id, START)).toBeNull();
  });
});

describe('Next moves', () => {
  it('offers to explore nearby signals with the odds and average worth of a scan, and moves a fleet on once its system is worked out', () => {
    const { state, systemId } = setup(['covert-ops']);
    state.unlocks['loot-data-sites'] = true;
    state.unlocks['loot-relic-sites'] = true;
    state.systems.fleet.fleets[FLEET].isScanning = false;
    const systems = generateGalaxy(state.galaxy.seed);
    const idle = selectLeads(state, systems, new Set(), 50).find(lead => lead.fleetId === FLEET && lead.order.type === 'explore');
    expect(idle).toBeDefined();
    expect(idle!.payoff?.unit).toBe('find');
    expect(idle!.payoff!.amount).toBeGreaterThan(0);
    expect(idle!.reason).toBe('');
    expect(idle!.moreFacts!.map(fact => fact.label)).toEqual(['Cost', 'Scan time', 'Chance of a find', 'Average research cores']);
    expect(idle!.moreFacts!.find(fact => fact.label === 'Average research cores')!.about).toContain('blueprint research');

    const working = place(state, systemId, [site(systemId, 'data-site', { depleted: true })]);
    working.systems.fleet.fleets[FLEET].isScanning = true;
    expect(systemWorkedOut(working, working.systems.fleet.fleets[FLEET], START)).toBe(true);
    const next = selectLeads(working, systems, new Set(), 50).find(lead => lead.fleetId === FLEET && lead.order.type === 'explore');
    expect(next).toBeDefined();
    expect(next!.systemId).not.toBe(systemId);
  });

  it('sends an idle fleet that beats a hideout\'s guardians to clear it, for the bounty', () => {
    const { state, systemId } = setup(['cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser', 'cruiser'], 'lowsec', 'combat');
    state.systems.fleet.fleets[FLEET].isScanning = false;
    const combat = site(systemId, 'combat-site');
    const lead = selectLeads(place(state, systemId, [combat]), generateGalaxy(state.galaxy.seed), new Set(), 50).find(candidate => candidate.id.startsWith('clear|'));
    expect(lead).toBeDefined();
    expect(lead!.title).toBe(`Clear ${combat.name}`);
    expect(lead!.payoff).toEqual({ amount: siteGuardian(combat, 'lowsec').bounty, unit: 'isk' });
    expect(lead!.order).toEqual({ type: 'explore', fleetId: FLEET, systemId });
  });

  it('forecasts no research cores without its licence, Archaeology or the strength for hideouts', () => {
    const { state } = setup(['covert-ops']);
    state.unlocks['loot-data-sites'] = false;
    state.unlocks['loot-relic-sites'] = false;
    expect(forecastSites(state, state.systems.fleet.fleets[FLEET], 'nullsec').datacores).toBe(0);
  });
});
