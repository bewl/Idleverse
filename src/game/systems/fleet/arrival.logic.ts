import type { GameState, PlayerFleet } from '@/types/game.types';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { assignWingToMiningBelt } from '@/game/systems/fleet/wings.logic';

function withFleet(state: GameState, fleet: PlayerFleet): GameState {
  return {
    ...state,
    systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleet.id]: fleet } } },
  };
}

/**
 * <summary>Sends a fleet to another system to mine a belt there: the fleet flies over, and its wing starts on the belt as soon as it arrives. A fleet already in the system starts at once.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet to send.</param>
 * <param name="wingId">The mining wing that works the belt.</param>
 * <param name="beltId">The belt to mine.</param>
 * <param name="systemId">The system the belt is in.</param>
 * <returns>The new state, or null when the fleet cannot go or the wing cannot mine the belt.</returns>
 */
export function sendFleetToMine(state: GameState, fleetId: string, wingId: string, beltId: string, systemId: string): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.combatOrder || fleet.joinFleetId) return null;
  if (fleet.currentSystemId === systemId) {
    const mined = assignWingToMiningBelt(state, fleetId, wingId, beltId);
    if (!mined) return null;
    const after = mined.systems.fleet.fleets[fleetId];
    return after ? withFleet(mined, { ...after, arrivalTask: undefined }) : mined;
  }
  const moved = issueFleetGroupOrder(state, fleetId, systemId, 'shortest');
  if (!moved) return null;
  const after = moved.systems.fleet.fleets[fleetId];
  if (!after) return null;
  return withFleet(moved, { ...after, isScanning: false, arrivalTask: { type: 'mine', systemId, wingId, beltId } });
}

/**
 * <summary>Carries out the tasks fleets were given for when they arrive: a fleet that reached its system starts mining the belt it was sent for. A task is dropped when the fleet has since been sent somewhere else, or when the belt can no longer be mined.</summary>
 * <param name="state">The game state.</param>
 * <returns>The state with every due arrival task done or dropped.</returns>
 */
export function tickArrivalTasks(state: GameState): GameState {
  let next = state;
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    const task = fleet.arrivalTask;
    if (!task) continue;
    const heading = fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId;
    if (heading !== task.systemId) {
      next = withFleet(next, { ...next.systems.fleet.fleets[fleet.id], arrivalTask: undefined });
      continue;
    }
    if (fleet.fleetOrder || fleet.currentSystemId !== task.systemId) continue;
    const mined = assignWingToMiningBelt(next, fleet.id, task.wingId, task.beltId);
    const base = mined ?? next;
    next = withFleet(base, { ...base.systems.fleet.fleets[fleet.id], arrivalTask: undefined });
  }
  return next;
}
