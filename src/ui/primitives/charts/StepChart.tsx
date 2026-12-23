import { cx } from '@/ui/primitives/status';

interface StepChartProps {
  title: string;
  steps: ReadonlyArray<{ id: string; label: string; from: number; to: number; text: string; color: string }>;
  lit: string | null;
  onLight: (id: string | null) => void;
}

/** <summary>Amounts that add up to a result, each starting where the one before it ended.</summary> */
export function StepChart({ title, steps, lit, onLight }: StepChartProps) {
  const high = Math.max(1, ...steps.flatMap(step => [step.from, step.to]));
  const low = Math.min(0, ...steps.flatMap(step => [step.from, step.to]));
  const y = (value: number) => 9 + ((high - value) / (high - low)) * 78;
  const known = lit !== null && steps.some(step => step.id === lit);
  return (
    <ul aria-label={title} className="relative flex h-[230px]">
      {steps.map(step => (
        <li key={step.id} className={cx('relative h-full min-w-0 flex-1 transition-opacity', known && lit !== step.id && 'opacity-35')} onPointerEnter={() => onLight(step.id)} onPointerLeave={() => onLight(null)}>
          <span className="absolute inset-x-0 -mt-5 whitespace-nowrap text-center font-num text-ui-2xs text-ink" style={{ top: `${y(Math.max(step.from, step.to))}%` }}>{step.text}</span>
          <span className="absolute inset-x-[14%] mx-auto max-w-[44px] rounded-[3px]" style={{ top: `${y(Math.max(step.from, step.to))}%`, height: `max(${Math.abs(y(step.from) - y(step.to))}%, 2px)`, background: step.color }} />
          <span className="absolute inset-x-0 bottom-0 truncate px-0.5 text-center font-ui text-ui-2xs text-ink-subtle">{step.label}</span>
        </li>
      ))}
    </ul>
  );
}
