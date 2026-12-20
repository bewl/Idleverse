import type { ShipClass } from '@/types/game.types';

const HULL_LABELS: Record<ShipClass, string> = {
  shuttle: 'Shuttle',
  frigate: 'Frigate',
  'mining-frigate': 'Mining frigate',
  destroyer: 'Destroyer',
  cruiser: 'Cruiser',
  battleship: 'Battleship',
  exhumer: 'Exhumer',
  hauler: 'Hauler',
};

/** <summary>Human-readable name for a hull class.</summary> */
export function hullLabel(shipClass: ShipClass): string {
  return HULL_LABELS[shipClass] ?? shipClass;
}
