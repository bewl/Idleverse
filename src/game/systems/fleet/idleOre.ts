import { meets } from '@/game/licences/licences.logic';
import type { GameState, PlayerFleet } from '@/types/game.types';
import { ORE_IDS } from '@/game/resources/resourceRegistry';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { beltRespawnAtIn } from '@/game/systems/mining/beltKeys';
import { getFleetStoredCargo } from './wings.logic';

const ORE_SET = new Set(ORE_IDS);
const MIN_UNITS_TO_SEND = 1;

/**
 * <summary>Whether a system still has a belt the player could mine right now: one that is neither mined out nor waiting for a licence.</summary>
 * <param name="state">The game state.</param>
 * <param name="systemId">The system to check.</param>
 * <returns>True when at least one belt there can be mined.</returns>
 */
export function hasMineableBelt(state: GameState, systemId: string): boolean {
  const nowMs = state.lastUpdatedAt;
  return getBeltsForSystem(systemId, state.galaxy.seed).some(beltId => {
    const def = ORE_BELTS[beltId];
    if (!def) return false;
    if (!meets(state, def.requiredLicence)) return false;
    return beltRespawnAtIn(state, systemId, beltId) <= nowMs;
  });
}

/**
 * <summary>Whether a fleet holds ore it can no longer add to, so it should take what it has to HQ now instead of waiting for a full hold. True when none of its ships is mining, it is not running a trade route, it carries only ore, and it is either at HQ or somewhere with nothing left to mine.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet's id.</param>
 * <param name="fleet">The fleet.</param>
 * <returns>True when the fleet's ore should go home now.</returns>
 */
export function shouldSendIdleOreHome(state: GameState, fleetId: string, fleet: PlayerFleet): boolean {
  if (getFleetStoredCargo(fleet) < MIN_UNITS_TO_SEND) return false;
  if ((state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId)) return false;
  if (fleet.shipIds.some(shipId => state.systems.fleet.ships[shipId]?.activity === 'mining')) return false;
  const held = Object.entries(fleet.cargoHold ?? {}).filter(([, amount]) => amount > 0);
  if (held.length === 0 || !held.every(([resourceId]) => ORE_SET.has(resourceId))) return false;
  const atHome = fleet.currentSystemId === state.systems.factions.homeStationSystemId;
  return atHome || !hasMineableBelt(state, fleet.currentSystemId);
}
