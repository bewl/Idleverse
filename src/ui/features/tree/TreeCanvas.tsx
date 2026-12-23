import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { TreeContent } from '@/game/tree/content.types';
import { effectLines, type TreeNode } from '@/game/tree/nodes';
import type { TreeShape } from '@/game/tree/shape';
import { KIND_NAME, clusterName, isStart, nodeAt, radiusOf, treeLayers } from '@/ui/features/tree/treeModel';
import { placeNames, type TreeName } from '@/ui/features/tree/treeNames';
import { cx } from '@/ui/primitives';

const MOST_ZOOM = 2.2;
const DRAG_FROM = 5;
const THICKER_BELOW = 0.6;
const NAMES_AGAIN = 0.25;
const NAME_MARGIN = 6;
const EDGE_ROOM = { across: 70, top: 150, bottom: 60 };

interface View {
  x: number;
  y: number;
  zoom: number;
}

/** <summary>What the tree screen can ask of the drawing.</summary> */
export interface TreeCanvasHandle {
  zoomBy: (factor: number) => void;
  showAll: () => void;
  lookAt: (id: number) => void;
}

interface TreeCanvasProps {
  shape: TreeShape;
  content: TreeContent;
  nodes: readonly TreeNode[];
  start: number | null;
  taken: ReadonlySet<number>;
  plan: ReadonlySet<number>;
  picked: number;
  onPick: (id: number) => void;
  /** <summary>What a node costs from here, for the hint beside the pointer.</summary> */
  costText: (id: number) => string;
}

/** <summary>The skill tree as a picture to drag, zoom and pick nodes from.</summary> */
export const TreeCanvas = forwardRef<TreeCanvasHandle, TreeCanvasProps>(function TreeCanvas({ shape, content, nodes, start, taken, plan, picked, onPick, costText }, ref) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useRef({ width: 0, height: 0 });
  const view = useRef<View>({ x: 0, y: 0, zoom: 0 });
  const goal = useRef<View>({ x: 0, y: 0, zoom: 0 });
  const names = useRef<{ zoom: number; list: TreeName[] }>({ zoom: 0, list: [] });
  const wholeZoom = useRef(0);
  const frame = useRef(0);
  const drag = useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null);
  const [hover, setHover] = useState<{ id: number; x: number; y: number } | null>(null);
  const layers = useMemo(() => treeLayers(shape, content, start, taken, plan, picked), [shape, content, start, taken, plan, picked]);

  const wholeView = useCallback((): View => {
    const { left, top, right, bottom } = shape.box;
    const zoom = Math.min((size.current.width - 2 * EDGE_ROOM.across) / (right - left), (size.current.height - EDGE_ROOM.top - EDGE_ROOM.bottom) / (bottom - top));
    return { zoom, x: (left + right) / 2, y: (top + bottom) / 2 - (EDGE_ROOM.top - EDGE_ROOM.bottom) / 2 / zoom };
  }, [shape]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || size.current.width === 0) return;
    const { width, height } = size.current;
    const { x, y, zoom } = view.current;
    const ratio = canvas.width / width;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * (width / 2 - x * zoom), ratio * (height / 2 - y * zoom));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const thicker = zoom < THICKER_BELOW ? 1.7 : 1;
    for (const layer of layers) {
      ctx.globalAlpha = layer.alpha;
      if (layer.fill) {
        ctx.fillStyle = layer.fill;
        ctx.fill(layer.path);
      }
      if (!layer.stroke) continue;
      ctx.strokeStyle = layer.stroke;
      ctx.lineWidth = layer.width * (layer.grows ? thicker : 1);
      ctx.setLineDash(layer.dashed ? [7 * thicker, 8 * thicker] : []);
      ctx.stroke(layer.path);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.setTransform(ratio, 0, 0, ratio, ratio * (width / 2 - x * zoom), ratio * (height / 2 - y * zoom));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(4, 6, 12, 0.85)';
    ctx.lineWidth = 4;
    const middleX = x * zoom;
    const middleY = y * zoom;
    for (const name of names.current.list) {
      const nx = name.x * zoom + name.dx;
      const ny = name.y * zoom + name.dy;
      if (Math.abs(nx - middleX) > width / 2 + 120 || Math.abs(ny - middleY) > height / 2 + 40) continue;
      ctx.font = `${name.weight} ${name.size}px Inter, system-ui, sans-serif`;
      const half = ctx.measureText(name.text).width / 2;
      const room = Math.max(0, width / 2 - half - NAME_MARGIN);
      const inside = Math.abs(nx - middleX) < width / 2 + half ? Math.max(middleX - room, Math.min(middleX + room, nx)) : nx;
      ctx.strokeText(name.text, inside, ny);
      ctx.fillStyle = name.color;
      ctx.fillText(name.text, inside, ny);
    }
  }, [layers]);

  const place = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    const { zoom } = view.current;
    if (!ctx || zoom === 0) return;
    const measure = (text: string, fontSize: number, weight: number) => {
      ctx.font = `${weight} ${fontSize}px Inter, system-ui, sans-serif`;
      return ctx.measureText(text).width;
    };
    names.current = { zoom, list: placeNames(shape, content, nodes, zoom, start, taken, picked, measure) };
  }, [shape, content, nodes, start, taken, picked]);

  const run = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const step = () => {
      const now = view.current;
      const to = goal.current;
      const near = Math.abs(Math.log(to.zoom / now.zoom)) < 0.004 && Math.hypot(to.x - now.x, to.y - now.y) * to.zoom < 0.5;
      const share = near ? 1 : 0.28;
      view.current = near ? { ...to } : { x: now.x + (to.x - now.x) * share, y: now.y + (to.y - now.y) * share, zoom: now.zoom * Math.pow(to.zoom / now.zoom, share) };
      if (near ? names.current.zoom !== view.current.zoom : Math.abs(Math.log(view.current.zoom / names.current.zoom)) > NAMES_AGAIN) place();
      draw();
      if (!near) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [draw, place]);

  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    const from = goal.current;
    const zoom = Math.max(wholeView().zoom, Math.min(MOST_ZOOM, from.zoom * factor));
    if (zoom === wholeView().zoom) {
      goal.current = wholeView();
      return run();
    }
    const dx = px - size.current.width / 2;
    const dy = py - size.current.height / 2;
    goal.current = { zoom, x: from.x + dx / from.zoom - dx / zoom, y: from.y + dy / from.zoom - dy / zoom };
    run();
  }, [wholeView, run]);

  useImperativeHandle(ref, () => ({
    zoomBy: factor => zoomAt(factor, size.current.width / 2, size.current.height / 2),
    showAll: () => {
      goal.current = wholeView();
      run();
    },
    lookAt: id => {
      goal.current = { x: nodes[id].x, y: nodes[id].y, zoom: Math.max(goal.current.zoom, 1) };
      run();
    },
  }), [wholeView, nodes, run, zoomAt]);

  useEffect(() => {
    place();
    run();
    return () => cancelAnimationFrame(frame.current);
  }, [place, run]);

  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const fit = () => {
      const { clientWidth: width, clientHeight: height } = box;
      if (width === 0 || height === 0) return;
      const whole = view.current.zoom === 0 || goal.current.zoom <= wholeZoom.current * 1.001;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      size.current = { width, height };
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      if (whole) {
        goal.current = wholeView();
        view.current = { ...goal.current };
      }
      wholeZoom.current = wholeView().zoom;
      runRef.current();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    fit();
    void document.fonts?.ready.then(() => {
      names.current = { zoom: 0, list: [] };
      runRef.current();
    });
    return () => watch.disconnect();
  }, [wholeView]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = box.getBoundingClientRect();
      setHover(null);
      zoomAt(Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * 0.0018), event.clientX - rect.left, event.clientY - rect.top);
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, [zoomAt]);

  const under = (event: ReactPointerEvent): { id: number | null; x: number; y: number } => {
    const rect = boxRef.current!.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const { x, y, zoom } = view.current;
    const id = nodeAt(shape, x + (px - size.current.width / 2) / zoom, y + (py - size.current.height / 2) / zoom, Math.max(7, 6 / zoom));
    return { id, x: px, y: py };
  };

  const move = (event: ReactPointerEvent) => {
    const held = drag.current;
    if (!held) {
      const found = under(event);
      setHover(was => found.id === null ? null : was?.id === found.id ? was : spotOf(found.id));
      return;
    }
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (!held.moved && Math.hypot(dx, dy) < DRAG_FROM) return;
    if (!held.moved) {
      held.moved = true;
      setHover(null);
    }
    const { left, top, right, bottom } = shape.box;
    const within = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));
    const { zoom } = held.from;
    view.current = { zoom, x: within(held.from.x - dx / zoom, left, right), y: within(held.from.y - dy / zoom, top, bottom) };
    goal.current = { ...view.current };
    run();
  };

  const spotOf = (id: number) => {
    const { x, y, zoom } = view.current;
    return { id, x: (nodes[id].x - x) * zoom + size.current.width / 2, y: (nodes[id].y - y) * zoom + size.current.height / 2 };
  };

  const hovered = hover ? nodes[hover.id] : null;
  const gap = hovered ? radiusOf(shape, hovered.id) * view.current.zoom + 12 : 0;
  const leftward = hover !== null && hover.x > size.current.width / 2;
  const upward = hover !== null && hover.y > size.current.height * 0.6;
  return (
    <div
      ref={boxRef}
      className={cx('absolute inset-0 touch-none select-none overflow-hidden', hover ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing')}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        view.current = { ...view.current };
        drag.current = { x: event.clientX, y: event.clientY, from: { ...view.current }, moved: false };
      }}
      onPointerMove={move}
      onPointerUp={event => {
        const held = drag.current;
        drag.current = null;
        if (!held || held.moved) return;
        const { id } = under(event);
        if (id !== null) onPick(id);
      }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerLeave={() => setHover(null)}
    >
      <canvas ref={canvasRef} className="block h-full w-full" role="img" aria-label={`${content.name} skill tree. Use Find a skill to pick one by name.`} />
      {hovered && hover && (
        <div
          className="shell-popover pointer-events-none absolute z-10 w-64 px-3 py-2.5 font-ui"
          style={{
            left: leftward ? undefined : hover.x + gap, right: leftward ? size.current.width - hover.x + gap : undefined,
            top: upward ? undefined : Math.max(8, hover.y - 20), bottom: upward ? Math.max(8, size.current.height - hover.y - 20) : undefined,
          }}
        >
          <p className="text-ui-xs text-ink-muted">{isStart(shape, hovered.id) ? 'Start' : KIND_NAME[hovered.kind]} · {hovered.cluster >= 0 ? clusterName(content, hovered.cluster) : content.regions[hovered.region].name}</p>
          <p className="text-ui-sm font-semibold text-ink-strong">{isStart(shape, hovered.id) ? content.regions[hovered.region].name : hovered.name}</p>
          <ul className="mt-1 flex flex-col gap-0.5 text-ui-xs leading-snug">
            {effectLines(hovered.effects).map(line => <li key={line.key} className={line.price ? 'text-amber-200' : 'text-ink'}>{line.text}</li>)}
          </ul>
          <p className="mt-1.5 text-ui-xs font-semibold text-cyan-200">{costText(hovered.id)}</p>
        </div>
      )}
    </div>
  );
});
