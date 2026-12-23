import { Sketch, bow, corners, polar, spiral, through, type Point, type Weight } from '@/game/tree/layout/kit';

const MIDDLE: Point = [0, 0];
const HUB = 170;
const TAIL: Point = [-520, 480];
const CREST: Point = [-212, -583];
const FAR_EAST: Point = [1000, -130];

const wheel = (angle: number, distance = 260): Point => polar([690, 300], angle, distance);
const whirl = (angle: number, distance = 210): Point => polar([720, -370], angle, distance);
const moon = (angle: number, distance = 125): Point => polar([-560, -330], angle, distance);
const nautilus = (angle: number): Point => polar([-800, 130], angle, 234 - (angle - 100) * 2 / 7);

const ENDS: readonly Point[] = [wheel(-115), wheel(207), TAIL, nautilus(100), CREST, whirl(200)];

function sweep(hub: number): number {
  const [x, y] = ENDS[hub];
  return ((Math.atan2(y, x) * 180 / Math.PI - hub * 60 + 120) % 360 + 360) % 360;
}

/** <summary>The point of a spiral arm some degrees after its hub. Every arm turns clockwise.</summary> */
function onArm(hub: number, turned: number): Point {
  const from = hub * 60 - 120;
  return spiral(MIDDLE, [from, HUB], [from + sweep(hub), Math.hypot(...ENDS[hub])])(turned / sweep(hub));
}

/** <summary>Draws the Explorer tree: six spiral arms that open into orbits of different sizes. Every way is a curve, and no two sides are alike.</summary> */
export function draw(): Sketch {
  const sketch = new Sketch(54);
  const orbit = (weight: Weight, place: (angle: number) => Point, from: number) => sketch.curve(weight, share => place(from + share * 360));
  const sweepTo = (from: Point, to: Point, bend: number, weight: Weight = 'web') => sketch.curve(weight, bow(from, to, bend / 2));

  sketch.part('core');
  const hubs = corners(MIDDLE, 6, HUB, -120);
  sketch.mark('start', ...hubs);
  sketch.loop('main', hubs, { bare: true });
  for (let i = 0; i < 6; i++) sketch.flourish(spiral(MIDDLE, [i * 60 - 200, 14], [i * 60 - 60, 118]));

  sketch.part('arms');
  for (let hub = 0; hub < 6; hub++) sketch.curve('main', share => onArm(hub, share * sweep(hub)));
  for (const hub of [0, 2, 3, 4, 5]) sweepTo(onArm(hub, hub === 3 ? 72 : 88), onArm((hub + 1) % 6, 36), 0.25);
  sweepTo(wheel(185), onArm(2, 36), 0.3);

  sketch.part('nautilus');
  sketch.curve('main', share => nautilus(100 + share * 680));
  for (const angle of [145, 215, 285, 355]) sketch.line('web', [nautilus(angle), nautilus(angle + 360)]);

  sketch.part('wheel');
  orbit('main', wheel, 65);
  orbit('web', angle => wheel(angle, 130), 10);
  for (let i = 0; i < 6; i++) sketch.curve('web', share => wheel(i * 60 + 10 + share * 55, 130 * 2 ** share));
  for (let i = 0; i < 3; i++) sketch.line('web', [wheel(0, 0), wheel(i * 120 + 10, 130)]);

  sketch.part('whirl');
  orbit('main', whirl, 45);
  for (let i = 0; i < 4; i++) sketch.curve('web', share => whirl(i * 90 - 140 + share * 95, 210 * share));

  sketch.part('moon');
  orbit('main', moon, 140);
  for (let i = 0; i < 3; i++) sketch.curve('web', share => moon(i * 120 - 60 + (1 - share) * -70, 125 * share));
  sweepTo(nautilus(285), moon(140), -0.2);
  sweepTo(nautilus(190), moon(200), 0.35);
  sketch.curve('web', through([moon(-60), [-400, -545], CREST]));
  sweepTo(moon(20), onArm(4, 88), -0.15);

  sketch.part('north');
  sketch.curve('main', through([CREST, [60, -645], [360, -620], whirl(225)]));
  sweepTo([60, -645], onArm(5, 88), -0.08);
  const ladder = bow([360, -620], onArm(5, 122), -0.125);
  sketch.curve('web', ladder);
  sweepTo(onArm(5, 122), onArm(0, 62), -0.2);
  sweepTo(whirl(135), onArm(0, 80), 0.25);

  sketch.part('east');
  sweepTo(whirl(5), FAR_EAST, -0.15, 'main');
  sweepTo(FAR_EAST, wheel(-32), -0.1, 'main');
  const passage = bow(whirl(75), wheel(-55), 0.06);
  sketch.curve('web', passage);
  sweepTo(FAR_EAST, passage(0.42), -0.15);

  sketch.part('south');
  sketch.curve('main', through([wheel(100), [320, 640], [-60, 670], [-350, 630], TAIL]));
  sweepTo(onArm(2, 62), [320, 640], 0.25);
  sweepTo(onArm(2, 88), [-60, 670], -0.1);
  const crypt = bow(onArm(2, 112), [-350, 630], -0.05);
  sketch.curve('web', crypt);
  sweepTo(onArm(4, 60), nautilus(355), 0.2);
  sweepTo(onArm(3, 66), onArm(2, 118), -0.06);

  sketch.mark('cornerstone', wheel(0, 0), whirl(0, 0), moon(0, 0), nautilus(780), TAIL, CREST, FAR_EAST, ladder(0.5), [320, 640], crypt(0.5), wheel(-55), onArm(5, 88), onArm(3, 62), nautilus(190), moon(200));
  return sketch;
}
