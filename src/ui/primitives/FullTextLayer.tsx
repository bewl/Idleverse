import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isCutOff, placeFullText } from '@/ui/primitives/fullText';

const HOVER_DELAY_MS = 200;
const REFRESH_MS = 250;
const SQUEEZED_WIDTH = 24;

interface FullText {
  anchor: HTMLElement;
  lines: string[];
}

function cutOff(element: HTMLElement): boolean {
  return isCutOff(getComputedStyle(element).textOverflow, element.scrollWidth, element.clientWidth);
}

function cutOffInside(element: HTMLElement): HTMLElement[] {
  return Array.from(element.querySelectorAll<HTMLElement>('*')).filter(cutOff);
}

function cutOffAround(target: EventTarget | null): HTMLElement | null {
  let element = target instanceof Element ? target : null;
  while (element && element !== document.body) {
    if (element instanceof HTMLElement && cutOff(element)) return element;
    element = element.parentElement;
  }
  const control = target instanceof Element ? target.closest<HTMLElement>('button, a') : null;
  return control && cutOffInside(control).some(part => part.clientWidth < SQUEEZED_WIDTH) ? control : null;
}

function linesOf(anchor: HTMLElement): string[] {
  const parts = cutOff(anchor) ? [anchor] : cutOffInside(anchor);
  return parts.map(part => part.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** <summary>Shows the full text of anything on screen that ends in an ellipsis, when the pointer rests on it or the keyboard focuses it. Mounted once for the whole app, so no screen has to ask for it.</summary> */
export function FullTextLayer() {
  const [shown, setShown] = useState<FullText | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const anchor = shown?.anchor ?? null;

  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    let focused: HTMLElement | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      current = null;
      focused = null;
      setShown(null);
    };
    const reveal = (element: HTMLElement) => {
      const lines = linesOf(element);
      setShown(lines.length > 0 ? { anchor: element, lines } : null);
    };
    const onPointerOver = (event: PointerEvent) => {
      const element = cutOffAround(event.target);
      if (element && element === current) return;
      hide();
      if (!element) return;
      current = element;
      timer = window.setTimeout(() => reveal(element), HOVER_DELAY_MS);
    };
    const onFocusIn = (event: FocusEvent) => {
      hide();
      const target = event.target;
      if (target instanceof HTMLElement && target.matches('button, a, input, [role]:not([role="dialog"]):not([role="menu"]):not([role="listbox"])') && target.matches(':focus-visible')) {
        focused = target;
        reveal(target);
      }
    };
    const onScroll = () => {
      if (focused) reveal(focused);
      else hide();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('scroll', onScroll, true);
    document.documentElement.addEventListener('pointerleave', hide);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('scroll', onScroll, true);
      document.documentElement.removeEventListener('pointerleave', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useEffect(() => {
    if (!anchor) return;
    const timer = window.setInterval(() => {
      const lines = anchor.isConnected ? linesOf(anchor) : [];
      setShown(previous => {
        if (previous?.anchor !== anchor) return previous;
        if (lines.length === 0) return null;
        return previous.lines.join('\n') === lines.join('\n') ? previous : { anchor, lines };
      });
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [anchor]);

  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!shown || !label) {
      setPlace(null);
      return;
    }
    setPlace(placeFullText(
      shown.anchor.getBoundingClientRect(),
      { width: label.offsetWidth, height: label.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    ));
  }, [shown]);

  if (!shown) return null;
  return createPortal(
    <div
      ref={labelRef}
      aria-hidden
      data-full-text
      className="pointer-events-none fixed z-[90] w-max max-w-xs rounded-lg border border-surface-600 bg-surface-900 px-2.5 py-1.5 font-ui text-ui-sm text-ink-strong shadow-xl"
      style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? 'visible' : 'hidden' }}
    >
      {shown.lines.map((line, index) => <p key={index} className="break-words">{line}</p>)}
    </div>,
    document.body,
  );
}
