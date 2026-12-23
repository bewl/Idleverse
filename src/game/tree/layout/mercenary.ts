import { Sketch, type Point, type Stroke, type Weight } from '@/game/tree/layout/kit';

const SIDE = 44;
const ROW = SIDE * Math.sqrt(3) / 2;
const WIDE = { gap: 76 };

type Spot = readonly [half: number, row: number];

const at = ([half, row]: Spot, side = 1): Point => [side * half * SIDE / 2, row * ROW];

/** <summary>Draws the Mercenary tree: a shield of nested triangles. Every line follows a grid of equal triangles, so ways run flat or at sixty degrees, and both flanks mirror each other.</summary> */
export function draw(): Sketch {
  const sketch = new Sketch(52);
  const both = (weight: Weight, spots: readonly Spot[], options?: Partial<Pick<Stroke, 'gap'>>) => {
    for (const side of [1, -1]) sketch.line(weight, spots.map(spot => at(spot, side)), options);
  };
  const nested = (outer: readonly Spot[], inner: readonly Spot[], weight: Weight = 'web') => {
    both(weight, [...outer, outer[0]]);
    both('web', [...inner, inner[0]]);
    outer.forEach((corner, i) => both('web', [corner, inner[i]], WIDE));
  };

  sketch.part('core');
  const hubs = ([[-4, -4], [4, -4], [8, 0], [4, 4], [-4, 4], [-8, 0]] as const).map(spot => at(spot));
  sketch.mark('start', ...hubs);
  sketch.loop('main', hubs, { bare: true });
  sketch.ornament([[0, -4], [3, 2], [-3, 2]].map(([half, row]) => at([half, row])), true);
  sketch.ornament([[0, -2], [1.5, 1], [-1.5, 1]].map(([half, row]) => at([half, row])), true);
  for (const end of [[0, -4], [3, 2], [-3, 2]] as const) sketch.ornament([[0, 0], at(end)]);

  sketch.part('crown');
  both('main', [[4, -4], [0, -8]]);
  both('main', [[0, -16], [14, -2]]);
  sketch.line('web', [at([0, -8]), at([0, -16])], WIDE);
  both('web', [[0, -12], [8, -4]]);
  both('web', [[4, -4], [12, -4], [8, 0]]);
  both('web', [[6, -10], [20, -10]]);
  both('web', [[10, -10], [13, -13], [16, -10]]);
  both('web', [[14, -10], [18, -6], [21, -9]]);

  sketch.part('wing');
  nested([[18, -12], [42, -12], [30, 0]], [[24, -10], [36, -10], [30, -4]], 'main');
  for (const corner of [[24, -10], [36, -10], [30, -4]] as const) both('web', [corner, [30, -8]], WIDE);

  sketch.part('blade');
  both('main', [[42, -12], [46, -12], [36, -2], [32, -2]]);
  for (const row of [-9, -5]) both('web', [[30 - row, row], [34 - row, row]]);

  sketch.part('flank');
  both('main', [[8, 0], [30, 0]]);
  nested([[18, -6], [24, 0], [12, 0]], [[18, -4], [21, -1], [15, -1]]);
  nested([[18, 6], [12, 0], [24, 0]], [[18, 4], [15, 1], [21, 1]]);

  sketch.part('guard');
  both('main', [[30, 0], [24, 6], [18, 6], [14, 10], [6, 10]]);
  both('web', [[27, 3], [21, 3]]);
  both('web', [[18, 6], [6, 6]]);
  both('web', [[8, 0], [14, 6], [10, 10]]);

  sketch.part('spear');
  both('main', [[10, 6], [0, 16]]);
  both('web', [[4, 4], [10, 10]]);
  both('main', [[4, 4], [0, 8], [4, 12]]);
  sketch.line('web', [at([0, 8]), at([0, 16])], WIDE);
  sketch.line('web', [at([-4, 12]), at([4, 12])]);

  sketch.mark('cornerstone', at([0, -16]), at([0, 8]), at([0, 16]));
  for (const side of [1, -1]) sketch.mark('cornerstone', ...([[18, -12], [46, -12], [30, -8], [24, 6], [13, -13], [14, 10]] as const).map(spot => at(spot, side)));
  return sketch;
}
