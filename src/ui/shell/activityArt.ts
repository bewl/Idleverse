import type { AttentionItem } from '@/game/selectors/attention';
import { countHulls } from '@/game/selectors/fleets';
import type { RunningTimer, RunningTimerKind } from '@/game/selectors/runningTimers';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { parseBeltKey } from '@/game/systems/mining/beltKeys';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { useGameStore } from '@/stores/gameStore';
import type { ArtRef } from '@/ui/primitives';

const KIND_ART: Record<RunningTimerKind, ArtRef> = {
  manufacturing: { place: 'factory' },
  reprocessing: { place: 'refinery' },
  research: { place: 'lab' },
  copy: { place: 'lab' },
  warp: { hull: 'shuttle' },
  transit: { hull: 'frigate' },
  haul: { hull: 'hauler' },
  courier: { hull: 'hauler' },
  scan: { place: 'explore' },
  'belt-respawn': { place: 'explore' },
};

const TRANSIT_FLEET = 'transit:fleet:';
const STORAGE = 'storage-';

/** <summary>The picture of a fleet: its largest hull.</summary> */
export function fleetArt(fleetId: string): ArtRef {
  const { fleets, ships } = useGameStore.getState().state.systems.fleet;
  const hulls = countHulls((fleets[fleetId]?.shipIds ?? []).flatMap(id => ships[id] ?? []));
  return { hull: hulls[0]?.shipClass ?? 'frigate' };
}

/** <summary>The picture for something that is running: the good being made, the ore being refined, the fleet in flight or the kind of work.</summary> */
export function timerArt(timer: RunningTimer): ArtRef {
  const last = timer.id.slice(timer.id.lastIndexOf(':') + 1);
  if (timer.kind === 'manufacturing') {
    const good = Object.keys(MANUFACTURING_RECIPES[last]?.outputs ?? {})[0];
    if (good) return { good };
  }
  if (timer.kind === 'reprocessing') return { good: last };
  if (timer.kind === 'belt-respawn') {
    const belt = parseBeltKey(timer.id.slice('belt:'.length));
    const ore = belt && ORE_BELTS[belt.beltId]?.outputs[0]?.resourceId;
    if (ore) return { good: ore };
  }
  if (timer.id.startsWith(TRANSIT_FLEET)) return fleetArt(timer.id.slice(TRANSIT_FLEET.length));
  return KIND_ART[timer.kind];
}

/** <summary>The picture for something that needs attention.</summary> */
export function attentionArt(item: AttentionItem): ArtRef {
  if (item.id.startsWith(STORAGE)) return fleetArt(item.id.slice(STORAGE.length));
  return { place: item.panelId === 'reprocessing' ? 'refinery' : 'factory' };
}
