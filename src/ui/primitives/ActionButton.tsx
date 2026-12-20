import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cx } from '@/ui/primitives/status';

export type ActionButtonTone = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ActionButtonSize = 'sm' | 'md';

const TONE_CLASSES: Record<ActionButtonTone, string> = {
  primary: 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100 hover:border-cyan-300 hover:bg-cyan-500/25',
  secondary: 'border-surface-600 bg-surface-800 text-ink hover:border-slate-500 hover:bg-surface-700',
  ghost: 'border-transparent bg-transparent text-ink-muted hover:bg-surface-700/70 hover:text-ink-strong',
  danger: 'border-red-400/50 bg-red-500/10 text-red-200 hover:border-red-300 hover:bg-red-500/20',
};

const SIZE_CLASSES: Record<ActionButtonSize, string> = {
  sm: 'min-h-[32px] px-2.5 text-ui-xs gap-1.5',
  md: 'min-h-[38px] px-3.5 text-ui-sm gap-2',
};

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: ActionButtonTone;
  size?: ActionButtonSize;
  icon?: ReactNode;
}

export const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(function ActionButton(
  { tone = 'secondary', size = 'md', icon, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-lg border font-ui font-semibold transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400',
        'disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-inherit',
        TONE_CLASSES[tone],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {icon && <span aria-hidden="true" className="inline-flex">{icon}</span>}
      {children}
    </button>
  );
});

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, active = false, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cx('shell-icon-btn', active && 'shell-icon-btn--active', className)}
      {...rest}
    >
      {children}
    </button>
  );
});

export function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
