import type { ShipClass } from '@/types/game.types';
import { goodPicture } from '@/ui/primitives/goodPictures';
import { hullPicture } from '@/ui/primitives/hullPictures';
import { placePicture, type PlaceId } from '@/ui/primitives/placePictures';
import { cx } from '@/ui/primitives/status';

/** <summary>Names a picture: a building or line of work, a good, or a hull class.</summary> */
export type ArtRef = { place: PlaceId } | { good: string } | { hull: ShipClass };

/** <summary>Any of the game's pictures, fitted inside a box of the given width and height. Decorative; its name belongs beside it.</summary> */
export function ArtPicture({ art, width, height = width, className }: { art: ArtRef; width: number; height?: number; className?: string }) {
  const picture = 'place' in art ? placePicture(art.place, width) : 'hull' in art ? hullPicture(art.hull, width) : goodPicture(art.good);
  return (
    <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center', className)} style={{ width, height }}>
      {picture && <img src={picture.src} width={picture.width} height={picture.height} alt="" draggable={false} className="h-full w-full select-none object-contain" />}
    </span>
  );
}
