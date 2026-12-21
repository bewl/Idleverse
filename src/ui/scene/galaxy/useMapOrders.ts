import { useCallback } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { LeadOrder } from '@/game/selectors/leads';

/** <summary>What happened when the player gave an order from the map.</summary> */
export interface MapOrderOutcome {
  ok: boolean;
  text: string;
}

const SUCCESS_TEXT: Record<LeadOrder['type'], (fleetName: string) => string> = {
  mine: fleetName => `${fleetName} is mining now.`,
  move: fleetName => `${fleetName} is on its way.`,
  haul: fleetName => `${fleetName} is flying its ore to HQ.`,
  dispatch: fleetName => `${fleetName}'s haulers are taking the ore to HQ.`,
  trade: fleetName => `Route started. ${fleetName} will keep flying it.`,
  patrol: fleetName => `${fleetName} is on patrol.`,
  endCombat: fleetName => `${fleetName} has stopped fighting.`,
  cancelMove: fleetName => `${fleetName} will halt at its next system.`,
  toggleRoute: () => 'Route updated.',
};

/** <summary>The text shown when an order is no longer possible.</summary> */
export const ORDER_FAILED_TEXT = 'That can no longer be done. Things have changed since it was offered.';

/**
 * <summary>Gives orders picked on the map to the game, for leads and system actions alike.</summary>
 * <returns>A function that carries out an order and reports what happened, naming the fleet involved.</returns>
 */
export function useMapOrders() {
  const assignWingToMiningBelt = useGameStore(s => s.assignWingToMiningBelt);
  const issueFleetGroupOrder = useGameStore(s => s.issueFleetGroupOrder);
  const cancelFleetGroupOrder = useGameStore(s => s.cancelFleetGroupOrder);
  const haulFleetToHQ = useGameStore(s => s.haulFleetToHQ);
  const dispatchHaulingWingToHQ = useGameStore(s => s.dispatchHaulingWingToHQ);
  const createTradeRoute = useGameStore(s => s.createTradeRoute);
  const toggleTradeRoute = useGameStore(s => s.toggleTradeRoute);
  const issuePatrolOrder = useGameStore(s => s.issuePatrolOrder);
  const cancelCombatOrder = useGameStore(s => s.cancelCombatOrder);

  return useCallback((order: LeadOrder, fleetName: string): MapOrderOutcome => {
    let ok = false;
    switch (order.type) {
      case 'mine': ok = assignWingToMiningBelt(order.fleetId, order.wingId, order.beltId); break;
      case 'move': ok = issueFleetGroupOrder(order.fleetId, order.destinationId, 'shortest'); break;
      case 'haul': ok = haulFleetToHQ(order.fleetId); break;
      case 'dispatch': ok = dispatchHaulingWingToHQ(order.fleetId); break;
      case 'patrol': ok = issuePatrolOrder(order.fleetId); break;
      case 'endCombat': ok = cancelCombatOrder(order.fleetId); break;
      case 'cancelMove': ok = cancelFleetGroupOrder(order.fleetId); break;
      case 'toggleRoute': {
        const exists = (useGameStore.getState().state.systems.fleet.tradeRoutes ?? []).some(route => route.id === order.routeId);
        if (exists) toggleTradeRoute(order.routeId);
        ok = exists;
        break;
      }
      case 'trade': ok = createTradeRoute({
        name: order.name,
        fleetId: order.fleetId,
        fromSystemId: order.fromSystemId,
        toSystemId: order.toSystemId,
        resourceId: order.resourceId,
        amountPerRun: order.amountPerRun,
        mode: order.mode,
      }); break;
    }
    return ok ? { ok, text: SUCCESS_TEXT[order.type](fleetName) } : { ok, text: ORDER_FAILED_TEXT };
  }, [assignWingToMiningBelt, cancelCombatOrder, cancelFleetGroupOrder, createTradeRoute, dispatchHaulingWingToHQ, haulFleetToHQ, issueFleetGroupOrder, issuePatrolOrder, toggleTradeRoute]);
}
