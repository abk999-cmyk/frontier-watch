import { useEffect, useRef } from 'react';

/**
 * Esc closes the topmost layer only (a popover inside a sheet closes before the sheet).
 * Sheets, drawers and popovers register here instead of each listening to `keydown`.
 */
const stack: { current: () => void }[] = [];
let bound = false;

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !stack.length) return;
  e.preventDefault();
  stack[stack.length - 1].current();
}

export function useEscape(active: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!active) return;
    if (!bound) {
      window.addEventListener('keydown', onKey);
      bound = true;
    }
    const entry = { get current() { return ref.current; } };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}

/** True while any sheet/popover is open (the shell skips 1–5 section keys then). */
export const hasOpenLayer = () => stack.length > 0;
