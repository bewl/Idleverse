import { HqCard, HqTextLink } from '@/ui/features/hq/HqCard';
import type { HqNow } from '@/ui/features/hq/model/types';

/** <summary>What one thing is doing now, how far along it is, and the places on its way.</summary> */
export function HqNowCard({ now }: { now: HqNow }) {
  return (
    <HqCard>
      <div className="hq-now grid gap-x-10 gap-y-5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="font-ui text-ui-sm text-ink-subtle">{now.title}</span>
          <span className="flex items-center gap-2.5 font-ui text-ui-xl font-semibold text-ink-strong"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: now.color }} aria-hidden="true" />{now.text}</span>
          {now.percent !== null && (
            <div className="relative mt-4 h-1.5 rounded-full bg-surface-600">
              <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, now.percent))}%`, background: now.color }} />
              {now.stops.map((stop, index) => <span key={index} className="absolute top-1/2 -ml-1.5 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-surface-800 bg-slate-300" style={{ left: `${stop.at * 100}%` }} />)}
            </div>
          )}
          {now.stops.length > 0 && <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1">{now.stops.map((stop, index) => <HqTextLink key={index} go={stop.go} className="text-ui-sm">{stop.label}</HqTextLink>)}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 font-ui text-ui-sm text-ink-subtle">
            {now.times && <span>{now.times}</span>}
            {now.place && <HqTextLink go={now.place.go} className="text-ui-sm">{now.place.label}</HqTextLink>}
          </div>
        </div>
        <dl className="flex flex-col gap-2.5">
          {now.facts.map(fact => (
            <div key={fact.label} className="flex items-baseline justify-between gap-4 font-ui text-ui-sm"><dt className="shrink-0 text-ink-subtle">{fact.label}</dt><dd className="min-w-0 text-right text-ink-strong">{fact.value}</dd></div>
          ))}
        </dl>
      </div>
    </HqCard>
  );
}
