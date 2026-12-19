import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTopBarSlot } from '../../lib/ui-state.ts';

/**
 * Renders its children into the right side of the phone top bar (hidden from md up), e.g. the
 * Models page's Filters button. Render the desktop version in the page itself with
 * `max-md:hidden`. One slot user per page.
 */
export function TopBarSlot({ children }: { children: ReactNode }) {
  const el = useTopBarSlot();
  return el ? createPortal(children, el) : null;
}
