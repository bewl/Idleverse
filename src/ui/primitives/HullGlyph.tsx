import type { ShipClass } from '@/types/game.types';
import { STATUS_TOKENS, cx, type Status } from '@/ui/primitives/status';

const HULL_PATHS: Record<ShipClass, { body: string; detail?: string }> = {
  shuttle: { body: 'M12 12 19 8h13l6 4-6 4H19z' },
  frigate: { body: 'M6 12 18 6l22 5 4 1-4 1-22 5z', detail: 'M18 6v12' },
  'mining-frigate': { body: 'M4 12 14 6h16l10 4 4 2-4 2-10 4H14z', detail: 'M18 6l4-5 4 5M18 18l4 5 4-5' },
  destroyer: { body: 'M2 12 12 7l16-2 18 7-18 7-16-2z', detail: 'M12 7v10M28 5v14' },
  cruiser: { body: 'M2 12 10 5h20l16 5 2 2-2 2-16 5H10z', detail: 'M10 12h26M10 5v14' },
  battleship: { body: 'M1 12 8 3h26l12 6 2 3-2 3-12 6H8z', detail: 'M8 12h30M8 3v18M22 3v18' },
  exhumer: { body: 'M3 12 12 5h20l11 5 3 2-3 2-11 5H12z', detail: 'M15 5l3-4 3 4M24 5l3-4 3 4M15 19l3 4 3-4M24 19l3 4 3-4' },
  hauler: { body: 'M3 8h31l8 2 3 2-3 2-8 2H3z', detail: 'M12 8v8M21 8v8M30 8v8' },
};

const HULL_SCALE: Record<ShipClass, number> = {
  shuttle: 0.7,
  frigate: 0.85,
  'mining-frigate': 1,
  destroyer: 1.1,
  hauler: 1.15,
  cruiser: 1.3,
  exhumer: 1.35,
  battleship: 1.6,
};

interface HullGlyphProps {
  shipClass: ShipClass;
  status?: Status;
  size?: number;
  scaled?: boolean;
  label?: string;
  className?: string;
}

/** <summary>Line drawing of a hull class, tinted by status. Decorative unless a label is given.</summary> */
export function HullGlyph({ shipClass, status = 'active', size = 34, scaled = false, label, className }: HullGlyphProps) {
  const paths = HULL_PATHS[shipClass] ?? HULL_PATHS.frigate;
  const width = Math.round(size * (scaled ? HULL_SCALE[shipClass] ?? 1 : 1));
  return (
    <svg
      viewBox="0 0 48 24"
      width={width}
      height={width / 2}
      className={cx('shrink-0', STATUS_TOKENS[status].text, className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={paths.body} fill="currentColor" fillOpacity={0.16} stroke="currentColor" strokeWidth={48 / width * 1.2} strokeLinejoin="round" />
      {paths.detail && <path d={paths.detail} fill="none" stroke="currentColor" strokeWidth={48 / width * 0.9} strokeLinecap="round" />}
    </svg>
  );
}
