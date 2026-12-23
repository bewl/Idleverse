import { hullPicture } from '@/ui/primitives/hullPictures';
import { placePicture } from '@/ui/primitives/placePictures';
import type { ShipClass } from '@/types/game.types';

const loaded = new Map<string, HTMLImageElement>();

function imageOf(src: string): HTMLImageElement | null {
  let image = loaded.get(src);
  if (!image) {
    image = new Image();
    image.src = src;
    loaded.set(src, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

/** <summary>The station picture for the chart, or null until it has loaded.</summary> */
export function stationImage(): HTMLImageElement | null {
  return imageOf(placePicture('station', 60).src);
}

/** <summary>The picture of a hull class for the chart, or null until it has loaded.</summary> */
export function hullImage(shipClass: ShipClass): HTMLImageElement | null {
  return imageOf(hullPicture(shipClass, 60).src);
}
