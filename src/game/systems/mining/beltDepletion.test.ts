import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { runTick } from '@/game/core/tickRunner';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { beltKey, beltRespawnAtIn, dropLegacyBeltKeys, parseBeltKey } from '@/game/systems/mining/beltKeys';
import { selectLeads } from '@/game/selectors/leads';
import type { GameState } from '@/types/game.types';

const FLEET = 'fleet-starter';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

function starterShips(state: GameState) {
  return state.systems.fleet.fleets[FLEET].shipIds.map(id => state.systems.fleet.ships[id]);
}

function otherSystemWithBelt(state: GameState, beltId: string): string {
  const found = generateGalaxy(state.galaxy.seed).find(system => system.id !== 'home' && system.bodies.some(body => body.beltIds.includes(beltId)));
  if (!found) throw new Error(`no other system has ${beltId}`);
  return found.id;
}

describe('belt keys', () => {
  it('round-trips a system and belt through its storage key', () => {
    expect(parseBeltKey(beltKey('sys-298', 'belt-corite'))).toEqual({ systemId: 'sys-298', beltId: 'belt-corite' });
    expect(parseBeltKey('belt-corite')).toBeNull();
  });

  it('drops entries from older saves that were keyed by belt alone', () => {
    expect(dropLegacyBeltKeys({ 'belt-ferrock': 0, 'home:belt-corite': 5 })).toEqual({ 'home:belt-corite': 5 });
  });
});

describe('belt depletion', () => {
  it('mines a belt dry in one system only, and stands its miners down', () => {
    const state = fresh();
    const miner = starterShips(state).find(ship => ship.activity === 'mining' && ship.assignedBeltId);
    if (!miner?.assignedBeltId) throw new Error('starter fleet is not mining');
    const beltId = miner.assignedBeltId;
    state.systems.mining.beltPool[beltKey('home', beltId)] = 0.001;

    const { newState: next } = runTick(state, 10);

    expect(beltRespawnAtIn(next, 'home', beltId)).toBeGreaterThan(next.lastUpdatedAt);
    expect(beltRespawnAtIn(next, otherSystemWithBelt(next, beltId), beltId)).toBe(0);
    expect(next.systems.mining.beltRespawnAt[beltId]).toBeUndefined();
    const after = next.systems.fleet.ships[miner.id];
    expect(after.assignedBeltId).toBeUndefined();
    expect(after.activity).toBe('idle');
  });

  it('offers a lead once the only belt being mined runs dry', () => {
    const state = fresh();
    for (const ship of starterShips(state)) {
      if (ship.assignedBeltId) state.systems.mining.beltPool[beltKey('home', ship.assignedBeltId)] = 0.001;
    }
    const { newState: next } = runTick(state, 10);
    const leads = selectLeads(next, generateGalaxy(next.galaxy.seed));
    expect(leads.some(lead => lead.fleetId === FLEET && (lead.kind === 'mine' || lead.kind === 'move'))).toBe(true);
  });
});
