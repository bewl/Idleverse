import { useCallback, useEffect, useMemo, useState } from 'react';
import type { StarSystem } from '@/types/galaxy.types';
import { useGameStore } from '@/stores/gameStore';
import { corpFocuses, type FocusId } from '@/game/focus/focus.config';
import { LEAD_LIMIT, selectLeads, type Lead } from '@/game/selectors/leads';
import { useMapOrders, type MapOrderOutcome } from '@/ui/scene/galaxy/useMapOrders';

/** <summary>How often the leads list is worked out again, so it changes calmly rather than every tick.</summary> */
export const LEAD_REFRESH_MS = 5_000;

/** <summary>What happened when the player confirmed a lead.</summary> */
export type LeadOutcome = MapOrderOutcome;

/**
 * <summary>The current leads for the map, worked out again just after mount (so a save loaded by a parent is seen at once) and then every few seconds, with ways to set one aside or carry it out.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <returns>The leads, a dismiss function that hides a lead for this session, a confirm function that gives the lead's order and reports what happened, a refresh function that works the leads out again now, and the one path the list is limited to with a way to change it.</returns>
 */
export function useLeads(systems: StarSystem[]) {
  const [snapshot, setSnapshot] = useState(() => useGameStore.getState().state);
  const [only, setOnly] = useState<FocusId | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const runOrder = useMapOrders();

  useEffect(() => {
    const take = () => setSnapshot(useGameStore.getState().state);
    const first = window.setTimeout(take, 0);
    const timer = window.setInterval(take, LEAD_REFRESH_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  const leads = useMemo(() => selectLeads(snapshot, systems, dismissed, LEAD_LIMIT, only && corpFocuses(snapshot.corp).includes(only) ? only : undefined), [snapshot, systems, dismissed, only]);

  const dismiss = useCallback((id: string) => {
    setDismissed(previous => new Set(previous).add(id));
  }, []);

  const refresh = useCallback(() => setSnapshot(useGameStore.getState().state), []);

  const confirm = useCallback((lead: Lead): LeadOutcome => {
    const outcome = runOrder(lead.order, lead.fleetName);
    refresh();
    return outcome;
  }, [refresh, runOrder]);

  return { leads, dismiss, confirm, refresh, only, setOnly };
}
