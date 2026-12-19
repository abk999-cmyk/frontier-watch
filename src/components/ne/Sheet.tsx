import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from '../../lib/layers.ts';
import type { P } from './icons.tsx';

/**
 * Modal sheet for details and filters. `side="auto"` (default) is a bottom sheet on phones
 * (< 768px) and a right-hand side sheet from md. Esc (topmost layer only), the close button
 * and a tap on the scrim close it; focus moves in on open and back to the trigger on close;
 * the page behind doesn't scroll. Slides on `translate` only, 180ms; no animation library.
 */
export function Sheet({
  open,
  onClose,
  title,
  eyebrow,
  description,
  side = 'auto',
  width = 440,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** 13px line above the title (e.g. a lab or a date). */
  eyebrow?: ReactNode;
  description?: ReactNode;
  side?: 'auto' | 'right' | 'bottom';
  /** Side-sheet width in px (bottom sheets are full width). */
  width?: number;
  /** Sticky bottom row, e.g. "Clear all" + "Show 23 results". */
  footer?: ReactNode;
  children?: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      return;
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 200);
    return () => clearTimeout(t);
  }, [open]);

  // Paint the closed position once, then flip to open so the slide-in transition runs.
  useLayoutEffect(() => {
    if (!mounted || !open || !panel.current) return;
    panel.current.getBoundingClientRect();
    setShown(true);
    panel.current.focus({ preventScroll: true });
  }, [mounted, open]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prev;
      returnTo.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  useEscape(open, onClose);

  if (!mounted) return null;
  const state = shown ? 'open' : 'closed';
  const pos =
    side === 'right'
      ? 'right-0 top-0 h-full border-l'
      : side === 'bottom'
        ? 'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-[12px] border-t'
        : 'max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[85dvh] max-md:rounded-t-[12px] max-md:border-t md:right-0 md:top-0 md:h-full md:border-l';
  const sideWidth = side === 'bottom' ? undefined : `min(${width}px, 100vw)`;

  return createPortal(
    <>
      <div aria-hidden className="ne-sheet-overlay fixed inset-0 z-40 bg-black/50" data-state={state} onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        data-side={side}
        data-state={state}
        className={`ne-sheet fixed z-50 flex flex-col border-line-2 bg-surface outline-none ${pos} ${side === 'auto' ? 'max-md:w-full md:w-[var(--sheet-w)]' : side === 'bottom' ? 'w-full' : 'w-[var(--sheet-w)]'}`}
        style={sideWidth ? ({ '--sheet-w': sideWidth } as React.CSSProperties) : undefined}
      >
        {side !== 'right' && <div aria-hidden className={`mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-2 ${side === 'auto' ? 'md:hidden' : ''}`} />}
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4 md:px-6">
          <div className="min-w-0">
            {eyebrow && <div className="t-small mb-0.5 text-ink-3">{eyebrow}</div>}
            {title && (
              <h2 id={titleId} className="t-subhead m-0 text-ink">
                {title}
              </h2>
            )}
            {description && <p className="t-small m-0 mt-1 text-ink-2">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-ink-2 hover:text-ink">
            <CloseIcon size={16} />
          </button>
        </header>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 md:px-6 ${footer ? 'pb-4' : 'pb-[max(16px,env(safe-area-inset-bottom))]'}`}>{children}</div>
        {footer && <footer className="flex shrink-0 items-center gap-3 border-t border-line px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6">{footer}</footer>}
      </div>
    </>,
    document.body,
  );
}

export function CloseIcon({ size = 14, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden className={className}>
      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
