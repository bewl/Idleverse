/** <summary>A rectangle in pixels from the map's top-left corner.</summary> */
export interface MapRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** <summary>Systems to point out on the map while the player hovers something that is about them, with the panels that cover part of the map.</summary> */
export interface MapHighlight {
  systemIds: string[];
  covers: MapRect[];
}

/** <summary>Where to draw an arrow toward a highlighted system the player cannot see, and which way it points, in radians.</summary> */
export interface HighlightPointer {
  x: number;
  y: number;
  angle: number;
}

const EDGE_PX = 34;
const MIN_CLEAR_PX = 160;
const SIDE_PANEL_SHARE = 0.5;

function inside(rect: MapRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * <summary>The part of the map left clear between the panels at its sides, with a margin. Panels at least half the map's height are counted from the side they sit on; shorter ones do not narrow the area. If they leave too little room, the whole map is used.</summary>
 * <param name="width">The map's width.</param>
 * <param name="height">The map's height.</param>
 * <param name="covers">The panels over the map.</param>
 */
export function clearMapArea(width: number, height: number, covers: readonly MapRect[]): MapRect {
  let left = 0;
  let right = width;
  for (const cover of covers) {
    if (cover.bottom - cover.top < height * SIDE_PANEL_SHARE) continue;
    if ((cover.left + cover.right) / 2 < width / 2) left = Math.max(left, cover.right);
    else right = Math.min(right, cover.left);
  }
  if (right - left < MIN_CLEAR_PX) { left = 0; right = width; }
  return { left: left + EDGE_PX, top: EDGE_PX * 2, right: right - EDGE_PX, bottom: height - EDGE_PX };
}

/**
 * <summary>Works out the arrow for a highlighted system that is off the map or behind a panel.</summary>
 * <param name="point">Where the system is, in map pixels; far outside the map when it is behind the camera.</param>
 * <param name="width">The map's width.</param>
 * <param name="height">The map's height.</param>
 * <param name="covers">The panels over the map.</param>
 * <returns>The arrow at the edge of the clear area, or null when the system can be seen.</returns>
 */
export function highlightPointer(point: { x: number; y: number }, width: number, height: number, covers: readonly MapRect[]): HighlightPointer | null {
  const onMap = inside({ left: 0, top: 0, right: width, bottom: height }, point.x, point.y);
  if (onMap && !covers.some(cover => inside(cover, point.x, point.y))) return null;
  const area = clearMapArea(width, height, covers);
  const cx = (area.left + area.right) / 2;
  const cy = (area.top + area.bottom) / 2;
  const dx = point.x - cx;
  const dy = point.y - cy;
  const reach = Math.min(
    dx === 0 ? Infinity : (area.right - area.left) / 2 / Math.abs(dx),
    dy === 0 ? Infinity : (area.bottom - area.top) / 2 / Math.abs(dy),
  );
  const scale = Number.isFinite(reach) ? Math.min(1, reach) : 0;
  const x = cx + dx * scale;
  const y = cy + dy * scale;
  const under = covers.find(cover => inside({ left: cover.left - EDGE_PX, top: cover.top - EDGE_PX, right: cover.right + EDGE_PX, bottom: cover.bottom }, x, y));
  return { x, y: under && under.top - EDGE_PX > area.top ? under.top - EDGE_PX : y, angle: Math.atan2(dy, dx) };
}
