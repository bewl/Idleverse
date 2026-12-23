import { createContext, useContext, type PointerEvent } from 'react';

/** <summary>One line of a chart's tooltip.</summary> */
export interface ChartTipLine {
  value: string;
  label: string;
  color?: string;
}

/** <summary>What a tooltip says and where the pointer is.</summary> */
export interface ChartTipContent {
  x: number;
  y: number;
  head: string;
  lines: readonly ChartTipLine[];
}

/** <summary>Shows and hides the shared chart tooltip.</summary> */
export interface ChartTipControl {
  show: (event: PointerEvent, head: string, lines: readonly ChartTipLine[]) => void;
  hide: () => void;
}

/** <summary>The tooltip shared by every chart inside a ChartTipLayer.</summary> */
export const ChartTipContext = createContext<ChartTipControl>({ show: () => undefined, hide: () => undefined });

/** <summary>The shared chart tooltip.</summary> */
export function useChartTip(): ChartTipControl {
  return useContext(ChartTipContext);
}
