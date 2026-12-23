import type { FleetHullCount } from '@/game/selectors/fleets';
import { FORMATION_HEIGHT, FORMATION_WIDTH, layoutFormation } from '@/ui/features/fleets/formation';
import { hullPicture } from '@/ui/primitives/hullPictures';

const across = (value: number) => `${(value / FORMATION_WIDTH) * 100}%`;
const down = (value: number) => `${(value / FORMATION_HEIGHT) * 100}%`;

/** <summary>The picture at the top of an open fleet card: the fleet's ships in formation, with a count of any that did not fit.</summary> */
export function FleetFormation({ hulls }: { hulls: FleetHullCount[] }) {
  const { ships, hidden } = layoutFormation(hulls);
  return (
    <div aria-hidden="true" className="absolute inset-y-0 right-0 mx-auto w-full" style={{ maxWidth: FORMATION_WIDTH }}>
      {ships.map((ship, index) => (
        <img
          key={index}
          src={hullPicture(ship.shipClass, ship.width, ship.detail).src}
          alt=""
          draggable={false}
          className="absolute max-w-none select-none"
          style={{ left: across(ship.x), top: down(ship.y), width: across(ship.width) }}
        />
      ))}
      {hidden > 0 && (
        <span className="absolute bottom-2 right-3 rounded-md bg-surface-950/80 px-2 py-0.5 font-ui text-ui-xs text-ink">
          +<span className="font-num">{hidden}</span> more
        </span>
      )}
    </div>
  );
}
