import type { ReactNode } from 'react';
import type { ChartTipLine } from '@/ui/primitives/charts/chartTip';
import { useChartTip } from '@/ui/primitives/charts/chartTip';
import { useStretchDrag, type Stretch } from '@/ui/primitives/charts/useStretchDrag';

interface StretchPickerProps {
  label: string;
  whole: Stretch;
  picked: Stretch;
  onPick: (stretch: Stretch) => void;
  /** <summary>What the tooltip says about a moment.</summary> */
  tipAt: (at: number) => { head: string; lines: readonly ChartTipLine[] };
  height: number;
  children: ReactNode;
}

/** <summary>A chart over time with the stretch being looked at marked on it. Dragging across it picks another.</summary> */
export function StretchPicker({ label, whole, picked, onPick, tipAt, height, children }: StretchPickerProps) {
  const tip = useChartTip();
  const drag = useStretchDrag(whole, onPick);
  const share = (at: number) => Math.max(0, Math.min(100, ((at - whole.from) / (whole.to - whole.from || 1)) * 100));
  const left = share(picked.from);
  const right = 100 - share(picked.to);
  return (
    <div className="relative" style={{ height }} role="group" aria-label={label}>
      {children}
      <div className="absolute -inset-y-1 left-0 bg-surface-800/65" style={{ width: `${left}%` }} />
      <div className="absolute -inset-y-1 right-0 bg-surface-800/65" style={{ width: `${right}%` }} />
      <div className="absolute -inset-y-1 rounded-md border border-cyan-400 bg-cyan-400/[0.04]" style={{ left: `${left}%`, right: `${right}%`, minWidth: 6 }} />
      {drag.at !== null && <div className="absolute inset-y-0 w-px bg-slate-400/70" style={{ left: `${share(drag.at)}%` }} />}
      <div
        className="absolute -inset-y-1 inset-x-0 cursor-crosshair touch-none"
        {...drag.handlers}
        onPointerMove={event => {
          drag.handlers.onPointerMove(event);
          if (drag.isDragging()) return tip.hide();
          const box = event.currentTarget.getBoundingClientRect();
          const said = tipAt(whole.from + Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (whole.to - whole.from));
          tip.show(event, said.head, said.lines);
        }}
        onPointerLeave={() => { drag.handlers.onPointerLeave(); tip.hide(); }}
      />
    </div>
  );
}
