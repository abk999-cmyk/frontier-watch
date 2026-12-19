import { describe, expect, it } from 'vitest';
import type { EciPoint, MetrPoint, Model } from '../../../shared/types.ts';
import { buildModelIndex, datePill, inDate, inScope, isSelected, listSummary, matchWeights, resolveOpen, selectionOf, type ScopeState } from './filterModel.ts';

const model = (id: string, name: string, labGroup: Model['labGroup'], released: string, openWeights: boolean | null): Model =>
  ({ id, name, lab: 'openai', labGroup, released, tier: 'flagship', status: 'released', openWeights }) as Model;
const eci = (name: string, labGroup: EciPoint['labGroup'], date: string, open: boolean, modelId?: string): EciPoint => ({ name, labGroup, date, open, modelId, org: '', eci: 150, low: 148, high: 152 });
const metr = (name: string, labGroup: MetrPoint['labGroup'], date: string, modelId?: string): MetrPoint => ({ name, labGroup, date, modelId, p50: 60 });

const MODELS = [model('gpt-5', 'GPT-5', 'openai', '2025-08-07', false), model('qwen3', 'Qwen3', 'china', '2025-04-29', null), model('claude-4', 'Claude 4', 'anthropic', '2025-05-22', false)];
const ECI = [
  eci('GPT-5 (high)', 'openai', '2025-08-07', false, 'gpt-5'),
  eci('Qwen3', 'china', '2025-04-29', true), // no modelId: merged into the registry entry by name
  eci('Llama 4 Maverick', 'other', '2025-04-05', true),
];
const METR = [metr('GPT-2 XL', 'openai', '2019-11-05'), metr('Claude 4', 'anthropic', '2025-05-22')];
const IDX = buildModelIndex(MODELS, ECI, METR);

describe('buildModelIndex', () => {
  it('unions registry, ECI and METR models without duplicates', () => {
    const keys = IDX.options.map((o) => o.key);
    expect(keys).toEqual(expect.arrayContaining(['gpt-5', 'qwen3', 'claude-4', 'n:llama4maverick', 'n:gpt2xl']));
    expect(keys).toHaveLength(5);
  });
  it('orders by lab group, then newest first', () => {
    expect(IDX.options.map((o) => o.key)).toEqual(['gpt-5', 'n:gpt2xl', 'claude-4', 'qwen3', 'n:llama4maverick']);
  });
  it('fills open-weights from Epoch when the registry is silent', () => {
    expect(IDX.options.find((o) => o.key === 'qwen3')!.open).toBe(true);
  });
});

describe('open weights', () => {
  it('resolves by registry id, then the source flag, then by name', () => {
    expect(resolveOpen({ modelId: 'gpt-5', name: 'whatever', open: true }, IDX)).toBe(false);
    expect(resolveOpen({ name: 'Unlisted', open: true }, IDX)).toBe(true);
    expect(resolveOpen({ name: 'llama 4 maverick' }, IDX)).toBe(true);
    expect(resolveOpen({ name: 'Mystery model' }, IDX)).toBeNull();
  });
  it('never lets unknown openness through an open/closed filter', () => {
    expect(matchWeights(null, 'all')).toBe(true);
    expect(matchWeights(null, 'open')).toBe(false);
    expect(matchWeights(null, 'closed')).toBe(false);
    expect(matchWeights(true, 'open')).toBe(true);
    expect(matchWeights(true, 'closed')).toBe(false);
  });
});

describe('model selection', () => {
  it('matches registry picks by id and by name, loose picks by name', () => {
    const sel = selectionOf(['gpt-5', 'n:llama4maverick'], IDX);
    expect(isSelected({ modelId: 'gpt-5', name: 'GPT-5 (high)' }, sel)).toBe(true);
    expect(isSelected({ name: 'gpt 5' }, sel)).toBe(true);
    expect(isSelected({ name: 'Llama-4 Maverick' }, sel)).toBe(true);
    expect(isSelected({ name: 'Claude 4', modelId: 'claude-4' }, sel)).toBe(false);
    expect(isSelected({ name: 'GPT-5' }, selectionOf([], IDX))).toBe(false);
  });
});

describe('inDate', () => {
  it('accepts ISO dates and epoch ms, inclusively', () => {
    const f = { mode: 'between' as const, from: '2025-01-01', to: '2025-06-30' };
    expect(inDate('2025-01-01', f)).toBe(true);
    expect(inDate(Date.UTC(2025, 5, 30), f)).toBe(true);
    expect(inDate(Date.UTC(2025, 6, 1), f)).toBe(false);
  });
  it('drops undated points only while a date filter is on', () => {
    expect(inDate(undefined, { mode: 'any' })).toBe(true);
    expect(inDate(null, { mode: 'after', from: '2024-01-01' })).toBe(false);
    expect(inDate(NaN, { mode: 'after', from: '2024-01-01' })).toBe(false);
  });
});

describe('inScope', () => {
  const base: ScopeState = { labs: new Set(['openai', 'anthropic', 'china', 'other']), date: { mode: 'any' }, weights: 'all', mode: 'highlight', sel: selectionOf([], IDX) };
  const gpt = { modelId: 'gpt-5', name: 'GPT-5', g: 'openai' as const, date: '2025-08-07' };
  const qwen = { name: 'Qwen3', g: 'china' as const, date: '2025-04-29' };
  it('applies labs, date and weights', () => {
    expect(inScope(gpt, base, IDX)).toBe(true);
    expect(inScope(gpt, { ...base, labs: new Set(['china']) }, IDX)).toBe(false);
    expect(inScope(gpt, { ...base, date: { mode: 'before', to: '2025-01-01' } }, IDX)).toBe(false);
    expect(inScope(gpt, { ...base, weights: 'open' }, IDX)).toBe(false);
    expect(inScope(qwen, { ...base, weights: 'open' }, IDX)).toBe(true);
  });
  it('only "show only" mode removes unpicked models', () => {
    const sel = selectionOf(['qwen3'], IDX);
    expect(inScope(gpt, { ...base, sel }, IDX)).toBe(true);
    expect(inScope(gpt, { ...base, sel, mode: 'only' }, IDX)).toBe(false);
    expect(inScope(qwen, { ...base, sel, mode: 'only' }, IDX)).toBe(true);
  });
});

describe('pills', () => {
  it('summarises long selections', () => {
    expect(listSummary(['A', 'B', 'C', 'D'], (v) => v.toLowerCase())).toBe('a, b +2');
    expect(listSummary(['A'], (v) => v)).toBe('A');
  });
  it('labels an active date filter and skips an empty one', () => {
    expect(datePill('d', 'Released', { mode: 'after', from: '2025-01-01' }, () => {})!.label).toMatch(/^Released: /);
    expect(datePill('d', 'Released', { mode: 'any' }, () => {})).toBeNull();
  });
});
