import type { ReactNode } from 'react';
import { useHqGo } from '@/ui/features/hq/hqGo';
import type { HqPath } from '@/ui/features/hq/model/types';
import { cx } from '@/ui/primitives';

interface HqCardProps {
  title?: string;
  go?: HqPath;
  /** <summary>What stands on the right of the title.</summary> */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** <summary>A card of HQ. With a page to open, its title is the link to it.</summary> */
export function HqCard({ title, go, aside, className, children }: HqCardProps) {
  const open = useHqGo();
  return (
    <section className={cx('flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-400/10 bg-[#0a1322] px-5 py-[18px]', className)}>
      {title && (
        <header className="flex min-h-[24px] flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <h2 className="font-ui text-ui-lg font-semibold text-ink-strong">
            {go ? <button type="button" className="group text-left hover:text-cyan-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400" onClick={() => open(go)}>{title} <span className="text-ink-subtle group-hover:text-cyan-300">›</span></button> : title}
          </h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/** <summary>A line that says what will fill an empty part of HQ.</summary> */
export function HqEmpty({ children }: { children: ReactNode }) {
  return <p className="py-2 font-ui text-ui-sm text-ink-subtle">{children}</p>;
}

/** <summary>Text that opens another page of HQ.</summary> */
export function HqTextLink({ go, children, className }: { go: HqPath; children: ReactNode; className?: string }) {
  const open = useHqGo();
  return <button type="button" className={cx('text-left font-ui text-cyan-200 hover:text-cyan-100 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', className)} onClick={() => open(go)}>{children}<span className="whitespace-nowrap">&nbsp;›</span></button>;
}
