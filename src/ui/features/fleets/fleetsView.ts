import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { selectFleetOverview, selectFleetSummaries, type FleetKind, type FleetState } from '@/game/selectors/fleets';
import { describeFleetActivity, type FleetActivityTone } from '@/ui/utils/fleetActivity';
import type { Status } from '@/ui/primitives';

export type FleetsTabId = 'fleets' | 'pilots' | 'ships' | 'operations';

export const FLEET_STATE_STATUS: Record<FleetState, Status> = {
  combat: 'danger',
  transit: 'pending',
  hauling: 'queued',
  mining: 'active',
  exploring: 'active',
  idle: 'idle',
};

export const FLEET_STATE_LABEL: Record<FleetState, string> = {
  combat: 'In combat',
  transit: 'In transit',
  hauling: 'Hauling',
  mining: 'Mining',
  exploring: 'Exploring',
  idle: 'Idle',
};

export const FLEET_KIND_LABEL: Record<FleetKind, string> = {
  mining: 'Mining fleet',
  combat: 'Combat fleet',
  hauling: 'Hauling fleet',
  empty: 'Empty fleet',
};

export const ACTIVITY_TONE_STATUS: Record<FleetActivityTone, Status> = {
  cyan: 'active',
  amber: 'pending',
  emerald: 'done',
  violet: 'queued',
  rose: 'danger',
  slate: 'idle',
};

/** <summary>Fleet summaries, one activity line per fleet, and corporation totals, recomputed once per game tick.</summary> */
export function useFleetsData() {
  const state = useGameStore(s => s.state);
  return useMemo(() => {
    const summaries = selectFleetSummaries(state);
    const systemName = (systemId: string) => getSystemById(state.galaxy.seed, systemId)?.name ?? systemId;
    const activityById: Record<string, string> = {};
    for (const summary of summaries) {
      const fleet = state.systems.fleet.fleets[summary.id];
      if (fleet) activityById[summary.id] = describeFleetActivity(state, fleet, systemName).detail;
    }
    return { summaries, activityById, overview: selectFleetOverview(state, summaries) };
  }, [state]);
}

/** <summary>Looks up system names for the current galaxy seed.</summary> */
export function useSystemName(): (systemId: string) => string {
  const seed = useGameStore(s => s.state.galaxy.seed);
  return useMemo(() => (systemId: string) => getSystemById(seed, systemId)?.name ?? systemId, [seed]);
}
