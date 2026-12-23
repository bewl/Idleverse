import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { createInitialState } from '@/stores/initialState';
import { selectMiningOverview } from '@/game/selectors/mining';
import { beltKey } from '@/game/systems/mining/beltKeys';

function idleState(): GameState {
  const state = structuredClone(createInitialState());
  for (const ship of Object.values(state.systems.fleet.ships)) {
    ship.activity = 'idle';
    ship.assignedBeltId = undefined;
  }
  return state;
}

function miningState(): { state: GameState; fleetId: string } {
  const state = idleState();
  const miner = Object.values(state.systems.fleet.ships).find(ship => ship.shipDefinitionId === 'mining-frigate' && ship.fleetId)!;
  miner.activity = 'mining';
  miner.assignedBeltId = 'belt-ferrock';
  return { state, fleetId: miner.fleetId! };
}

describe('mining overview', () => {
  it('is empty while no ship is on a belt', () => {
    expect(selectMiningOverview(idleState())).toEqual({ fleets: [], ores: [], rate: 0 });
  });

  it('lists the fleet, its belt and the ore coming in', () => {
    const { state, fleetId } = miningState();
    state.resources.ferrock = 42;
    const overview = selectMiningOverview(state);
    expect(overview.fleets.map(fleet => fleet.summary.id)).toEqual([fleetId]);
    const [fleet] = overview.fleets;
    expect(fleet.minerCount).toBe(1);
    expect(fleet.belts).toHaveLength(1);
    expect(fleet.belts[0]).toMatchObject({ beltId: 'belt-ferrock', shipCount: 1, respawnAt: null });
    expect(fleet.belts[0].rate).toBeGreaterThan(0);
    expect(fleet.rate).toBeCloseTo(fleet.belts[0].rate, 8);
    expect(overview.rate).toBeCloseTo(fleet.rate, 8);
    expect(overview.ores.find(ore => ore.resourceId === 'ferrock')?.stock).toBe(42);
  });

  it('says when a mined-out belt grows back', () => {
    const { state, fleetId } = miningState();
    const systemId = state.systems.fleet.fleets[fleetId].currentSystemId;
    const respawnAt = state.lastUpdatedAt + 60_000;
    state.systems.mining.beltRespawnAt = { [beltKey(systemId, 'belt-ferrock')]: respawnAt };
    const [belt] = selectMiningOverview(state).fleets[0].belts;
    expect(belt.respawnAt).toBe(respawnAt);
    expect(belt.rate).toBe(0);
  });
});
