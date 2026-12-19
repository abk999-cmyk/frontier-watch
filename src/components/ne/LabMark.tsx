import type { ReactNode } from 'react';
import type { AsiStatus, LabGroup } from '../../../shared/types.ts';
import { ASI_RING_STROKE, ASI_STATUS } from '../../lib/asi.ts';
import { LAB_META, LAB_PATH, labVar } from '../../lib/labs.ts';

/**
 * Lab identity: the lab colour AND its shape (● OpenAI, ◆ Anthropic, ▲ Google, ■ xAI,
 * ⬟ Chinese labs), drawn as SVG so every shape has the same optical size (the Unicode glyphs
 * don't). Text next to it stays ink; only the mark wears the colour. Sized in em (0.75em).
 *   <LabMark group="openai" />             mark only (screen readers hear the lab name)
 *   <LabMark group="openai" label />       mark + "OpenAI"
 *   <LabMark group="china" label="Kimi" /> mark + custom text
 *   <LabMark group="xai" dim />            50% opacity (an "off" filter state)
 */
export function LabMark({ group, label, dim = false, className = '' }: { group: LabGroup; label?: boolean | ReactNode; dim?: boolean; className?: string }) {
  const meta = LAB_META[group];
  const mark = <ShapeSvg path={LAB_PATH[group]} color={labVar(group)} dim={dim} />;
  if (!label)
    return (
      <span className={`inline-flex items-center ${className}`} title={meta.label}>
        {mark}
        <span className="sr-only">{meta.label}</span>
      </span>
    );
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {mark}
      <span>{label === true ? meta.label : label}</span>
    </span>
  );
}

function ShapeSvg({ path, color, dim }: { path: string; color: string; dim: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 10 10" className="inline-block h-[0.75em] w-[0.75em] shrink-0" style={{ fill: color, opacity: dim ? 0.5 : 1 }}>
      <path d={path} />
    </svg>
  );
}

const GROUP_BY_GLYPH = new Map(Object.entries(LAB_META).map(([g, m]) => [m.glyph, g as LabGroup]));

/**
 * A shape mark in any colour, for callers that only have a text glyph (filter options, legend
 * keys): the lab shapes (● ◆ ▲ ■ ⬟ ▪) are drawn as the same SVG as <LabMark>, so ◆ never shrinks
 * to a dot at small sizes; any other glyph (✓ ◐ ○ ?) is drawn as text in a 0.75em box.
 */
export function GlyphMark({ glyph, color, dim = false }: { glyph: string; color: string; dim?: boolean }) {
  const g = GROUP_BY_GLYPH.get(glyph);
  if (g) return <ShapeSvg path={LAB_PATH[g]} color={color} dim={dim} />;
  return (
    <span aria-hidden className="inline-flex w-[0.75em] shrink-0 justify-center leading-none" style={{ color, opacity: dim ? 0.5 : 1 }}>
      {glyph}
    </span>
  );
}

/**
 * ASI indicator status as form + colour (src/lib/asi.ts, the same mapping as the Now ring):
 * a large signal disc (achieved), a smaller ink-2 disc (partial), a hollow ink-3 ring (not
 * yet). Decorative: put the status word next to it (or pass `label`).
 */
export function AsiMark({ status, label, className = '' }: { status: AsiStatus; label?: boolean | ReactNode; className?: string }) {
  const s = ASI_STATUS[status];
  const mark = (
    <svg aria-hidden viewBox="0 0 10 10" className="inline-block h-[0.75em] w-[0.75em] shrink-0">
      <circle cx="5" cy="5" r={s.r} fill={s.fill} stroke={s.stroke} strokeWidth={s.stroke === 'none' ? 0 : ASI_RING_STROKE} />
    </svg>
  );
  if (!label) return <span className={`inline-flex items-center ${className}`}>{mark}</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {mark}
      <span>{label === true ? s.word : label}</span>
    </span>
  );
}
