import { useEffect, useId, type ReactNode } from 'react';
import { CloseIcon, IconButton } from '@/ui/primitives/ActionButton';
import { cx } from '@/ui/primitives/status';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  side?: 'right' | 'left' | 'bottom';
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Sheet({ open, onClose, title, side = 'right', actions, children, className }: SheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.target instanceof Element && event.target.closest('[role="listbox"]')) return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-labelledby={titleId}
      className={cx(
        'shell-panel shell-popover absolute z-40 flex flex-col',
        side === 'bottom'
          ? 'inset-x-0 bottom-0 max-h-[75%] rounded-b-none'
          : cx('bottom-3 top-3 w-[min(24rem,calc(100%-1.5rem))]', side === 'left' ? 'left-3' : 'right-3'),
        className,
      )}
    >
      {side === 'bottom' && <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-surface-600" />}
      <header className="flex shrink-0 items-center gap-2 border-b border-surface-600/60 px-4 py-2.5">
        <h2 id={titleId} className="min-w-0 flex-1 truncate font-ui text-ui-base font-semibold text-ink-strong">
          {title}
        </h2>
        {actions}
        <IconButton label="Close" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </aside>
  );
}

interface InspectorProps {
  title: ReactNode;
  eyebrow?: ReactNode;
  status?: ReactNode;
  /** <summary>Extra header controls shown before the close button, such as a toggle between a compact and a full view.</summary> */
  actions?: ReactNode;
  onClose?: () => void;
  footer?: ReactNode;
  /** <summary>Lets the content fill the body and scroll itself, for views that pin their own action bar.</summary> */
  fill?: boolean;
  children: ReactNode;
  className?: string;
}

export function Inspector({ title, eyebrow, status, actions, onClose, footer, fill = false, children, className }: InspectorProps) {
  return (
    <aside aria-label="Inspector" className={cx('shell-panel flex min-h-0 flex-col', className)}>
      <header className="flex shrink-0 items-start gap-2 border-b border-surface-600/60 px-4 py-3">
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="font-ui text-ui-xs font-semibold text-ink-muted">{eyebrow}</p>}
          <h2 className="truncate font-ui text-ui-lg font-semibold text-ink-strong">{title}</h2>
          {status && <div className="mt-1.5">{status}</div>}
        </div>
        {actions}
        {onClose && (
          <IconButton label="Close inspector" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        )}
      </header>
      <div className={cx('min-h-0 flex-1', fill ? 'flex flex-col' : 'overflow-y-auto overscroll-contain pb-2')}>{children}</div>
      {footer && <footer className="flex shrink-0 flex-wrap gap-2 border-t border-surface-600/60 px-4 py-3">{footer}</footer>}
    </aside>
  );
}
