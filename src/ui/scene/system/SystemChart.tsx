import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { ChartKnowledge } from '@/game/galaxy/charted';
import type { StarSystem } from '@/types/galaxy.types';
import { SystemSky } from '@/ui/scene/backdropPaint';
import { CHART_EDGE, type SystemSelection } from '@/ui/scene/system/chartModel';
import { CHART_HOME, chartView, clampCamera, mixCameras, zoomAt, type ChartCamera } from '@/ui/scene/system/chartCamera';
import { hitAt, paintChart, type ChartFrame, type ChartHit, type ScreenBox } from '@/ui/scene/system/chartPaint';
import type { LaneTrader } from '@/game/selectors/systemLanes';
import { wheelFactor } from '@/ui/scene/mapFlight';
import { CROSS_OUT, galaxyCovered, systemShown, zoomLink } from '@/ui/scene/zoomLink';

/** <summary>What the view around the chart can ask of its camera.</summary> */
export interface SystemChartHandle {
  /** <summary>Pulls away from the system until the galaxy map takes over.</summary> */
  depart(durationMs: number): void;
  zoom(factor: number): void;
  reset(): void;
}

interface SystemChartProps extends Omit<ChartFrame, 'traders' | 'covers' | 'nowMs' | 'cover' | 'sky'> {
  label: string;
  system: StarSystem;
  /** <summary>Every system in the galaxy, for the sky behind the chart.</summary> */
  systems: readonly StarSystem[];
  /** <summary>Which systems the player has charted.</summary> */
  known: ChartKnowledge;
  /** <summary>True while the player is in the system; false while the chart only shows through from the galaxy map.</summary> */
  active: boolean;
  /** <summary>The NPC convoys in the system at a moment.</summary> */
  tradersAt: (nowMs: number) => LaneTrader[];
  onSelect: (selection: SystemSelection | null) => void;
  onHover: (key: string | null) => void;
  /** <summary>Called when the camera is far enough out for the galaxy map to take over. True when the player asked to leave rather than scrolled.</summary> */
  onCrossOut: (asked: boolean) => void;
}

interface Flight {
  from: ChartCamera;
  to: ChartCamera;
  startedAt: number;
  durationMs: number;
  leaving: boolean;
}

interface Drag {
  x: number;
  y: number;
  camera: ChartCamera;
  pan: boolean;
  moved: boolean;
}

const EASE_PER_SECOND = 10;
const QUIET_FRAME_MS = 40;
const COVER_CHECK_MS = 300;
const DRAG_START_PX = 4;
const TURN_PER_PX = 0.008;
const TILT_PER_PX = 0.006;
const RESET_MS = 450;
const FIRST_PAINT_DIST = 1900;
const TAKE_OVER_MS = 750;
const DEPART_DIST = CROSS_OUT * 1.05;
const SWITCH_MS = 650;
const SAME_SCROLL_MS = 350;
const SKY_STAR_SCALE = 0.45;

function calm(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function settled(a: ChartCamera, b: ChartCamera): boolean {
  return Math.abs(a.dist - b.dist) < 0.5 && Math.abs(a.theta - b.theta) < 0.0005 && Math.abs(a.phi - b.phi) < 0.0005 && Math.hypot(a.tx - b.tx, a.ty - b.ty, a.tz - b.tz) < 0.2;
}

/** <summary>The chart of one system. The controls are the galaxy map's: drag to turn, Shift+drag or middle-drag to move, scroll to zoom, all the way out to the galaxy, double-click to reset, and click to pick. Panels marked data-chart-cover inside the same parent keep labels from being placed under them.</summary> */
export const SystemChart = forwardRef<SystemChartHandle, SystemChartProps>(function SystemChart(props, handle) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const camera = useRef<ChartCamera>({ ...(props.active ? { ...CHART_HOME, dist: FIRST_PAINT_DIST } : zoomLink.last ?? CHART_HOME) });
  const steering = useRef(props.active);
  const goal = useRef<ChartCamera>({ ...CHART_HOME });
  const flight = useRef<Flight | null>(null);
  const arrivedAt = useRef(-Infinity);
  const drag = useRef<Drag | null>(null);
  const hits = useRef<ChartHit[]>([]);
  const covers = useRef<{ boxes: ScreenBox[]; checkedAt: number }>({ boxes: [], checkedAt: -Infinity });
  const redraw = useRef<() => void>(() => {});
  const shownSystem = useRef(props.chart.systemId);

  const fly = (to: ChartCamera, durationMs: number, leaving = false) => {
    goal.current = { ...to };
    if (calm()) {
      camera.current = { ...to };
      flight.current = null;
      redraw.current();
      return;
    }
    flight.current = { from: { ...camera.current }, to: { ...to }, startedAt: performance.now(), durationMs, leaving };
  };

  const settle = () => {
    if (!calm()) return;
    camera.current = { ...goal.current };
    redraw.current();
  };

  useImperativeHandle(handle, () => ({
    depart(durationMs) {
      const { theta, phi } = camera.current;
      fly({ theta, phi, dist: DEPART_DIST, tx: 0, ty: 0, tz: 0 }, durationMs, true);
    },
    zoom(factor) {
      flight.current = null;
      goal.current = zoomAt(goal.current, factor, null, CHART_EDGE);
      settle();
    },
    reset() {
      fly(CHART_HOME, RESET_MS);
    },
  }));

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frameId = 0;
    let lastStep = 0;
    let lastDraw = -Infinity;

    const sky = new SystemSky();
    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const pixelsWide = Math.round(width * ratio);
      const pixelsHigh = Math.round(height * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      const at = performance.now();
      if (at - covers.current.checkedAt > COVER_CHECK_MS) {
        const origin = canvas.getBoundingClientRect();
        const panels = canvas.parentElement?.parentElement?.querySelectorAll('[data-chart-cover]') ?? [];
        covers.current = {
          checkedAt: at,
          boxes: [...panels].map(panel => panel.getBoundingClientRect()).filter(box => box.width > 0).map(box => ({ left: box.left - origin.left, top: box.top - origin.top, right: box.right - origin.left, bottom: box.bottom - origin.top })),
        };
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const nowMs = Date.now();
      const cover = galaxyCovered(camera.current.dist);
      canvas.style.opacity = String(systemShown(camera.current.dist));
      hits.current = paintChart(ctx, chartView(camera.current, width, height), { ...latest.current, traders: latest.current.tradersAt(nowMs), covers: covers.current.boxes, nowMs, cover, sky: cover > 0 ? sky.at({ systems: latest.current.systems, system: latest.current.system, known: latest.current.known, camera: camera.current, width, height, ratio, starScale: 1 - (1 - SKY_STAR_SCALE) * cover }) : null });
      lastDraw = at;
      if (!steering.current) return;
      zoomLink.covered = cover >= 1;
      if (cover < 1) zoomLink.map?.follow(latest.current.chart.systemId, camera.current);
    };
    redraw.current = () => {
      draw();
      if (calm()) crossOut(false);
    };

    const crossOut = (asked: boolean) => {
      if (!steering.current || camera.current.dist < CROSS_OUT || goal.current.dist < CROSS_OUT || !zoomLink.map) return;
      steering.current = false;
      flight.current = null;
      drag.current = null;
      zoomLink.covered = false;
      zoomLink.owner = 'map';
      zoomLink.map.follow(latest.current.chart.systemId, camera.current);
      latest.current.onCrossOut(asked);
      zoomLink.map.takeOver(asked ? null : goal.current.dist);
    };

    const step = (at: number) => {
      const seconds = lastStep ? Math.min(0.05, (at - lastStep) / 1000) : 0.016;
      lastStep = at;
      let moving = true;
      const flying = flight.current;
      if (!steering.current) {
        moving = false;
      } else if (flying) {
        const share = Math.max(0, Math.min(1, (at - flying.startedAt) / flying.durationMs));
        camera.current = mixCameras(flying.from, flying.to, flying.leaving ? share ** 2.2 : 1 - (1 - share) ** 3);
        if (share >= 1) flight.current = null;
      } else if (settled(camera.current, goal.current)) {
        moving = false;
      } else {
        camera.current = mixCameras(camera.current, goal.current, 1 - Math.exp(-seconds * EASE_PER_SECOND));
      }
      if (moving || at - lastDraw >= QUIET_FRAME_MS) draw();
      crossOut(flying?.leaving ?? false);
      frameId = requestAnimationFrame(step);
    };

    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = () => {
      cancelAnimationFrame(frameId);
      lastStep = 0;
      if (preference.matches) draw();
      else frameId = requestAnimationFrame(step);
    };
    preference.addEventListener('change', start);
    const resized = new ResizeObserver(() => {
      covers.current.checkedAt = -Infinity;
      draw();
    });
    resized.observe(canvas);
    void document.fonts?.ready.then(draw);
    start();

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!steering.current) {
        zoomLink.map?.wheel(event);
        return;
      }
      if (flight.current?.leaving) return;
      flight.current = null;
      const now = performance.now();
      if (event.deltaY < 0 && now - arrivedAt.current < SAME_SCROLL_MS) {
        arrivedAt.current = now;
        goal.current = { ...goal.current, dist: Math.max(CHART_HOME.dist, goal.current.dist * wheelFactor(event)) };
        settle();
        return;
      }
      arrivedAt.current = -Infinity;
      const box = canvas.getBoundingClientRect();
      const under = chartView(goal.current, box.width, box.height).ground(event.clientX - box.left, event.clientY - box.top);
      const near = under && Math.hypot(under.x, under.z) <= CHART_EDGE ? under : null;
      goal.current = zoomAt(goal.current, wheelFactor(event), event.deltaY < 0 ? near : { x: 0, z: 0 }, CHART_EDGE);
      settle();
    };
    const link: NonNullable<typeof zoomLink.chart> = {
      follow(next) {
        if (steering.current) return;
        camera.current = { ...next };
        goal.current = { ...next };
        draw();
      },
      takeOver(next) {
        steering.current = true;
        zoomLink.owner = 'system';
        if (next) {
          arrivedAt.current = performance.now();
          goal.current = clampCamera({ ...next, dist: Math.max(CHART_HOME.dist, next.dist), tx: 0, ty: 0, tz: 0 }, CHART_EDGE);
          settle();
        } else {
          fly({ ...CHART_HOME, theta: camera.current.theta }, TAKE_OVER_MS);
        }
      },
      wheel: onWheel,
    };
    zoomLink.chart = link;
    if (steering.current) {
      zoomLink.owner = 'system';
      fly({ ...CHART_HOME }, SWITCH_MS);
    }
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(frameId);
      preference.removeEventListener('change', start);
      resized.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      if (zoomLink.chart === link) {
        zoomLink.chart = null;
        zoomLink.owner = 'map';
        zoomLink.covered = false;
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (shownSystem.current === props.chart.systemId) return;
    shownSystem.current = props.chart.systemId;
    if (!steering.current || flight.current) return;
    const { theta } = camera.current;
    camera.current = { ...CHART_HOME, theta, dist: FIRST_PAINT_DIST };
    fly({ ...CHART_HOME, theta }, SWITCH_MS);
  }, [props.chart.systemId]);

  useEffect(() => {
    if (calm()) redraw.current();
  });

  const place = (event: ReactPointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!steering.current || event.button > 1 || flight.current?.leaving) return;
    flight.current = null;
    const { x, y } = place(event);
    goal.current = { ...camera.current };
    drag.current = { x, y, camera: { ...camera.current }, pan: event.button === 1 || event.shiftKey, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const { x, y } = place(event);
    const held = drag.current;
    if (!held) {
      const key = hitAt(hits.current, x, y)?.key ?? null;
      if (key !== latest.current.hovered) latest.current.onHover(key);
      return;
    }
    const dx = x - held.x;
    const dy = y - held.y;
    if (!held.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    held.moved = true;
    if (held.pan) {
      const box = event.currentTarget.getBoundingClientRect();
      goal.current = clampCamera(chartView(held.camera, box.width, box.height).pan(dx, dy), CHART_EDGE);
    } else {
      goal.current = clampCamera({ ...held.camera, theta: held.camera.theta + dx * TURN_PER_PX, phi: held.camera.phi - dy * TILT_PER_PX }, CHART_EDGE);
    }
    settle();
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const held = drag.current;
    drag.current = null;
    if (!held || held.moved || event.button !== 0) return;
    const { x, y } = place(event);
    const hit = hitAt(hits.current, x, y);
    if (hit && !hit.selection) return;
    latest.current.onSelect(hit?.selection ?? null);
  };

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={props.label}
      className="absolute inset-0 block h-full w-full touch-none"
      style={{ cursor: props.hovered && !props.hovered.startsWith('trader:') ? 'pointer' : 'grab' }}
      onMouseDown={event => { if (event.button === 1) event.preventDefault(); }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; }}
      onPointerLeave={() => { if (!drag.current && latest.current.hovered) latest.current.onHover(null); }}
      onDoubleClick={() => fly(CHART_HOME, RESET_MS)}
    />
  );
});
