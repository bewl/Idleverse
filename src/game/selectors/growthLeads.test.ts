import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { selectLeads } from '@/game/selectors/leads';
import { growthLeads, haulerPurpose, nextHaulerStep, refineryKeep, HAULER_LICENCES, REFINERY_BUFFER_HOURS, REFINERY_ORE_PER_HOUR } from '@/game/selectors/growthLeads';
import { selectAttentionItems } from '@/game/selectors/attention';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { beltKey } from '@/game/systems/mining/beltKeys';
import type { GameState, ShipInstance } from '@/types/game.types';

const FLEET = 'fleet-starter';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

function withMarket(state: GameState): GameState {
  state.unlocks['system-market'] = true;
  state.licences = { ...state.licences, 'broker-seat': 1 };
  return state;
}

function withHaulerLicences(state: GameState): GameState {
  for (const id of HAULER_LICENCES) state.licences = { ...state.licences, [id]: 1 };
  state.unlocks['system-manufacturing'] = true;
  state.unlocks['system-reprocessing'] = true;
  return state;
}

function looseHauler(state: GameState, id = 'ship-hauler-test'): ShipInstance {
  const ship: ShipInstance = {
    id,
    shipDefinitionId: 'hauler',
    activity: 'idle',
    assignedPilotId: null,
    systemId: state.systems.fleet.fleets[FLEET].currentSystemId,
    fittedModules: { high: [], mid: [], low: [] },
    deployedAt: 0,
    fleetOrder: null,
    fleetId: null,
    role: 'unassigned',
    hullDamage: 0,
  };
  state.systems.fleet.ships[ship.id] = ship;
  return ship;
}

function hullParts(state: GameState): GameState {
  state.resources['hull-plate'] = 12;
  state.resources['thruster-node'] = 4;
  state.resources['condenser-coil'] = 4;
  return state;
}

describe('growth leads', () => {
  it('suggests the Broker seat first, with its price and what it does to the fee', () => {
    const state = fresh();
    state.resources.credits = 20_000;
    const licence = growthLeads(state).find(lead => lead.kind === 'licence');
    expect(licence?.title).toBe('Broker seat licence');
    expect(licence?.order).toEqual({ type: 'licence', id: 'broker-seat', step: 1 });
    expect(licence?.facts).toContainEqual({ label: 'Broker fee', value: '10% → 0%' });
  });

  it('suggests no licence that would empty the bank', () => {
    const state = fresh();
    state.resources.credits = 6_000;
    expect(growthLeads(state).some(lead => lead.kind === 'licence')).toBe(false);
  });

  it('suggests selling ore waiting at HQ once the market is open and the refinery is not', () => {
    const state = withMarket(fresh());
    state.resources.ferrock = 5_000;
    const sell = growthLeads(state).find(lead => lead.kind === 'sell');
    expect(sell?.order).toMatchObject({ type: 'sell', resourceId: 'ferrock', amount: 5_000 });
    expect(sell?.payoff?.unit).toBe('isk');
    expect(sell!.payoff!.amount).toBeGreaterThan(0);
  });

  it('leaves out a sale too small to matter', () => {
    const state = withMarket(fresh());
    state.resources.ferrock = 3;
    expect(growthLeads(state).some(lead => lead.kind === 'sell')).toBe(false);
  });

  it('points the way to a first Hauler one step at a time', () => {
    const state = withMarket(fresh());
    state.resources.credits = 5_000;
    expect(nextHaulerStep(state)).toEqual({ kind: 'wait', reason: 'saving' });
    state.resources.credits = 50_000;
    expect(nextHaulerStep(state)).toEqual({ kind: 'licence', id: 'factory', step: 1 });
    expect(growthLeads(state).find(lead => lead.kind === 'licence')?.title).toBe('Factory licence');

    withHaulerLicences(state);
    const buy = nextHaulerStep(state);
    expect(buy).toMatchObject({ kind: 'buy' });
    expect(['ferrite', 'silite']).not.toContain(buy?.kind === 'buy' ? buy.resourceId : '');
    const buyLead = growthLeads(state).find(lead => lead.order.type === 'buy');
    expect(buyLead?.reason).toMatch(/none of your ore refines into it/);

    hullParts(state);
    expect(nextHaulerStep(state)).toMatchObject({ kind: 'build', recipeId: 'recipe-ship-hauler' });
    expect(growthLeads(state).find(lead => lead.id === 'hauler|build|recipe-ship-hauler')?.title).toBe('Build your first Hauler');

    state.resources['ship-hauler'] = 1;
    expect(nextHaulerStep(state)).toEqual({ kind: 'deploy' });
  });

  it('builds the missing part it can afford, no more than the Hauler needs', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.resources['hull-plate'] = 9;
    state.resources.ferrite = 10_000;
    state.resources.silite = 10_000;
    expect(nextHaulerStep(state)).toMatchObject({ kind: 'build', recipeId: 'craft-hull-plate', quantity: 3, have: 9, need: 12 });
  });

  it('counts parts already in the factory queue', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.resources.ferrite = 10_000;
    state.resources.silite = 10_000;
    state.systems.manufacturing.queue = [{ recipeId: 'craft-hull-plate', progress: 0, quantity: 12 }];
    const step = nextHaulerStep(state);
    expect(step && step.kind === 'build' ? step.recipeId : null).not.toBe('craft-hull-plate');
  });

  it('suggests refining an ore that gives a missing mineral when no part can be built', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.resources.ferrock = 1_000;
    const step = nextHaulerStep(state);
    expect(step).toMatchObject({ kind: 'refine', oreId: 'ferrock', amount: 1_000 });
  });

  it('adds a deployed Hauler to a fleet in the same system as a hauling wing', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    const fleet = state.systems.fleet.fleets[FLEET];
    const ship: ShipInstance = {
      id: 'ship-hauler-test',
      shipDefinitionId: 'hauler',
      activity: 'idle',
      assignedPilotId: null,
      systemId: fleet.currentSystemId,
      fittedModules: { high: [], mid: [], low: [] },
      deployedAt: 0,
      fleetOrder: null,
      fleetId: null,
      role: 'unassigned',
      hullDamage: 0,
    };
    state.systems.fleet.ships[ship.id] = ship;
    expect(nextHaulerStep(state)).toEqual({ kind: 'join', shipId: ship.id, fleetId: FLEET, fleetName: fleet.name });
    const join = growthLeads(state).find(lead => lead.kind === 'ship');
    expect(join?.order).toEqual({ type: 'joinFleet', fleetId: FLEET, shipId: ship.id });

    ship.fleetId = FLEET;
    expect(nextHaulerStep(state)).toBeNull();
  });

  it('offers a fleet of its own to a Hauler deployed where no fleet is free', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    const ship = looseHauler(state);
    ship.systemId = 'sys-5';
    expect(nextHaulerStep(state)).toEqual({ kind: 'form', shipId: ship.id, purpose: 'miners' });
    const form = growthLeads(state).find(lead => lead.kind === 'ship');
    expect(form?.order).toMatchObject({ type: 'formFleet', shipId: ship.id });
  });

  it('points to the Trade routes licence once the first Hauler flies with the miners', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.resources.credits = 60_000;
    looseHauler(state).fleetId = FLEET;
    const licence = growthLeads(state).find(lead => lead.kind === 'licence');
    expect(licence?.order).toEqual({ type: 'licence', id: 'trade-routes', step: 1 });
    expect(licence?.facts).toContainEqual({ label: 'Trade routes', value: '0 → 1' });
  });

  it('asks for a trade Hauler in a fleet of its own once a trade route is open and none runs', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.licences = { ...state.licences, 'trade-routes': 1 };
    looseHauler(state).fleetId = FLEET;
    expect(haulerPurpose(state)).toBe('trade');
    const second = looseHauler(state, 'ship-hauler-trade');
    expect(nextHaulerStep(state)).toEqual({ kind: 'form', shipId: second.id, purpose: 'trade' });
    const form = growthLeads(state).find(lead => lead.kind === 'ship');
    expect(form?.title).toBe('Form a trade fleet with the Hauler');
  });

  it('keeps Hauler parts out of sell leads while the Hauler is still to come', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.resources['hull-plate'] = 11;
    state.systems.market.prices['hull-plate'] = state.systems.market.prices['hull-plate'] ?? 100;
    const sell = growthLeads(state).find(lead => lead.kind === 'sell');
    expect(sell?.order.type === 'sell' ? sell.order.resourceId : null).not.toBe('hull-plate');
  });

  it('sends an idle fleet with nothing to mine to chart a nearby uncharted system', () => {
    const state = fresh();
    for (const ship of Object.values(state.systems.fleet.ships)) {
      ship.activity = 'idle';
      ship.assignedBeltId = undefined;
    }
    const systems = generateGalaxy(state.galaxy.seed);
    const home = getSystemById(state.galaxy.seed, state.galaxy.currentSystemId);
    const later = state.lastUpdatedAt + 3_600_000;
    for (const system of systems) {
      for (const body of system.bodies) for (const beltId of body.beltIds) state.systems.mining.beltRespawnAt[beltKey(system.id, beltId)] = later;
    }
    const leads = selectLeads(state, systems);
    const explore = leads.find(lead => lead.kind === 'explore');
    expect(explore).toBeDefined();
    expect(state.galaxy.visitedSystems[explore!.systemId]).toBeFalsy();
    expect(explore!.order).toMatchObject({ type: 'move', fleetId: FLEET });
    expect(explore!.path[0]).toBe(home.id);
  });

  it('suggests selling the ore the refinery cannot get through in the next hour', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.unlocks['system-reprocessing'] = true;
    state.resources.ferrock = 20_000;
    expect(refineryKeep(state, 'ferrock')).toBe(REFINERY_ORE_PER_HOUR * REFINERY_BUFFER_HOURS);
    const sell = growthLeads(state).find(lead => lead.order.type === 'sell');
    expect(sell?.order).toMatchObject({ resourceId: 'ferrock', amount: 20_000 - REFINERY_ORE_PER_HOUR * REFINERY_BUFFER_HOURS });
    expect(sell?.reason).toMatch(/more than the refinery can get through soon/);
  });

  it('suggests selling an industrialist\'s finished goods at ordinary prices, and nobody else\'s', () => {
    const state = withMarket(fresh());
    state.resources['tracking-computer-ii'] = 40;
    const sells = (from: GameState) => growthLeads(from).some(lead => lead.order.type === 'sell' && lead.order.resourceId === 'tracking-computer-ii');
    expect(sells({ ...state, corp: { ...state.corp, focus: 'trader' } })).toBe(false);
    expect(sells({ ...state, corp: { ...state.corp, focus: 'industrialist' } })).toBe(true);
  });

  it('offers auto-sell instead of another sale once the player has sold that ore by hand', () => {
    const state = withMarket(fresh());
    state.resources.ferrock = 2_000;
    state.systems.market.lifetimeSold = { ferrock: 1_200 };
    expect(growthLeads(state).find(candidate => candidate.kind === 'sell')?.order.type).toBe('sell');
    withHaulerLicences(state);
    state.unlocks['system-reprocessing'] = true;
    state.resources.ferrock = 10_000;
    const lead = growthLeads(state).find(candidate => candidate.kind === 'sell');
    expect(lead?.order).toEqual({ type: 'autoSell', resourceId: 'ferrock', keep: REFINERY_ORE_PER_HOUR * REFINERY_BUFFER_HOURS });
  });

  it('asks auto-sell to keep ore for the refinery once the refinery opens', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.unlocks['system-reprocessing'] = true;
    state.systems.market.autoSell = { ferrock: { enabled: true, threshold: 0 } };
    state.resources.ferrock = 0;
    const lead = growthLeads(state).find(candidate => candidate.id === 'autosell-floor|ferrock');
    expect(lead?.order).toEqual({ type: 'autoSell', resourceId: 'ferrock', keep: REFINERY_ORE_PER_HOUR * REFINERY_BUFFER_HOURS });
  });

  it('does not suggest factory jobs that use up parts saved for the Hauler', () => {
    const state = withHaulerLicences(withMarket(fresh()));
    state.unlocks['system-manufacturing'] = true;
    state.systems.manufacturing.queue = [];
    state.resources['hull-plate'] = 11;
    const job = growthLeads(state).find(lead => lead.id.startsWith('build|'));
    const inputs = job && job.order.type === 'build' ? Object.keys(MANUFACTURING_RECIPES[job.order.recipeId]?.inputs ?? {}) : [];
    expect(inputs).not.toContain('hull-plate');
  });

  it('does not call the factory idle when nothing can be built', () => {
    const state = fresh();
    state.unlocks['system-manufacturing'] = true;
    state.systems.manufacturing.queue = [];
    expect(selectAttentionItems(state).some(item => item.id === 'manufacturing-idle')).toBe(false);
    state.resources.ferrite = 400;
    state.resources.silite = 200;
    expect(selectAttentionItems(state).some(item => item.id === 'manufacturing-idle')).toBe(true);
  });
});
