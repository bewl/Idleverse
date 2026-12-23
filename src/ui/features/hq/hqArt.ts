import type { FocusId } from '@/game/focus/focus.config';
import { FOCUS_PLACE } from '@/ui/features/founding/focusPlace';
import { REFINERY } from '@/ui/features/hq/model/industry';
import { splitToken } from '@/ui/features/hq/model/paths';
import type { HqPath } from '@/ui/features/hq/model/types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { useGameStore } from '@/stores/gameStore';
import type { ArtRef } from '@/ui/primitives';
import { fleetArt } from '@/ui/shell/activityArt';

/** <summary>The picture of the good, ship, fleet, production line, station or path that a page of HQ is about, or null for pages without one.</summary> */
export function hqArt(go: HqPath | undefined): ArtRef | null {
  if (!go || go.length === 0) return null;
  const { kind, id } = splitToken(go[go.length - 1]);
  if (kind === 'item') return id.startsWith('post-') ? { place: 'station' } : { good: id };
  if (kind === 'line') return { place: id === REFINERY ? 'refinery' : 'factory' };
  if (kind === 'rank') return { place: FOCUS_PLACE[id as FocusId] };
  if (kind === 'fleet') return fleetArt(id);
  if (kind === 'ship') {
    const hull = HULL_DEFINITIONS[useGameStore.getState().state.systems.fleet.ships[id]?.shipDefinitionId ?? ''];
    return hull ? { hull: hull.shipClass } : null;
  }
  if (kind === 'station') return { place: 'station' };
  return null;
}
