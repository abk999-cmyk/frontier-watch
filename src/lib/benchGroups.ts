import type { BenchGroup } from '../../shared/types.ts';

/** Benchmark group names, shared by Models (matrix headers, the model sheet) and Trends (benchmark pickers). */
export const GROUP_LABEL: Record<BenchGroup, string> = {
  hle: "Humanity's Last Exam",
  swe: 'Software engineering',
  agentic: 'Agentic',
  science: 'Science',
  math: 'Math',
  bio: 'Biology',
  index: 'Indices & reasoning',
};

/** Short forms for pills. */
export const GROUP_SHORT: Record<BenchGroup, string> = { hle: 'HLE', swe: 'SWE', agentic: 'Agentic', science: 'Science', math: 'Math', bio: 'Bio', index: 'Indices' };
