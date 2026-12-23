export interface MapPanelLayout {
  lensWidth: number;
  lensBottom: number;
  movesLeft: number;
  movesWidth: number;
  jobBarWidth: number;
  tight: boolean;
}

const EDGE = 12;
const PANEL_WIDTH = 320;
const JOB_BAR_WIDTH = 432;
const INSPECTOR_WIDTH = 384;
const INSPECTOR_SHARE = 0.45;
const MIN_BESIDE_WIDTH = 200;
const FOLDED_HEIGHT = 48;

/** <summary>The map width at which the lens and Next moves both fit at full size, side by side.</summary> */
export const ROOMY_MAP_WIDTH = PANEL_WIDTH * 2 + EDGE * 3;

/**
 * <summary>Shares the map's width between its floating panels, in pixels. The lens keeps its full width; Next moves takes what is left beside it, or a folded bar under it when almost nothing is left.</summary>
 * <param name="mapWidth">The width of the map area.</param>
 * <param name="inspectorOpen">Whether the inspector covers the right side of the map.</param>
 * <param name="lensOpen">Whether the lens panel is open on the left.</param>
 * <returns>Sizes and positions, and whether space is too tight to show Next moves unfolded.</returns>
 */
export function mapPanelLayout(mapWidth: number, inspectorOpen: boolean, lensOpen: boolean): MapPanelLayout {
  const inspector = inspectorOpen ? Math.min(INSPECTOR_WIDTH, mapWidth * INSPECTOR_SHARE) + EDGE : 0;
  const free = Math.max(0, mapWidth - inspector - EDGE * 2);
  const lensWidth = Math.min(PANEL_WIDTH, free);
  const beside = lensOpen ? free - lensWidth - EDGE : free;
  if (lensOpen && beside < MIN_BESIDE_WIDTH) {
    return { lensWidth, lensBottom: EDGE + FOLDED_HEIGHT, movesLeft: EDGE, movesWidth: lensWidth, jobBarWidth: Math.min(JOB_BAR_WIDTH, free), tight: true };
  }
  return {
    lensWidth,
    lensBottom: EDGE,
    movesLeft: lensOpen ? lensWidth + EDGE * 2 : EDGE,
    movesWidth: Math.min(PANEL_WIDTH, beside),
    jobBarWidth: Math.min(JOB_BAR_WIDTH, beside),
    tight: lensOpen && beside < PANEL_WIDTH,
  };
}
