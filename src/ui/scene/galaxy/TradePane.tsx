import type { ReactNode } from 'react';

/**
 * <summary>A scrolling view with its main action held at the bottom, so the button is on screen however long the content is.</summary>
 * <param name="top">Controls held above the content, such as a filter; left out when there are none.</param>
 * <param name="bar">The pinned controls; left out when there is nothing to do.</param>
 */
export function TradePane({ top, bar, children }: { top?: ReactNode; bar?: ReactNode; children: ReactNode }) {
  return (
    <>
      {top && <div className="shrink-0 border-b border-surface-700/60 px-3 pb-2.5 pt-2">{top}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
        <div className="flex flex-col gap-5">{children}</div>
      </div>
      {bar && <div className="flex shrink-0 flex-col gap-2 border-t border-cyan-400/30 bg-surface-900/80 px-3 py-3">{bar}</div>}
    </>
  );
}
