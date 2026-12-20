import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '@/ui/primitives/status';

interface PanelProps extends HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'aside' | 'article';
  padded?: boolean;
}

export function Panel({ as: Tag = 'section', padded = false, className, children, ...rest }: PanelProps) {
  return (
    <Tag className={cx('shell-panel', padded && 'p-4', className)} {...rest}>
      {children}
    </Tag>
  );
}

interface PanelHeaderProps {
  title: ReactNode;
  eyebrow?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  level?: 2 | 3;
  className?: string;
}

export function PanelHeader({ title, eyebrow, meta, actions, level = 2, className }: PanelHeaderProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <header className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-surface-600/60 px-4 py-2.5', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">{eyebrow}</p>}
        <Heading className={cx('truncate font-ui font-semibold text-ink-strong', level === 2 ? 'text-ui-lg' : 'text-ui-base')}>
          {title}
        </Heading>
      </div>
      {meta && <div className="font-ui text-ui-xs text-ink-subtle">{meta}</div>}
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </header>
  );
}

interface SectionLabelProps {
  children: ReactNode;
  trailing?: ReactNode;
  className?: string;
}

export function SectionLabel({ children, trailing, className }: SectionLabelProps) {
  return (
    <div className={cx('flex items-center gap-2 px-4 pb-1.5 pt-3', className)}>
      <h3 className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">{children}</h3>
      {trailing && <div className="ml-auto font-num text-ui-2xs text-ink-subtle">{trailing}</div>}
    </div>
  );
}
