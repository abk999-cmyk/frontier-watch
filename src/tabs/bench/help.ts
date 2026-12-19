// Inline help for the Models section (what the old "How to read" sub-tab said), shown in the
// column headers' InfoTips and the phone legend.

/** Short names for the phone "Rank by" chips. */
export const SHORT: Record<string, string> = {
  eci: 'ECI',
  'frontiermath-t4-v2': 'FrontierMath T4',
  'arc-agi-2': 'ARC-AGI-2',
  'arc-agi-3': 'ARC-AGI-3',
  'swe-bench-pro-public': 'SWE-bench Pro',
  'terminal-bench-4.1': 'Terminal-Bench',
  hle: 'HLE',
  'gpqa-diamond': 'GPQA Diamond',
};

/** One or two sentences per headline benchmark. */
export const HEADLINE_HELP: Record<string, string> = {
  eci: 'Epoch Capabilities Index: one scale stitched together from many benchmarks (Claude 3.5 Sonnet ≈ 130, GPT-5 ≈ 150). Independent, from Epoch AI.',
  'frontiermath-t4-v2': 'FrontierMath Tier 4 (v2): the hardest tier of research-level maths problems. Not comparable with v1.',
  'arc-agi-2': 'ARC-AGI-2: abstract grid puzzles, the harder successor to ARC-AGI.',
  'arc-agi-3': 'ARC-AGI-3: interactive, game-based ARC; the model has to explore to learn the rules.',
  'swe-bench-pro-public': 'SWE-bench Pro (public set): Scale AI’s long-horizon, enterprise-style software tasks.',
  'terminal-bench-4.1': 'Terminal-Bench 4.1: agentic tasks in a real terminal, with the verifier-hardened 4.0 task set.',
  hle: 'Humanity’s Last Exam: 2,500 expert-written questions across 100+ subjects. Runs without tools only.',
  'gpqa-diamond': 'GPQA Diamond: 198 graduate-level science questions. Saturated: frontier models sit near the noise ceiling, so it sits last and greyed.',
};

/** The model column's InfoTip: how to read a cell. */
export const HOW_TO_READ =
  'Each cell is the model’s best published score across effort levels; on a tie an independent run wins. L marks a lab-reported number (model card, launch post); the rest are independent runs (Epoch AI, ARC Prize, Scale, tbench.ai…). ★ = beat every model released before it. Benchmark versions are never merged, and a dash means nobody published a number: nothing is imputed.';
