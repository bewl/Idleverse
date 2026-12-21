/** <summary>A small seeded avatar for a pilot: the same seed always draws the same face.</summary> */
export function PilotPortrait({ seed, size = 32 }: { seed: number; size?: number }) {
  const hue = seed % 360;
  const hue2 = (seed * 137 + 90) % 360;
  const r = size / 2;
  const eyeY = r * 0.55;
  const eyeX = r * 0.3;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 rounded-full" aria-hidden="true">
      <circle cx={r} cy={r} r={r} fill={`hsl(${hue2}, 20%, 14%)`} />
      <circle cx={r} cy={r * 1.1} r={r * 0.62} fill={`hsl(${hue}, 40%, 28%)`} />
      <circle cx={r - eyeX} cy={eyeY} r={r * 0.1} fill={`hsl(${hue}, 70%, 70%)`} />
      <circle cx={r + eyeX} cy={eyeY} r={r * 0.1} fill={`hsl(${hue}, 70%, 70%)`} />
    </svg>
  );
}
