/** <summary>A clock and a random source that a simulation controls, in place of the real ones.</summary> */
export interface SimWorld {
  now(): number;
  setNow(ms: number): void;
  /** <summary>The random source's position, to carry on from later.</summary> */
  randomState(): number;
  /** <summary>Puts the real clocks and Math.random back.</summary> */
  restore(): void;
}

/**
 * <summary>Replaces the clocks and Math.random for this process, so the same start always plays out the same way.</summary>
 * <param name="startMs">The moment the clock starts at.</param>
 * <param name="randomState">Where the random source starts. Different numbers give different luck.</param>
 */
export function takeOverWorld(startMs: number, randomState: number): SimWorld {
  let now = startMs;
  let seed = randomState >>> 0;
  const RealDate = Date;
  const realRandom = Math.random;
  const realPerformanceNow = performance.now;
  class SimDate extends RealDate {
    constructor(...parts: unknown[]) {
      super(...((parts.length > 0 ? parts : [now]) as [number]));
    }
    static now(): number {
      return now;
    }
  }
  globalThis.Date = SimDate as DateConstructor;
  performance.now = () => now - startMs;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
  return {
    now: () => now,
    setNow: ms => { now = ms; },
    randomState: () => seed,
    restore: () => {
      globalThis.Date = RealDate;
      Math.random = realRandom;
      performance.now = realPerformanceNow;
    },
  };
}
