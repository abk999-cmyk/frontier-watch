import type { LabGroup, LabId } from '../../shared/types.ts';

export const LAB_GROUPS: LabGroup[] = ['openai', 'anthropic', 'google', 'xai', 'china'];

/** SVG path (10×10 box) of each lab's shape: drawn by <LabMark> and used as the ECharts symbol. */
export const LAB_PATH: Record<LabGroup, string> = {
  openai: 'M0.5 5a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0 -9 0Z',
  anthropic: 'M5 0L10 5L5 10L0 5Z',
  google: 'M5 0.4L9.8 9.2H0.2Z',
  xai: 'M0.8 0.8H9.2V9.2H0.8Z',
  china: 'M5 0.2L9.8 3.7L7.95 9.4H2.05L0.2 3.7Z',
  other: 'M3 1H7A2 2 0 0 1 9 3V7A2 2 0 0 1 7 9H3A2 2 0 0 1 1 7V3A2 2 0 0 1 3 1Z',
};

/**
 * `shape` is the legacy ECharts built-in symbol (Chinese labs used 'pin'); new charts use
 * `symbol`, which matches the ⬟ pentagon and <LabMark> exactly.
 */
export const LAB_META: Record<LabGroup, { label: string; shape: 'circle' | 'diamond' | 'triangle' | 'rect' | 'pin' | 'roundRect'; glyph: string; symbol: string }> = {
  openai: { label: 'OpenAI', shape: 'circle', glyph: '●', symbol: 'circle' },
  anthropic: { label: 'Anthropic', shape: 'diamond', glyph: '◆', symbol: 'diamond' },
  google: { label: 'Google', shape: 'triangle', glyph: '▲', symbol: 'triangle' },
  xai: { label: 'xAI', shape: 'rect', glyph: '■', symbol: 'rect' },
  china: { label: 'Chinese labs', shape: 'pin', glyph: '⬟', symbol: `path://${LAB_PATH.china}` },
  other: { label: 'Other', shape: 'roundRect', glyph: '▪', symbol: 'roundRect' },
};

export const LAB_NAME: Record<LabId, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google DeepMind',
  xai: 'xAI',
  deepseek: 'DeepSeek',
  alibaba: 'Alibaba Qwen',
  moonshot: 'Moonshot AI',
  zhipu: 'Zhipu (Z.ai)',
};

export const labVar = (g: LabGroup) => `var(--lab-${g})`;
