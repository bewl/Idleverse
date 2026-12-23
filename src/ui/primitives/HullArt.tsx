import type { ShipClass } from '@/types/game.types';
import { hullArtHeight, hullPicture } from '@/ui/primitives/hullPictures';
import { cx } from '@/ui/primitives/status';

interface HullArtProps {
  shipClass: ShipClass;
  width: number;
  label?: string;
  className?: string;
}

/** <summary>The picture of a hull class at a fixed width. Decorative unless a label is given.</summary> */
export function HullArt({ shipClass, width, label, className }: HullArtProps) {
  return (
    <img
      src={hullPicture(shipClass, width).src}
      width={width}
      height={Math.round(hullArtHeight(shipClass, width))}
      alt={label ?? ''}
      draggable={false}
      className={cx('block shrink-0 select-none', className)}
    />
  );
}
