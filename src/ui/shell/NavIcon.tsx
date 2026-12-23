export type NavIconId = 'command' | 'produce' | 'earn' | 'paths' | 'grow' | 'hq';

interface Plate {
  d: string;
  fill: string;
  opacity?: number;
}

const ICONS: Record<NavIconId, Plate[]> = {
  command: [
    { d: 'M23 4V34L15 38L13 30Z', fill: '#d3d6d5' },
    { d: 'M25 4V34L33 38L35 30Z', fill: '#7c858c' },
    { d: 'M10 24L12 41L4 44V34Z', fill: '#7c858c' },
    { d: 'M38 24L36 41L44 44V34Z', fill: '#434c54' },
    { d: 'M18 40L24 37L30 40V44H18Z', fill: '#f29a38' },
  ],
  produce: [
    { d: 'M8 4H40V11L34 17H14L8 11Z', fill: '#d3d6d5' },
    { d: 'M14 17H34L32 20H16Z', fill: '#7c858c' },
    { d: 'M13 24H35L38 31H10Z', fill: '#f29a38' },
    { d: 'M4 14H6.5V34H4Z', fill: '#7c858c' },
    { d: 'M41.5 14H44V34H41.5Z', fill: '#7c858c' },
    { d: 'M4 36H44V40L40 44H8L4 40Z', fill: '#d3d6d5' },
  ],
  earn: [
    { d: 'M4 36L9 30H31L26 36Z', fill: '#7c858c' },
    { d: 'M4 38H26V44H4Z', fill: '#434c54' },
    { d: 'M28 37.5L33 31.5V38L28 44Z', fill: '#434c54' },
    { d: 'M9 23L14 17H36L31 23Z', fill: '#d3d6d5' },
    { d: 'M9 25H31V28.5H9Z', fill: '#7c858c' },
    { d: 'M33 24.5L38 18.5V25L33 31Z', fill: '#434c54' },
    { d: 'M16 10L21 4H43L38 10Z', fill: '#f29a38' },
    { d: 'M16 12H38V15.5H16Z', fill: '#f29a38', opacity: 0.7 },
    { d: 'M40 11.5L45 5.5V12L40 18Z', fill: '#f29a38', opacity: 0.45 },
  ],
  paths: [
    { d: 'M4 21H14V27H4Z', fill: '#d3d6d5' },
    { d: 'M16 21H22L26 24L22 27H16Z', fill: '#d3d6d5' },
    { d: 'M24 20.5L30 9H36V13H32.5L27 23Z', fill: '#f29a38' },
    { d: 'M28.5 22.2H32V25.8H28.5L27 24Z', fill: '#7c858c' },
    { d: 'M24 27.5L27 25L31.5 35H34V39H29Z', fill: '#7c858c' },
    { d: 'M38 5H44L46 8V14L44 17H38Z', fill: '#f29a38' },
    { d: 'M34 20H40L42 22V26L40 28H34Z', fill: '#d3d6d5' },
    { d: 'M36 33H42L44 35V39L42 41H36Z', fill: '#434c54' },
    { d: 'M4 30H10V33H4ZM4 15H10V18H4Z', fill: '#434c54' },
  ],
  grow: [
    { d: 'M4 32H16V44H7L4 41Z', fill: '#d3d6d5' },
    { d: 'M4 20H25L28 23V44H19V29H4Z', fill: '#7c858c' },
    { d: 'M4 8H20V17H4Z', fill: '#434c54' },
    { d: 'M23 8H36L40 12V17H23Z', fill: '#f29a38' },
    { d: 'M31 20H40V31H31Z', fill: '#f29a38' },
    { d: 'M31 34H40V44H31Z', fill: '#434c54' },
  ],
  hq: [
    { d: 'M16 7H32L38 13L34 16L30 12.5H18L14 16L10 13Z', fill: '#d3d6d5' },
    { d: 'M8.5 15L12.5 18V30L8.5 33L6 30V18Z', fill: '#7c858c' },
    { d: 'M39.5 15L35.5 18V30L39.5 33L42 30V18Z', fill: '#434c54' },
    { d: 'M10 35L14 32L18 35.5H30L34 32L38 35L32 41H16Z', fill: '#f29a38' },
    { d: 'M20 2H28V5H20ZM20 43H28V46H20Z', fill: '#7c858c' },
    { d: 'M1 20H4V28H1ZM44 20H47V28H44Z', fill: '#7c858c' },
    { d: 'M22 14.5H26V17.5H22ZM22 30.5H26V33.5H22ZM14.5 22H17.5V26H14.5ZM30.5 22H33.5V26H30.5Z', fill: '#7c858c' },
    { d: 'M21 19H27L29 21V27L27 29H21L19 27V21Z', fill: '#d3d6d5' },
  ],
};

/** <summary>One of the armor-plate icons of the main navigation.</summary> */
export function NavIcon({ id, size = 28 }: { id: NavIconId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {ICONS[id].map(plate => (
        <path key={plate.d} d={plate.d} fill={plate.fill} opacity={plate.opacity} />
      ))}
    </svg>
  );
}
