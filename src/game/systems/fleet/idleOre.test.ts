import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { beltKey } from '@/game/systems/mining/beltKeys';
import { hasMineableBelt, shouldSendIdleOreHome } from '@/game/systems/fleet/idleOre';
import type { GameState } from '@/types/game.types';

const FLEET = 'fleet-starter';

function withIdleOre(): GameState {
  const state = structuredClone(createInitialState());
  const fleet = state.systems.fleet.fleets[FLEET];
  fleet.cargoHold = { ferrock: 200 };
  for (const shipId of fleet.shipIds) {
    state.systems.fleet.ships[shipId].activity = 'idle';
    state.systems.fleet.ships[shipId].assignedBeltId = undefined;
  }
  return state;
}

function exhaust(state: GameState, systemId: string): void {
  for (const beltId of getSystemById(state.galaxy.seed, systemId).bodies.flatMap(body => body.beltIds)) {
    state.systems.mining.beltRespawnAt[beltKey(systemId, beltId)] = state.lastUpdatedAt + 3_600_000;
  }
}

describe('idle ore', () => {
  it('unloads ore at HQ once the fleet stops mining, even with a part-full hold', () => {
    const state = withIdleOre();
    state.systems.factions.homeStationSystemId = state.systems.fleet.fleets[FLEET].currentSystemId;
    expect(shouldSendIdleOreHome(state, FLEET, state.systems.fleet.fleets[FLEET])).toBe(true);
  });

  it('keeps the ore while any ship is still mining', () => {
    const state = withIdleOre();
    state.systems.factions.homeStationSystemId = state.systems.fleet.fleets[FLEET].currentSystemId;
    state.systems.fleet.ships[state.systems.fleet.fleets[FLEET].shipIds[0]].activity = 'mining';
    expect(shouldSendIdleOreHome(state, FLEET, state.systems.fleet.fleets[FLEET])).toBe(false);
  });

  it('waits away from HQ while there is still a belt to mine, and goes home once there is none', () => {
    const state = withIdleOre();
    state.systems.factions.homeStationSystemId = 'elsewhere';
    const here = state.systems.fleet.fleets[FLEET].currentSystemId;
    expect(hasMineableBelt(state, here)).toBe(true);
    expect(shouldSendIdleOreHome(state, FLEET, state.systems.fleet.fleets[FLEET])).toBe(false);
    exhaust(state, here);
    expect(hasMineableBelt(state, here)).toBe(false);
    expect(shouldSendIdleOreHome(state, FLEET, state.systems.fleet.fleets[FLEET])).toBe(true);
  });

  it('leaves trade cargo and trade-route fleets alone', () => {
    const state = withIdleOre();
    state.systems.factions.homeStationSystemId = state.systems.fleet.fleets[FLEET].currentSystemId;
    state.systems.fleet.fleets[FLEET].cargoHold = { 'hull-plate': 10 };
    expect(shouldSendIdleOreHome(state, FLEET, state.systems.fleet.fleets[FLEET])).toBe(false);
    state.systems.fleet.fleets[FLEET].cargoHold = { ferrock: 200 };
    state.systems.fleet.tradeRoutes = [{ fleetId: FLEET } as GameState['systems']['fleet']['tradeRoutes'][number]];
    expect(shouldSendIdleOreHome(state, FLEET, state.systems.fleet.fleets[FLEET])).toBe(false);
  });
});
