import type { HullPicture } from '@/ui/primitives/hullPictures';
import factory from '@/assets/places/factory.webp';
import factorySmall from '@/assets/places/factory-small.webp';
import refinery from '@/assets/places/refinery.webp';
import refinerySmall from '@/assets/places/refinery-small.webp';
import station from '@/assets/places/station.webp';
import stationSmall from '@/assets/places/station-small.webp';
import lab from '@/assets/places/lab.webp';
import labSmall from '@/assets/places/lab-small.webp';
import routes from '@/assets/places/routes.webp';
import routesSmall from '@/assets/places/routes-small.webp';
import forecast from '@/assets/places/forecast.webp';
import forecastSmall from '@/assets/places/forecast-small.webp';
import intel from '@/assets/places/intel.webp';
import intelSmall from '@/assets/places/intel-small.webp';
import explore from '@/assets/places/explore.webp';
import exploreSmall from '@/assets/places/explore-small.webp';
import combat from '@/assets/places/combat.webp';
import combatSmall from '@/assets/places/combat-small.webp';

const PICTURES = {
  factory: { large: { src: factory, width: 522, height: 390 }, small: { src: factorySmall, width: 223, height: 167 } },
  refinery: { large: { src: refinery, width: 360, height: 402 }, small: { src: refinerySmall, width: 155, height: 173 } },
  station: { large: { src: station, width: 523, height: 346 }, small: { src: stationSmall, width: 223, height: 149 } },
  lab: { large: { src: lab, width: 494, height: 402 }, small: { src: labSmall, width: 211, height: 173 } },
  routes: { large: { src: routes, width: 522, height: 246 }, small: { src: routesSmall, width: 192, height: 110 } },
  forecast: { large: { src: forecast, width: 523, height: 340 }, small: { src: forecastSmall, width: 193, height: 148 } },
  intel: { large: { src: intel, width: 468, height: 413 }, small: { src: intelSmall, width: 201, height: 177 } },
  explore: { large: { src: explore, width: 522, height: 224 }, small: { src: exploreSmall, width: 192, height: 110 } },
  combat: { large: { src: combat, width: 522, height: 256 }, small: { src: combatSmall, width: 192, height: 118 } },
} satisfies Record<string, { large: HullPicture; small: HullPicture }>;

export type PlaceId = keyof typeof PICTURES;

const SMALL_BELOW = 120;

/** <summary>The picture of a building or a line of work at a given width: a simplified drawing at small sizes, the detailed one above that.</summary> */
export function placePicture(place: PlaceId, width: number): HullPicture {
  return width < SMALL_BELOW ? PICTURES[place].small : PICTURES[place].large;
}
