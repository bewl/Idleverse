import { goodPicture } from '@/ui/primitives/goodPictures';
import { placePicture, type PlaceId } from '@/ui/primitives/placePictures';
import { cx } from '@/ui/primitives/status';

/** <summary>The picture of a good, fitted inside a square of the given size. Decorative; its name belongs beside it.</summary> */
export function GoodArt({ resourceId, size, className }: { resourceId: string; size: number; className?: string }) {
  const picture = goodPicture(resourceId);
  return (
    <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
      {picture && <img src={picture.src} width={picture.width} height={picture.height} alt="" draggable={false} className="h-full w-full select-none object-contain" />}
    </span>
  );
}

/** <summary>The picture of a building or a line of work, fitted inside a box of the given width and height. Decorative; its name belongs beside it.</summary> */
export function PlaceArt({ place, width, height = width, className }: { place: PlaceId; width: number; height?: number; className?: string }) {
  const picture = placePicture(place, width);
  return (
    <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center', className)} style={{ width, height }}>
      <img src={picture.src} width={picture.width} height={picture.height} alt="" draggable={false} className="h-full w-full select-none object-contain" />
    </span>
  );
}
