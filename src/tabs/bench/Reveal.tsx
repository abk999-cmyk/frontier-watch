import { useState, type ReactNode } from 'react';
import { Button } from '../../components/ne/Button.tsx';

/** A long list behind a button, so a sheet or popover stays short and the list's search box
 *  only takes focus when asked for. */
export function Reveal({ label, open = false, children }: { label: string; open?: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open);
  return shown ? (
    <>{children}</>
  ) : (
    <Button size="sm" onClick={() => setShown(true)}>
      {label}
    </Button>
  );
}
