import { useRef, useState, type PointerEvent } from 'react';

/** <summary>A stretch of time.</summary> */
export interface Stretch {
  from: number;
  to: number;
}

/** <summary>Lets the player drag across a chart to pick a stretch of its time.</summary>
 * <param name="whole">The time the chart covers.</param>
 * <param name="onPick">Told of the stretch while the player drags.</param>
 * <returns>The handlers for the chart, the moment under the pointer, and whether a drag is going on.</returns> */
export function useStretchDrag(whole: Stretch, onPick: (stretch: Stretch) => void) {
  const start = useRef<number | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const momentOf = (event: PointerEvent<HTMLElement>): number => {
    const box = event.currentTarget.getBoundingClientRect();
    return whole.from + Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (whole.to - whole.from);
  };
  return {
    at,
    isDragging: () => start.current !== null,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); start.current = momentOf(event); },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const moment = momentOf(event);
        setAt(moment);
        if (start.current !== null && Math.abs(moment - start.current) > (whole.to - whole.from) / 170) onPick({ from: Math.min(start.current, moment), to: Math.max(start.current, moment) });
      },
      onPointerUp: () => { start.current = null; },
      onPointerCancel: () => { start.current = null; },
      onPointerLeave: () => { if (start.current === null) setAt(null); },
    },
  };
}
