import type { ShipClass } from '@/types/game.types';
import type { FleetState } from '@/game/systems/fleet/fleetState';

/** <summary>Where in HQ the player is: a view, then what was opened inside it, such as "fleets", "fleet:abc", "ship:xyz". Empty for the Overview.</summary> */
export type HqPath = readonly string[];

/** <summary>Another place about the same thing: outside HQ, or a page inside it.</summary> */
export interface HqLink {
  label: string;
  go?: HqPath;
  to?: { panel: 'starmap' | 'system' | 'fleet' | 'manufacturing' | 'market' | 'licences' | 'paths' | 'corporations'; entity?: 'system' | 'fleet' | 'licence'; id?: string };
}

/** <summary>One headline figure.</summary> */
export interface HqTile {
  label: string;
  value: string;
  note?: string;
  noteColor?: string;
  go?: HqPath;
}

/** <summary>One table cell: its text, what it sorts by, and how it is drawn.</summary> */
export interface HqCell {
  text: string;
  sort: number | string;
  color?: string;
  /** <summary>True for words rather than a number.</summary> */
  words?: boolean;
  left?: boolean;
  go?: HqPath;
  gauge?: { percent: number; color: string };
}

/** <summary>A table that sorts by any column.</summary> */
export interface HqTable {
  id: string;
  title: string;
  value?: string;
  go?: HqPath;
  columns: readonly string[];
  rows: readonly (readonly HqCell[])[];
  /** <summary>Rows shown before the player asks for the rest.</summary> */
  limit?: number;
  /** <summary>What fills the table, shown while it has no rows.</summary> */
  empty: string;
}

/** <summary>One coloured part of a column.</summary> */
export interface HqSegment {
  value: number;
  color: string;
  label: string;
}

/** <summary>One column of a chart.</summary> */
export interface HqColumn {
  label: string;
  /** <summary>The tooltip's heading, when it says more than the label.</summary> */
  head?: string;
  segments: readonly HqSegment[];
  go?: HqPath;
}

/** <summary>A name and a colour for a chart's key.</summary> */
export interface HqLegendItem {
  label: string;
  color: string;
}

/** <summary>A chart of columns over time or side by side.</summary> */
export interface HqColumnChart {
  type: 'columns';
  id: string;
  title: string;
  columns: readonly HqColumn[];
  legend?: readonly HqLegendItem[];
  /** <summary>True to name every column under the chart instead of a few.</summary> */
  everyLabel?: boolean;
  format: (value: number) => string;
  empty: string;
}

/** <summary>One line of a chart, as values over time.</summary> */
export interface HqSeries {
  label: string;
  color: string;
  points: readonly { at: number; value: number }[];
}

/** <summary>A chart of lines over time.</summary> */
export interface HqLineChart {
  type: 'lines';
  id: string;
  title: string;
  series: readonly HqSeries[];
  /** <summary>True to start the scale near the lowest value instead of at zero.</summary> */
  loose?: boolean;
  format: (value: number) => string;
  labelOf: (at: number) => string;
  empty: string;
}

/** <summary>A chart on an HQ page.</summary> */
export type HqChart = HqColumnChart | HqLineChart;

/** <summary>What one thing is doing now, and its flight when it is on one.</summary> */
export interface HqNow {
  title: string;
  text: string;
  color: string;
  percent: number | null;
  stops: readonly { label: string; go: HqPath; at: number }[];
  place?: { label: string; go: HqPath };
  times: string;
  facts: readonly { label: string; value: string }[];
}

/** <summary>A wing on the wing board, with its ships.</summary> */
export interface HqWingCard {
  id: string;
  name: string;
  kind: string;
  text: string;
  color: string;
  go: HqPath;
  /** <summary>What the wing has aboard and how full its holds are, or null when it is empty.</summary> */
  hold: { text: string; percent: number } | null;
  ships: readonly { id: string; name: string; hull: string; shipClass: ShipClass; pilot: string | null; condition: number; go: HqPath }[];
}

/** <summary>The regions and known systems, drawn as a map.</summary> */
export interface HqMap {
  /** <summary>Radius from which a system's dot gets an outline.</summary> */
  outlineFrom: number;
  width: number;
  height: number;
  regions: readonly { index: number; name: string; label: string; path: string; x: number; y: number; fill: string; named: boolean; faded: boolean; lines: readonly HqTipLine[]; go: HqPath }[];
  systems: readonly { id: string; name: string; x: number; y: number; size: number; color: string; faded: boolean; tag: string; lines: readonly HqTipLine[]; go: HqPath }[];
  key: readonly HqLegendItem[];
}

/** <summary>One line of a tooltip.</summary> */
export interface HqTipLine {
  value: string;
  label: string;
  color?: string;
}

/** <summary>A row of choices that changes what a page lists.</summary> */
export interface HqChoice {
  id: 'assetGroup' | 'assetKind';
  label: string;
  options: readonly string[];
  value: string;
}

/** <summary>A part of the written report.</summary> */
export interface HqReportPart {
  title: string;
  text: string;
  go: HqPath;
  table?: HqTable;
}

/** <summary>A section page of HQ as plain data, ready to draw.</summary> */
export interface HqPage {
  sub: string;
  links?: readonly HqLink[];
  now?: HqNow;
  tiles?: readonly HqTile[];
  map?: HqMap;
  charts?: readonly HqChart[];
  choices?: readonly HqChoice[];
  wings?: { items: readonly HqWingCard[]; empty: string };
  tables?: readonly HqTable[];
  /** <summary>Tables shown right after the headline figures, before charts.</summary> */
  first?: readonly HqTable[];
  report?: { lead: string; parts: readonly HqReportPart[] };
}

/** <summary>What the player picked on pages that offer choices.</summary> */
export interface HqChoices {
  assetGroup: string;
  assetKind: string;
}

/** <summary>The choices before the player changes any.</summary> */
export const DEFAULT_CHOICES: HqChoices = { assetGroup: 'Place', assetKind: 'All' };

/** <summary>The colours HQ draws with.</summary> */
export const HQ_COLOR = {
  trade: '#3987e5', industry: '#d95926', bounties: '#9085e9', exploration: '#d55181', mining: '#199e70',
  active: '#22d3ee', good: '#34d399', warn: '#fbbf24', bad: '#f87171', idle: '#64748b', plain: '#94a3b8', cost: '#64748b',
  influence: '#1597ad', soft: '#94a3b8', ink: '#e2e8f0',
  goodText: '#6ee7b7', warnText: '#fcd34d', badText: '#fca5a5', activeText: '#67e8f9',
} as const;

/** <summary>The dot colour for what a fleet is doing.</summary> */
export const FLEET_COLOR: Record<FleetState, string> = {
  combat: HQ_COLOR.active, mining: HQ_COLOR.active, exploring: HQ_COLOR.active, transit: '#1f8299', hauling: '#1f8299', idle: HQ_COLOR.idle,
};
