import type { StarSystem } from '@/types/galaxy.types';
import { useGameStore } from '@/stores/gameStore';
import { marketSize } from '@/game/systems/market/marketStock';

const sizes = new WeakMap<StarSystem, number>();

/** <summary>A system's market size, remembered, so the map can decide each frame which of two colliding names to keep.</summary> */
export function marketSizeOf(system: StarSystem): number {
  const known = sizes.get(system);
  if (known !== undefined) return known;
  const size = marketSize(useGameStore.getState().state.galaxy.seed, system.id);
  sizes.set(system, size);
  return size;
}
