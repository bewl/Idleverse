import type { ReactNode } from 'react';
import type { LensMetricId } from '@/game/selectors/mapLens';

function Glyph({ size = 14, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const METRIC_PATHS: Record<LensMetricId, ReactNode> = {
  price: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="7.5" r="1.4" /></>,
  stock: <><rect x="3.5" y="13" width="7.5" height="7.5" rx="1" /><rect x="13" y="13" width="7.5" height="7.5" rx="1" /><rect x="8.25" y="3.5" width="7.5" height="7.5" rx="1" /></>,
  role: <><path d="M4 8h13" /><path d="M14 5l3 3-3 3" /><path d="M20 16H7" /><path d="M10 13l-3 3 3 3" /></>,
  npcTraffic: <><circle cx="4.5" cy="17" r="2.2" /><circle cx="19.5" cy="7" r="2.2" /><path d="M6.5 15.7 17.5 8.3M10 9l3.5 2-.5 4" /></>,
  marketSize: <><circle cx="12" cy="12" r="2.5" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="9.5" strokeDasharray="2.5 2.5" /></>,
  events: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
  jumps: <><circle cx="5" cy="18" r="2" /><circle cx="12" cy="7" r="2" /><circle cx="19" cy="15" r="2" /><path d="M6.2 16.3l4.6-7.6M13.6 8.3l4 5.2" /></>,
  belts: <><path d="M6 9l5-4.5 7 2 2.5 6-4 6-8-1-3-5z" /><path d="M11 4.5l1 6 8.5 2.5M12 10.5l-3.5 8.5" /></>,
  faction: <><path d="M5 21V4" /><path d="M5 4h12l-2.5 4L17 12H5" /></>,
  security: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  danger: <><path d="M12 3.5l9.5 17h-19z" /><path d="M12 10v5" /><path d="M12 18h.01" /></>,
};

/** <summary>The small icon for one lens measure.</summary> */
export function MetricIcon({ metric, size }: { metric: LensMetricId; size?: number }) {
  return <Glyph size={size}>{METRIC_PATHS[metric]}</Glyph>;
}

/** <summary>An icon for a lens made of questions.</summary> */
export function QuestionsIcon({ size }: { size?: number }) {
  return <Glyph size={size}><path d="M3.5 5h17l-6.5 7.5V19l-4 2v-8.5z" /></Glyph>;
}

/** <summary>An icon for a view the player saved.</summary> */
export function SavedIcon({ size }: { size?: number }) {
  return <Glyph size={size}><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" /></Glyph>;
}

/** <summary>An icon for the lens being off.</summary> */
export function NoLensIcon({ size }: { size?: number }) {
  return <Glyph size={size}><circle cx="12" cy="12" r="8" /><path d="M6.5 17.5l11-11" /></Glyph>;
}

/** <summary>A small amber eye marking a choice that only reads systems the corporation has visited, with the meaning on hover and for screen readers.</summary> */
export function VisitBadge({ size = 13 }: { size?: number }) {
  return (
    <span title="Reads only systems you have visited" className="inline-flex items-center text-amber-300/90">
      <Glyph size={size}><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.8" /></Glyph>
      <span className="sr-only">Visited systems only</span>
    </span>
  );
}
