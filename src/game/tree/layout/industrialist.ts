import { Sketch, type Point, type Weight } from '@/game/tree/layout/kit';

const UNIT = 44;
const CELL = 46;
const HALF_CELL = CELL * Math.sqrt(3) / 2;

type Spot = readonly [x: number, y: number];

const at = ([x, y]: Spot): Point => [x * UNIT, y * UNIT];

/** <summary>Draws the Industrialist tree: a plant of separate modules, such as chips, racks and honeycombs, joined by ducts that only run flat or upright.</summary> */
export function draw(): Sketch {
  const sketch = new Sketch(58);
  const duct = (weight: Weight, ...spots: Spot[]) => sketch.line(weight, spots.map(at));
  const box = (weight: Weight, left: number, top: number, right: number, bottom: number) => duct(weight, [left, top], [right, top], [right, bottom], [left, bottom], [left, top]);
  const comb = ([left, top]: Point, rows: readonly (readonly [shift: number, count: number])[]) => {
    rows.forEach(([shift, count], row) => {
      for (let i = 0; i < count; i++) {
        const x = left + (shift + i * 2 + 1) * HALF_CELL;
        const y = top + CELL + row * CELL * 1.5;
        sketch.loop('web', [[x, y - CELL], [x + HALF_CELL, y - CELL / 2], [x + HALF_CELL, y + CELL / 2], [x, y + CELL], [x - HALF_CELL, y + CELL / 2], [x - HALF_CELL, y - CELL / 2]], { gap: CELL * 2 });
      }
    });
    return { across: (steps: number) => left + steps * HALF_CELL, down: (steps: number) => top + steps * CELL / 2 };
  };

  sketch.part('core');
  const hubs = ([[-2, -3], [2, -3], [4, 0], [2, 3], [-2, 3], [-4, 0]] as const).map(at);
  sketch.mark('start', ...hubs);
  sketch.loop('main', hubs, { bare: true });
  for (const half of [0.7, 1.4]) sketch.ornament(([[-half, -half], [half, -half], [half, half], [-half, half]] as const).map(at), true);
  for (const pin of [-0.7, 0, 0.7]) {
    sketch.ornament([at([pin, -1.4]), at([pin, -2])]);
    sketch.ornament([at([pin, 1.4]), at([pin, 2])]);
    sketch.ornament([at([-1.4, pin]), at([-2, pin])]);
    sketch.ornament([at([1.4, pin]), at([2, pin])]);
  }

  sketch.part('frame');
  for (const side of [-1, 1]) {
    duct('main', [side * 2, -3], [side * 2, -7]);
    duct('main', [side * 2, 3], [side * 2, 8]);
    duct('main', [side * 4, 0], [side * 10, 0]);
    duct('web', [side * 7, -2], [side * 10, -2]);
    duct('web', [side * 7, 2], [side * 10, 2]);
  }
  duct('main', [-5, -6], [5, -6], [5, -4], [7, -4], [7, 4], [5, 4], [5, 6], [-5, 6], [-5, 4], [-7, 4], [-7, -4], [-5, -4], [-5, -6]);

  sketch.part('press');
  box('main', -3, -13, 3, -7);
  box('web', -1.5, -11.5, 1.5, -8.5);
  duct('web', [0, -13], [0, -7]);
  duct('web', [-3, -10], [3, -10]);

  sketch.part('west comb');
  const west = comb([-18 * UNIT, -10 * UNIT - 138], [[1, 3], [0, 4], [1, 3]]);
  sketch.line('main', [[west.across(8), west.down(6)], [-3 * UNIT, west.down(6)]]);
  sketch.line('web', [[west.across(7), west.down(9)], [-5 * UNIT, west.down(9)], at([-5, -6])]);
  for (const step of [2, 6]) sketch.line('main', [[west.across(step), west.down(10)], [west.across(step), -4 * UNIT]]);

  sketch.part('west chip');
  box('main', -18, -4, -10, 4);
  box('web', -16, -2, -12, 2);
  duct('web', [-18, 0], [-10, 0]);
  duct('web', [-14, -4], [-14, 4]);
  duct('main', [-18, -2], [-21, -2], [-21, 2], [-18, 2]);
  duct('web', [-21, 0], [-18, 0]);

  sketch.part('south comb');
  const south = comb([-17 * UNIT, 10 * UNIT - 161], [[0, 4], [1, 3], [2, 2]]);
  for (const step of [1, 5]) sketch.line('main', [[south.across(step), south.down(0)], [south.across(step), 4 * UNIT]]);
  sketch.line('web', [[south.across(8), south.down(3)], [-5 * UNIT, south.down(3)], at([-5, 6])]);
  sketch.line('main', [[south.across(6), south.down(7)], at([-4, 10])]);

  sketch.part('rack');
  box('main', -4, 8, 4, 12);
  duct('web', [-4, 10], [4, 10]);
  for (const x of [-2, 0, 2]) duct('web', [x, 8], [x, 12]);

  sketch.part('sink');
  box('main', 10, -3, 19, 3);
  duct('web', [13, -3], [13, 3]);
  duct('web', [16, -3], [16, 3]);
  duct('web', [10, 0], [19, 0]);

  sketch.part('yard');
  for (const x of [10, 11.5, 13, 14.5, 16]) duct('web', [x, -12], [x, -6]);
  for (const y of [-12, -10.5]) duct('web', [10, y], [16, y]);
  for (const y of [-9, -7.5, -6]) duct('web', [10, y], [19, y]);
  duct('web', [17.5, -9], [17.5, -6]);
  duct('main', [19, -9], [19, -3]);
  duct('main', [3, -9], [10, -9]);
  duct('main', [13, -6], [13, -3]);

  sketch.part('east comb');
  const east = comb([13 * UNIT - 2 * HALF_CELL, 10 * UNIT - 138], [[1, 2], [0, 3], [1, 4], [2, 3]]);
  sketch.line('main', [at([13, 3]), [east.across(2), east.down(0)]]);
  sketch.line('main', [at([4, 10]), [east.across(0), east.down(6)]]);
  sketch.line('main', [at([19, 3]), [19 * UNIT, east.down(4)], [east.across(6), east.down(4)]]);

  sketch.mark('cornerstone', ...([[-3, -13], [0, -10], [-14, 0], [-21, -2], [-21, 2], [0, 12], [0, 6], [19, 0], [13, 0], [16, -12], [19, -9]] as const).map(at));
  sketch.mark('cornerstone', [west.across(2), west.down(0)], [south.across(5), south.down(10)], [east.across(9), east.down(9)], [east.across(3), east.down(9)]);
  return sketch;
}
