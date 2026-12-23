import type { ShipClass } from '@/types/game.types';
import battleship from '@/assets/ships/battleship.webp';
import battleshipSmall from '@/assets/ships/battleship-small.webp';
import cruiser from '@/assets/ships/cruiser.webp';
import cruiserSmall from '@/assets/ships/cruiser-small.webp';
import destroyer from '@/assets/ships/destroyer.webp';
import destroyerSmall from '@/assets/ships/destroyer-small.webp';
import exhumer from '@/assets/ships/exhumer.webp';
import exhumerSmall from '@/assets/ships/exhumer-small.webp';
import frigate from '@/assets/ships/frigate.webp';
import frigateSmall from '@/assets/ships/frigate-small.webp';
import hauler from '@/assets/ships/hauler.webp';
import haulerSmall from '@/assets/ships/hauler-small.webp';
import miningFrigate from '@/assets/ships/mining-frigate.webp';
import miningFrigateSmall from '@/assets/ships/mining-frigate-small.webp';
import shuttle from '@/assets/ships/shuttle.webp';
import shuttleSmall from '@/assets/ships/shuttle-small.webp';

export interface HullPicture {
  src: string;
  width: number;
  height: number;
}

const PICTURES: Record<ShipClass, { large: HullPicture; small: HullPicture }> = {
  shuttle: { large: { src: shuttle, width: 670, height: 406 }, small: { src: shuttleSmall, width: 192, height: 146 } },
  frigate: { large: { src: frigate, width: 670, height: 302 }, small: { src: frigateSmall, width: 192, height: 144 } },
  'mining-frigate': { large: { src: miningFrigate, width: 670, height: 354 }, small: { src: miningFrigateSmall, width: 192, height: 134 } },
  destroyer: { large: { src: destroyer, width: 670, height: 344 }, small: { src: destroyerSmall, width: 192, height: 154 } },
  hauler: { large: { src: hauler, width: 670, height: 368 }, small: { src: haulerSmall, width: 180, height: 162 } },
  cruiser: { large: { src: cruiser, width: 670, height: 328 }, small: { src: cruiserSmall, width: 182, height: 162 } },
  exhumer: { large: { src: exhumer, width: 670, height: 418 }, small: { src: exhumerSmall, width: 192, height: 148 } },
  battleship: { large: { src: battleship, width: 670, height: 354 }, small: { src: battleshipSmall, width: 188, height: 162 } },
};

const SMALL_BELOW = 130;

export type HullDetail = 'auto' | 'large';

/**
 * <summary>The picture to show for a hull class at a given width: a simplified drawing at small sizes, the detailed one above that.</summary>
 * <param name="detail">Pass large to keep the detailed drawing, seen from the same angle, at every size.</param>
 */
export function hullPicture(shipClass: ShipClass, width: number, detail: HullDetail = 'auto'): HullPicture {
  const pictures = PICTURES[shipClass] ?? PICTURES.frigate;
  return detail === 'auto' && width < SMALL_BELOW ? pictures.small : pictures.large;
}

/** <summary>The height a hull class takes up when drawn at a given width.</summary> */
export function hullArtHeight(shipClass: ShipClass, width: number, detail: HullDetail = 'auto'): number {
  const picture = hullPicture(shipClass, width, detail);
  return (width * picture.height) / picture.width;
}
