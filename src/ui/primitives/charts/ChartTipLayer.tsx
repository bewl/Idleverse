import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChartTipContext, type ChartTipContent, type ChartTipControl } from '@/ui/primitives/charts/chartTip';

const GAP = 14;
const MARGIN = 8;

/** <summary>Holds the one tooltip that all charts inside it share. It follows the pointer and stays inside the window.</summary> */
export function ChartTipLayer({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<ChartTipContent | null>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const box = useRef<HTMLDivElement>(null);
  const control = useMemo<ChartTipControl>(() => ({ show: (event, head, lines) => setTip({ x: event.clientX, y: event.clientY, head, lines }), hide: () => setTip(null) }), []);

  useLayoutEffect(() => {
    if (!tip || !box.current) return;
    const { offsetWidth: width, offsetHeight: height } = box.current;
    const left = tip.x + GAP + width > window.innerWidth - MARGIN ? tip.x - GAP - width : tip.x + GAP;
    setPlace({ left: Math.max(MARGIN, left), top: Math.max(MARGIN, Math.min(tip.y + GAP, window.innerHeight - MARGIN - height)) });
  }, [tip]);

  return (
    <ChartTipContext.Provider value={control}>
      {children}
      {tip && createPortal(
        <div ref={box} aria-hidden className="pointer-events-none fixed z-[80] flex w-max max-w-[280px] flex-col gap-1 rounded-xl border border-slate-600/70 bg-surface-900 px-3 py-2 shadow-xl" style={place}>
          <span className="font-ui text-ui-xs text-ink-subtle">{tip.head}</span>
          {tip.lines.map((line, index) => (
            <span key={index} className="flex items-baseline gap-2 font-ui text-ui-sm text-ink-muted">
              {line.color && <span className="h-2 w-2 shrink-0 self-center rounded-[2px]" style={{ background: line.color }} />}
              {line.value && <span className="font-num font-semibold text-ink-strong">{line.value}</span>}
              <span className="min-w-0">{line.label}</span>
            </span>
          ))}
        </div>,
        document.body,
      )}
    </ChartTipContext.Provider>
  );
}
