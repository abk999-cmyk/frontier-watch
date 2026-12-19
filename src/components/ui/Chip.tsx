import type { ReactNode } from 'react';
import type { LabGroup } from '../../../shared/types.ts';
import { LAB_META, labVar } from '../../lib/labs.ts';
import { GlyphMark } from '../ne/LabMark.tsx';

/**
 * Toggle chip (32px pill; a 44px hit box on touch). Two looks, same API:
 * - a lab chip, with `lab` (preferred) or `color` + `glyph`: on = hairline + surface-2 fill; off =
 *   dashed hairline, dimmed mark. The mark is the lab's SVG shape (as <LabMark> draws it) and carries the
 *   colour; the text never does.
 * - without: a preset chip ("Frontier now"). On = ink outline; off = line-2 outline.
 */
export function Chip({
  active,
  onClick,
  lab,
  color,
  glyph,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  /** Lab chip: draws <LabMark group={lab}>. */
  lab?: LabGroup;
  /** Legacy lab chip: a colour plus a lab glyph (● ◆ ▲ ■ ⬟), drawn as the same SVG shape. */
  color?: string;
  glyph?: string;
  children: ReactNode;
  title?: string;
}) {
  const marked = !!(lab || color);
  const look = marked
    ? active
      ? 'border-line-2 bg-surface-2 text-ink'
      : 'border-dashed border-line-2 text-ink-3 hover:text-ink-2'
    : active
      ? 'border-ink text-ink'
      : 'border-line-2 text-ink-2 hover:text-ink';
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      title={title}
      className={`hit inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] transition-colors duration-150 ${look}`}
    >
      {marked && <GlyphMark glyph={lab ? LAB_META[lab].glyph : (glyph ?? '●')} color={lab ? labVar(lab) : color!} dim={!active} />}
      {children}
    </button>
  );
}
