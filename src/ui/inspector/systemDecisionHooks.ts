import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { selectSystemDecision, type SystemDecision } from '@/game/selectors/systemDecision';
import { formatCountdown } from '@/ui/primitives';

const REFRESH_MS = 3000;

let cache: { key: string; value: SystemDecision | null } | null = null;

/**
 * <summary>The system card's advice for a system, refreshed every few seconds of game time and whenever the caller bumps the refresh count. Results are shared between callers that ask for the same system at the same moment.</summary>
 * <param name="systemId">The system to advise on, or null for none.</param>
 * <param name="refresh">A count the caller raises to force a fresh answer, such as after giving an order.</param>
 */
export function useSystemDecision(systemId: string | null, refresh = 0): SystemDecision | null {
  const seed = useGameStore(s => s.state.galaxy.seed);
  const bucket = useGameStore(s => Math.floor(s.state.lastUpdatedAt / REFRESH_MS));
  const fleetCount = useGameStore(s => Object.keys(s.state.systems.fleet.fleets).length);
  const routeCount = useGameStore(s => (s.state.systems.fleet.tradeRoutes ?? []).length);
  return useMemo(() => {
    if (!systemId) return null;
    const key = `${seed}|${systemId}|${bucket}|${refresh}|${fleetCount}|${routeCount}`;
    if (cache?.key === key) return cache.value;
    const value = selectSystemDecision(useGameStore.getState().state, generateGalaxy(seed), systemId);
    cache = { key, value };
    return value;
  }, [bucket, fleetCount, refresh, routeCount, seed, systemId]);
}

/** <summary>The path the map draws for a system card: the trip of its best ready row, or the trip from HQ.</summary> */
export function decisionRoutePath(decision: SystemDecision | null): string[] | null {
  if (!decision) return null;
  const ready = decision.doHere.find(row => !row.locked && row.path.length >= 2);
  if (ready) return ready.path;
  return decision.fromHq && decision.fromHq.path.length >= 2 ? decision.fromHq.path : null;
}

/** <summary>The line under a system card's title: jumps and flight time from HQ.</summary> */
export function tripFromHqText(decision: SystemDecision): string | null {
  if (decision.isHq) return 'Your HQ';
  if (!decision.fromHq) return null;
  const { hops, travelSeconds } = decision.fromHq;
  return `${hops} ${hops === 1 ? 'jump' : 'jumps'} from HQ · ${formatCountdown(travelSeconds)}`;
}
