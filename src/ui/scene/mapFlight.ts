/** <summary>A camera on either map: how it is turned, how far it is from the point it looks at, and that point.</summary> */
export interface MapCamera {
  theta: number;
  phi: number;
  dist: number;
  tx: number;
  ty: number;
  tz: number;
}

/**
 * <summary>The galaxy camera part of the way into or out of a system. Distance changes by an even ratio, speeding up on the way in and slowing down on the way out, so the movement carries on across both maps.</summary>
 * <param name="from">Where the flight starts.</param>
 * <param name="to">Where it ends.</param>
 * <param name="time">How much of the time has passed, from 0 to 1.</param>
 * <param name="direction">Whether the camera is going into a system or coming out of one.</param>
 * <returns>The camera at that moment.</returns>
 */
export function flightCamera(from: MapCamera, to: MapCamera, time: number, direction: 'in' | 'out'): MapCamera {
  const share = direction === 'in' ? time * time : 1 - (1 - time) ** 2;
  const slide = 1 - (1 - time) ** 3;
  const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
  return {
    theta: mix(from.theta, to.theta, share),
    phi: mix(from.phi, to.phi, share),
    dist: Math.exp(mix(Math.log(from.dist), Math.log(to.dist), share)),
    tx: mix(from.tx, to.tx, slide),
    ty: mix(from.ty, to.ty, slide),
    tz: mix(from.tz, to.tz, slide),
  };
}

/** <summary>A zoom the camera is still easing towards.</summary> */
export interface ZoomGoal {
  dist: number;
  /** <summary>The point that stays put on screen, or null for the middle.</summary> */
  anchor: [number, number, number] | null;
  /** <summary>True while closing in on a system, which also draws its star towards the middle.</summary> */
  closing: boolean;
}

const CENTRING = 1.6;
const EASE_PER_SECOND = 10;
const CLOSE_ENOUGH = 0.002;
const WIDEST_AT = 30;
const TIGHTEST_AT = 4.5;
const TIGHTEST = 0.3;
const WIDEST = 2;
const PULL = 0.25;

/**
 * <summary>Moves a camera one frame closer to its zoom goal.</summary>
 * <param name="camera">The camera now.</param>
 * <param name="goal">Where the zoom is heading.</param>
 * <param name="seconds">Time since the last frame, or Infinity to arrive at once.</param>
 * <returns>The camera for this frame, and whether the goal is reached.</returns>
 */
export function easeZoom(camera: MapCamera, goal: ZoomGoal, seconds: number): { camera: MapCamera; done: boolean } {
  const left = Math.log(goal.dist / camera.dist);
  const step = left * (1 - Math.exp(-seconds * EASE_PER_SECOND));
  const done = Math.abs(left - step) < CLOSE_ENOUGH;
  const dist = done ? goal.dist : camera.dist * Math.exp(step);
  if (!goal.anchor) return { camera: { ...camera, dist }, done };
  const kept = dist / camera.dist;
  const [x, y, z] = goal.anchor;
  let share = goal.closing && kept < 1 ? kept ** CENTRING : kept;
  if (goal.closing && kept < 1) {
    const off = Math.hypot(camera.tx - x, camera.ty - y, camera.tz - z) * share;
    const reach = dist * (TIGHTEST + (WIDEST - TIGHTEST) * Math.max(0, Math.min(1, (dist - TIGHTEST_AT) / (WIDEST_AT - TIGHTEST_AT))));
    if (off > reach) share *= 1 + (reach / off - 1) * PULL;
  }
  return { camera: { ...camera, dist, tx: x + (camera.tx - x) * share, ty: y + (camera.ty - y) * share, tz: z + (camera.tz - z) * share }, done };
}

/** <summary>Fades the panels around a map in when the camera comes back to it.</summary> */
export function fadeIn(panels: Iterable<Element>, durationMs: number): void {
  for (const panel of panels) panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: durationMs, easing: 'ease-out' });
}

/** <summary>How much one turn of the wheel zooms, the same on both maps.</summary> */
export function wheelFactor(event: Pick<WheelEvent, 'deltaY'>): number {
  return Math.exp(Math.max(-240, Math.min(240, event.deltaY)) * 0.0012);
}
