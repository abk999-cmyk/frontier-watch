// The one ASI-status mapping (Alan D. Thompson's 50 indicators), shared by every display: the
// Now ring, Log's checklist, feed tags and filter lists. Pure (no React, no DOM).
//
// Status is never colour alone: each status has its own form (filled large disc, smaller
// filled disc, hollow ring) and always travels with its word. "Achieved" wears the signal
// colour: the one sanctioned use of lime besides "now" (docs/DESIGN.md › Tokens).
import type { AsiStatus } from '../../shared/types.ts';

export interface AsiStatusMeta {
  /** Sentence-case label ("Not yet"). */
  label: string;
  /** Inline word ("not yet"). */
  word: string;
  /** Disc fill (a CSS colour) or 'none' for the hollow ring. */
  fill: string;
  /** Ring stroke, or 'none'. */
  stroke: string;
  /** Radius in a 10 × 10 box (the ring's stroke is drawn inside it). */
  r: number;
  /** Text stand-in where an SVG can't go (ECharts tooltips, plain strings). */
  glyph: string;
}

/** Matches the Now ring: achieved = large signal disc, partial = smaller ink-2 disc, not yet = ink-3 ring. */
export const ASI_STATUS: Record<AsiStatus, AsiStatusMeta> = {
  achieved: { label: 'Achieved', word: 'achieved', fill: 'var(--signal)', stroke: 'none', r: 5, glyph: '●' },
  partial: { label: 'Partial', word: 'partial', fill: 'var(--ink-2)', stroke: 'none', r: 3.5, glyph: '•' },
  none: { label: 'Not yet', word: 'not yet', fill: 'none', stroke: 'var(--ink-3)', r: 3.1, glyph: '○' },
};

/** Ring stroke width in the 10 × 10 box. */
export const ASI_RING_STROKE = 1.2;

/** Display order (most advanced first). */
export const ASI_STATUS_ORDER: AsiStatus[] = ['achieved', 'partial', 'none'];
