/**
 * <summary>A small pill at the bottom of a map that fills up while the player keeps zooming past the map's limit, telling them where the zoom will take them.</summary>
 * <param name="fraction">How far the zoom has gone, from 0 to 1.</param>
 * <param name="text">What happens when it fills, such as "Keep zooming to enter New Aether".</param>
 */
export function ZoomThroughHint({ fraction, text }: { fraction: number; text: string }) {
  return (
    <div role="status" className="pointer-events-none absolute bottom-24 left-1/2 z-30 w-[min(18rem,calc(100%-2rem))] -translate-x-1/2 overflow-hidden rounded-full border border-cyan-300/30 bg-[rgba(0,0,8,0.85)] shadow-lg shadow-black/40">
      <div className="absolute inset-y-0 left-0 bg-cyan-400/20 transition-[width] duration-100" style={{ width: `${Math.round(fraction * 100)}%` }} />
      <p className="relative px-4 py-2 text-center font-mono text-[11px] uppercase tracking-wider text-cyan-100">{text}</p>
    </div>
  );
}
