import { Sketch, type Point, type Weight } from '@/game/tree/layout/kit';

const UNIT = 44;

type Spot = readonly [x: number, y: number];

/** <summary>Draws the Trader tree: a wide network of routes that run flat, upright or at forty-five degrees, between nested diamonds and ringed hubs. Turning it half round gives the same network, except for its markets.</summary> */
export function draw(): Sketch {
  const sketch = new Sketch(58);
  const at = ([x, y]: Spot, side = 1): Point => [side * x * UNIT, side * y * UNIT];
  const both = (weight: Weight, ...spots: Spot[]) => {
    for (const side of [1, -1]) sketch.line(weight, spots.map(spot => at(spot, side)));
  };
  const diamond = ([x, y]: Spot, reach: number): Spot[] => [[x, y - reach], [x + reach, y], [x, y + reach], [x - reach, y], [x, y - reach]];
  const market = (center: Spot, reach: number, inner: number) => {
    const outside = diamond(center, reach);
    const inside = diamond(center, inner);
    both('main', ...outside);
    both('web', ...inside);
    for (let i = 0; i < 4; i++) both('web', outside[i], inside[i]);
  };

  sketch.part('core');
  const hubs = ([[-2, -3], [2, -3], [4, 0], [2, 3], [-2, 3], [-4, 0]] as const).map(spot => at(spot));
  sketch.mark('start', ...hubs);
  sketch.loop('main', hubs, { bare: true });
  for (const reach of [0.8, 1.6]) sketch.ornament(diamond([0, 0], reach).map(spot => at(spot)));
  sketch.ornament([at([-2.6, 0]), at([2.6, 0])]);
  sketch.ornament([at([0, -2]), at([0, 2])]);

  sketch.part('poles');
  market([0, -9], 4, 2);
  both('main', [2, -3], [0, -5]);
  both('main', [-2, -3], [0, -5]);

  sketch.part('trunks');
  both('main', [2, -3], [6, -7], [9, -7]);
  both('main', [15, -7], [16, -7], [19, -4]);
  both('main', [2, 3], [6, 7], [9, 7]);
  both('main', [15, 7], [16, 7], [19, 4]);
  both('main', [4, 0], [9, 0]);
  both('web', [9, 0], [15, 0]);
  both('web', [4, -9], [6, -7]);
  both('web', [4, 9], [6, 7]);

  sketch.part('exchange');
  for (const side of [1, -1]) {
    sketch.arc('main', at([12, -7], side), 3 * UNIT, 0, 360);
    sketch.arc('web', at([12, -7], side), 1.5 * UNIT, 0, 360);
  }
  both('web', [9, -7], [15, -7]);
  both('web', [12, -10], [12, -4]);

  sketch.part('bazaar');
  market([12, 7], 3, 1.5);
  both('web', [10.5, 7], [13.5, 7]);
  both('web', [12, 5.5], [12, 8.5]);

  sketch.part('crossroads');
  both('web', ...diamond([12, 0], 3));
  both('web', [12, -4], [12, -3]);
  both('web', [12, 3], [12, 4]);
  both('web', [4, 0], [7, -3], [12, -3]);
  both('web', [4, 0], [7, 3], [12, 3]);
  both('web', [7, -3], [7, -7]);
  both('web', [7, 3], [7, 7]);

  sketch.part('port');
  market([19, 0], 4, 2);

  sketch.part('express');
  both('main', [4, -9], [7, -12], [17, -12], [21, -8], [21, -6], [24, -3], [24, 3], [21, 6], [21, 8], [17, 12], [7, 12], [4, 9]);
  both('web', [12, -12], [12, -10]);
  both('web', [12, 12], [12, 10]);
  both('web', [19, -4], [21, -6]);
  both('web', [19, 4], [21, 6]);
  both('web', [23, 0], [24, 0]);
  both('web', [22, -1], [24, -3]);

  sketch.mark('cornerstone', ...([[0, -13], [0, 13], [12, -7], [-12, 7], [12, 7], [-12, -7], [24, 0], [-24, 0], [0, -5], [0, 5], [21, -6], [-21, 6], [17, 12], [-17, -12], [12, 0]] as const).map(spot => at(spot)));
  return sketch;
}
