import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useResponsiveViewport } from '@/ui/hooks/useResponsiveViewport';
import { CloseIcon, IconButton } from '@/ui/primitives/ActionButton';
import { firstEnabled, groupRuns, lastEnabled, placeMenu, stepEnabled, typeaheadMatch } from '@/ui/primitives/dropdownNav';
import { cx } from '@/ui/primitives/status';

/** <summary>One choice in a dropdown. Options that share a group appear together under its heading when they sit next to each other in the list.</summary> */
export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  description?: ReactNode;
  icon?: ReactNode;
  trailing?: ReactNode;
  group?: string;
  disabled?: boolean;
}

interface DropdownProps<T extends string> {
  label: string;
  value: T | '';
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  onHighlight?: (value: T | null) => void;
  menuWidth?: number;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

const TYPEAHEAD_RESET_MS = 700;
const PREFERRED_MENU_HEIGHT = 360;
const PAGE_STEP = 6;

function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * <summary>A dropdown that can show icons, descriptions, trailing marks and group headings on its options. It works with the mouse, the keyboard (arrows, Home, End, Page keys, Enter, Space, Escape and typing a label's first letters) and screen readers, opens beside its trigger on desktop and as a sheet from the bottom on phones.</summary>
 * <param name="value">The chosen value, or an empty string to show the placeholder; an empty value with a placeholder makes the dropdown act as an action menu.</param>
 * <param name="onHighlight">Called with the option under the pointer or keyboard focus once the player starts moving through the open menu, and with null when it closes, so callers can preview a choice.</param>
 * <param name="menuWidth">The width the menu wants in pixels; it is never narrower than the trigger.</param>
 */
export function Dropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder,
  onHighlight,
  menuWidth = 256,
  size = 'sm',
  disabled = false,
  className,
}: DropdownProps<T>) {
  const id = useId();
  const listId = `${id}-list`;
  const viewport = useResponsiveViewport();
  const asSheet = viewport.isPhone;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ text: '', at: 0 });
  const highlightRef = useRef<{ fn: typeof onHighlight; last: T | null }>({ fn: onHighlight, last: null });
  highlightRef.current.fn = onHighlight;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [browsed, setBrowsed] = useState(false);
  const [place, setPlace] = useState<ReturnType<typeof placeMenu> | null>(null);

  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;
  const optionId = (index: number) => `${id}-opt-${index}`;

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    setPlace(placeMenu(rect, { width: window.innerWidth, height: window.innerHeight }, menuWidth, PREFERRED_MENU_HEIGHT));
  }, [menuWidth]);

  const openMenu = useCallback((at?: 'first' | 'last') => {
    if (disabled || options.length === 0) return;
    const start = at === 'last' ? lastEnabled(options)
      : at === 'first' ? firstEnabled(options)
      : selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : firstEnabled(options);
    setActive(start);
    setBrowsed(false);
    reposition();
    setOpen(true);
  }, [disabled, options, reposition, selectedIndex]);

  const closeMenu = useCallback((refocus: boolean) => {
    setOpen(false);
    typeahead.current = { text: '', at: 0 };
    if (refocus) triggerRef.current?.focus();
  }, []);

  const choose = useCallback((index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    closeMenu(true);
    if (option.value !== value) onChange(option.value);
  }, [closeMenu, onChange, options, value]);

  useLayoutEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu(false);
    };
    const handleScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      reposition();
    };
    document.addEventListener('pointerdown', handlePointer, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointer, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [closeMenu, open, reposition]);

  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  });

  useEffect(() => {
    const next = open && browsed && active >= 0 && !asSheet ? options[active]?.value ?? null : null;
    if (highlightRef.current.last === next) return;
    highlightRef.current.last = next;
    highlightRef.current.fn?.(next);
  }, [active, asSheet, browsed, open, options]);

  useEffect(() => () => {
    if (highlightRef.current.last !== null) highlightRef.current.fn?.(null);
  }, []);

  const handleTriggerKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu('last');
    }
  };

  const handleListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = (index: number) => {
      event.preventDefault();
      if (index < 0) return;
      setBrowsed(true);
      setActive(index);
    };
    switch (event.key) {
      case 'ArrowDown': return move(active < 0 ? firstEnabled(options) : stepEnabled(options, active, 1));
      case 'ArrowUp': return move(active < 0 ? lastEnabled(options) : stepEnabled(options, active, -1));
      case 'PageDown': return move(stepEnabled(options, active, PAGE_STEP));
      case 'PageUp': return move(stepEnabled(options, active, -PAGE_STEP));
      case 'Home': return move(firstEnabled(options));
      case 'End': return move(lastEnabled(options));
      case 'Enter':
        event.preventDefault();
        return choose(active);
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        return closeMenu(true);
      case 'Tab':
        return closeMenu(false);
      case ' ':
        if (!typeahead.current.text) {
          event.preventDefault();
          return choose(active);
        }
        break;
      default:
        break;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = performance.now();
      const text = now - typeahead.current.at > TYPEAHEAD_RESET_MS ? event.key : typeahead.current.text + event.key;
      typeahead.current = { text, at: now };
      const match = typeaheadMatch(options, text, active);
      move(match);
    }
  };

  const list = (
    <div
      ref={listRef}
      id={listId}
      role="listbox"
      tabIndex={-1}
      aria-label={label}
      aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
      onKeyDown={handleListKey}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 focus:outline-none"
    >
      {groupRuns(options).map(run => {
        const headingId = run.group ? `${id}-group-${run.indexes[0]}` : undefined;
        const rows = run.indexes.map(index => {
          const option = options[index];
          const isActive = index === active;
          const isSelected = index === selectedIndex;
          return (
            <div
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={isSelected}
              aria-disabled={option.disabled || undefined}
              onPointerMove={() => { if (option.disabled) return; setBrowsed(true); if (index !== active) setActive(index); }}
              onClick={() => choose(index)}
              className={cx(
                'flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-1.5',
                asSheet && 'py-2.5',
                isActive && !option.disabled && 'bg-surface-700/80',
                option.disabled && 'cursor-not-allowed opacity-45',
              )}
            >
              {option.icon !== undefined && <span aria-hidden="true" className={cx('mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center', isSelected ? 'text-cyan-300' : 'text-ink-muted')}>{option.icon}</span>}
              <span className="min-w-0 flex-1">
                <span className={cx('block truncate font-ui font-medium', asSheet ? 'text-ui-sm' : 'text-ui-xs', isSelected ? 'text-cyan-100' : 'text-ink-strong')}>{option.label}</span>
                {option.description && <span className="mt-0.5 block font-ui text-ui-2xs leading-snug text-ink-subtle">{option.description}</span>}
              </span>
              {option.trailing && <span className="mt-0.5 inline-flex shrink-0 items-center">{option.trailing}</span>}
              <span aria-hidden="true" className={cx('mt-0.5 inline-flex w-3.5 shrink-0 text-cyan-300', !isSelected && 'invisible')}><Check /></span>
            </div>
          );
        });
        return run.group ? (
          <div key={headingId} role="group" aria-labelledby={headingId} className="py-0.5">
            <div id={headingId} role="presentation" className="px-2.5 pb-0.5 pt-2 font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">{run.group}</div>
            {rows}
          </div>
        ) : <div key={`ungrouped-${run.indexes[0]}`} role="presentation">{rows}</div>;
      })}
    </div>
  );

  const menu = !open ? null : asSheet ? (
    <div className="fixed inset-0 z-[70] flex flex-col justify-end">
      <div aria-hidden="true" className="absolute inset-0 bg-black/55" onClick={() => closeMenu(true)} />
      <div ref={menuRef} className="shell-popover relative flex max-h-[70vh] flex-col rounded-b-none">
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-surface-600" />
        <div className="flex shrink-0 items-center gap-2 border-b border-surface-600/60 px-4 py-2">
          <span className="min-w-0 flex-1 truncate font-ui text-ui-base font-semibold text-ink-strong">{label}</span>
          <IconButton label="Close" onClick={() => closeMenu(true)}><CloseIcon /></IconButton>
        </div>
        {list}
      </div>
    </div>
  ) : place && (
    <div
      ref={menuRef}
      className="shell-popover fixed z-[70] flex flex-col overflow-hidden"
      style={{ left: place.left, top: place.top, bottom: place.bottom, width: place.width, maxHeight: place.maxHeight }}
    >
      {list}
    </div>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu(true) : openMenu())}
        onKeyDown={handleTriggerKey}
        className={cx(
          'inline-flex min-w-0 items-center gap-2 rounded-lg border bg-surface-800 text-left font-ui text-ink-strong transition-colors',
          'hover:border-slate-500 focus-visible:border-cyan-400 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          open ? 'border-cyan-400/70' : 'border-surface-600',
          size === 'sm' ? 'min-h-[32px] px-2.5 text-ui-xs' : 'min-h-[38px] px-3 text-ui-sm',
          className,
        )}
      >
        {selected?.icon !== undefined && selected?.icon !== null && <span aria-hidden="true" className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-ink-muted">{selected.icon}</span>}
        <span className={cx('min-w-0 flex-1 truncate', !selected && 'text-ink-muted')}>{selected?.label ?? placeholder ?? ''}</span>
        {selected?.trailing && <span className="inline-flex shrink-0 items-center">{selected.trailing}</span>}
        <span aria-hidden="true" className={cx('inline-flex shrink-0 text-ink-subtle transition-transform', open && 'rotate-180')}><Chevron /></span>
      </button>
      {menu && createPortal(menu, document.body)}
    </>
  );
}
