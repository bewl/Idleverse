import type { PlayerFleet, ShipInstance } from '@/types/game.types';

/** <summary>What a fleet is doing as a whole.</summary> */
export type FleetState = 'combat' | 'transit' | 'hauling' | 'mining' | 'exploring' | 'idle';

/** <summary>A fleet's flight: which jump of how many it is on, where to, and when the jump ends.</summary> */
export interface FleetTransit {
  leg: number;
  legs: number;
  destinationSystemId: string;
  endsAt: number | null;
  durationSeconds: number | null;
}

/** <summary>The flight a fleet is on, or null when it is not flying.</summary> */
export function fleetTransit(fleet: PlayerFleet): FleetTransit | null {
  const order = fleet.fleetOrder;
  if (!order) return null;
  const legs = Math.max(0, order.route.length - 1);
  if (legs === 0 || order.currentLeg >= legs) return null;
  const duration = order.legDurationSeconds;
  const hasLeg = typeof duration === 'number' && duration > 0 && order.legDepartedAt > 0;
  return {
    leg: Math.min(order.currentLeg + 1, legs),
    legs,
    destinationSystemId: order.destinationSystemId,
    endsAt: hasLeg ? order.legDepartedAt + duration * 1000 : null,
    durationSeconds: hasLeg ? duration : null,
  };
}

/** <summary>What a fleet is doing as a whole, from its orders and its ships.</summary> */
export function fleetState(fleet: PlayerFleet, ships: readonly ShipInstance[], transit: FleetTransit | null = fleetTransit(fleet)): FleetState {
  if (fleet.awayUntil) return 'exploring';
  if (fleet.combatOrder) return 'combat';
  if (transit) return 'transit';
  if (fleet.hqOffloadStartedAt || (fleet.wings ?? []).some(wing => wing.isDispatched)) return 'hauling';
  if (ships.some(ship => ship.activity === 'mining')) return 'mining';
  if (fleet.isScanning || fleet.chartingKey) return 'exploring';
  return 'idle';
}
