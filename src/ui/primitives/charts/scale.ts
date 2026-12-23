/** <summary>A chart's scale: where it starts and ends, and the round values marked on it.</summary> */
export interface ChartScale {
  low: number;
  high: number;
  ticks: number[];
}

/** <summary>A scale with round marks that covers a range of values.</summary>
 * <param name="marks">About how many marks to aim for.</param> */
export function chartScale(low: number, high: number, marks = 3): ChartScale {
  const spread = high - low || Math.abs(high) || 1;
  const rough = spread / marks;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(factor => factor * power).find(size => size >= rough * 0.999) ?? 10 * power;
  const from = Math.floor(low / step + 1e-9) * step;
  const to = Math.max(from + step, Math.ceil(high / step - 1e-9) * step);
  const count = Math.round((to - from) / step);
  return { low: from, high: to, ticks: Array.from({ length: count + 1 }, (_, index) => { const value = from + index * step; return Math.abs(value) < step / 1e6 ? 0 : value; }) };
}

/** <summary>Where a value sits on a scale, 0 at its top and 100 at its bottom.</summary> */
export function placeOn(scale: ChartScale, value: number): number {
  return ((scale.high - value) / (scale.high - scale.low)) * 100;
}

/** <summary>One band of a flow chart as laid out: its edge on the outside, its edge at the middle, and where its label goes, all in percent of the height.</summary> */
export interface FlowBand {
  id: string;
  height: number;
  outer: number;
  inner: number;
  middle: number;
}

/** <summary>Lays out one side of a flow chart so that labels never touch.</summary>
 * <param name="values">The amounts, in the order they are drawn from the top.</param>
 * <param name="whole">The amount the full height stands for.</param>
 * <param name="tall">The height of the whole amount in percent.</param>
 * <param name="gap">The least distance between two labels in percent.</param>
 * <returns>The bands, and how far down the last one reaches.</returns> */
function placeSide(values: ReadonlyArray<{ id: string; value: number }>, whole: number, tall: number, gap: number): { bands: FlowBand[]; end: number } {
  let bottom = -3;
  let center = gap * 0.45 - gap;
  let inner = 50 - tall / 2;
  const bands = values.map(({ id, value }) => {
    const height = (value / whole) * tall;
    center = Math.max(center + gap, bottom + 3 + height / 2);
    bottom = center + height / 2;
    const band = { id, height, outer: center - height / 2, inner, middle: center };
    inner += height;
    return band;
  });
  return { bands, end: Math.max(bottom, center + gap * 0.45) };
}

/** <summary>Lays out both sides of a flow chart, shrinking the bands until every label fits.</summary> */
export function layoutFlow(left: ReadonlyArray<{ id: string; value: number }>, right: ReadonlyArray<{ id: string; value: number }>, gap = 13): { left: FlowBand[]; right: FlowBand[]; tall: number } {
  const total = (side: ReadonlyArray<{ value: number }>) => side.reduce((sum, entry) => sum + entry.value, 0);
  const whole = Math.max(total(left), total(right), 1);
  const spacing = Math.min(gap, 98 / Math.max(1, left.length, right.length));
  let tall = 62;
  let sides = [placeSide(left, whole, tall, spacing), placeSide(right, whole, tall, spacing)];
  while (tall > 14 && Math.max(sides[0].end, sides[1].end) > 100) {
    tall -= 2;
    sides = [placeSide(left, whole, tall, spacing), placeSide(right, whole, tall, spacing)];
  }
  const [a, b] = sides.map(({ bands, end }) => bands.map(band => ({ ...band, outer: band.outer + (100 - end) / 2, middle: band.middle + (100 - end) / 2 })));
  return { left: a, right: b, tall };
}
