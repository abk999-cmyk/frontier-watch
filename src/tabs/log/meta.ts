// Labels and marks for the Log section. Status colours are for state badges only and always
// travel with a word (or a distinct shape), never colour alone. ASI indicator status uses the
// site-wide mapping in src/lib/asi.ts (ASI_STATUS, drawn by <AsiMark>), the same as Now's ring.
import type { Autonomy, Verification } from './discoveriesModel.ts';

export const VERIF_META: Record<Verification | 'unknown', { label: string; hint: string; tone: 'good' | 'warn' | 'critical' | 'neutral' }> = {
  'formal-proof': { label: 'Formal proof', hint: 'Proof checked in Lean', tone: 'good' },
  'peer-reviewed': { label: 'Peer-reviewed', hint: 'Published in a refereed venue', tone: 'good' },
  'expert-endorsed': { label: 'Expert-endorsed', hint: 'Independent experts accepted it; not yet refereed', tone: 'neutral' },
  claimed: { label: 'Claimed', hint: 'Reported by the authors; nobody has checked it yet', tone: 'warn' },
  disputed: { label: 'Disputed', hint: 'Substantive public objections are unresolved', tone: 'critical' },
  unknown: { label: 'Not graded', hint: 'From Alan’s list; not yet in the curated file', tone: 'neutral' },
};

export const AUTONOMY_META: Record<Autonomy | 'unknown', { label: string; hint: string }> = {
  tool: { label: 'AI as tool', hint: 'AI used as an instrument inside a human-directed project' },
  collaborative: { label: 'Human + AI', hint: 'Humans and AI iterated together; both contributed core ideas' },
  autonomous: { label: 'AI end-to-end', hint: 'The AI produced the core result from a problem statement' },
  unknown: { label: 'Not graded', hint: 'Not graded' },
};

export const DOMAIN_LABEL: Record<string, string> = { math: 'Math', science: 'Science', unknown: 'Unclassified' };
