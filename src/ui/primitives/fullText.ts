export interface TextBox {
  left: number;
  top: number;
  bottom: number;
}

export interface BoxSize {
  width: number;
  height: number;
}

const GAP = 6;
const MARGIN = 8;

/**
 * <summary>Whether an element shows an ellipsis because its text does not fit.</summary>
 * <param name="overflow">The element's computed text-overflow.</param>
 * <param name="contentWidth">The width its content needs.</param>
 * <param name="visibleWidth">The width it has.</param>
 */
export function isCutOff(overflow: string, contentWidth: number, visibleWidth: number): boolean {
  return overflow === 'ellipsis' && contentWidth > visibleWidth;
}

/** <summary>Where the full-text label goes: above the text it belongs to, below it when there is no room above, and always inside the window.</summary> */
export function placeFullText(anchor: TextBox, label: BoxSize, viewport: BoxSize): { left: number; top: number } {
  const above = anchor.top - GAP - label.height;
  const top = above >= MARGIN ? above : Math.min(anchor.bottom + GAP, viewport.height - MARGIN - label.height);
  const left = Math.min(anchor.left, viewport.width - MARGIN - label.width);
  return { left: Math.max(MARGIN, left), top: Math.max(MARGIN, top) };
}
