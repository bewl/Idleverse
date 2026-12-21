import type { CSSProperties } from 'react';

export { ZoomThroughHint } from '@/ui/scene/ZoomThroughHint';

const GLOW_RADIUS = '70vmax';

/** <summary>How bright the star glow gets at its strongest, from 0 to 1. Kept low so the flash never whites out the screen.</summary> */
export const GLOW_PEAK = 0.5;

/** <summary>How far the star glow grows at its strongest, as a scale of its normal size.</summary> */
export const GLOW_PEAK_SCALE = 1.1;

/**
 * <summary>The glow that fills the screen while zooming through a star: white at the centre, the galaxy map's colour for the star, then the system map's colour fading out at the edge of a circle.</summary>
 * <param name="mapColor">The star's colour on the galaxy map.</param>
 * <param name="systemColor">The star's colour on the system map.</param>
 * <param name="x">Where the star is across, as a CSS length.</param>
 * <param name="y">Where the star is down, as a CSS length.</param>
 * <returns>Styles that place a round glow centred on the star.</returns>
 */
export function starGlowStyle(mapColor: string, systemColor: string, x = '50%', y = '50%'): CSSProperties {
  return {
    left: `calc(${x} - ${GLOW_RADIUS})`,
    top: `calc(${y} - ${GLOW_RADIUS})`,
    width: `calc(2 * ${GLOW_RADIUS})`,
    height: `calc(2 * ${GLOW_RADIUS})`,
    background: `radial-gradient(circle closest-side, #ffffff 0%, ${mapColor} 3%, ${systemColor}66 10%, ${systemColor}1a 24%, transparent 42%)`,
  };
}
