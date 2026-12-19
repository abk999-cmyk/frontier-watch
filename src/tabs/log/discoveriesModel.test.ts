import { describe, expect, it } from 'vitest';
import alan from '../../../public/data/alan.json';
import bt from '../../../public/data/breakthroughs.json';
import { buildDiscoveries, orgParts, type AlanDiscovery } from './discoveriesModel.ts';

const curated = [
  {
    id: 'erdos-728',
    date: '2026-01-06T00:00:00.000Z',
    title: 'Erdős problem #728 solved',
    domain: 'math',
    field: 'number theory',
    system: 'Aristotle',
    model: 'GPT-5.2 Pro',
    org: 'OpenAI / Harmonic (operated by Kevin Barreto)',
    significance: 2,
    verification: 'formal-proof',
    autonomy: 'autonomous',
    tags: ['erdos', 'lean', 'erdos'],
    problem: 'Erdős #728',
    alanRef: 12,
    summary: 'Solved more or less autonomously.',
    url: 'https://example.com/728',
  },
  { id: 'alphafold2', date: '2020-11-30', title: 'AlphaFold 2', domain: 'science', field: 'structural biology', system: 'AlphaFold 2', org: 'DeepMind', significance: 5, verification: 'peer-reviewed', autonomy: 'tool', url: 'https://example.com/af2' },
  { id: 'claimed-thing', date: '2026-08', title: 'Claimed result', domain: 'science', significance: '3', verification: 'claimed', org: 'Anthropic (elicited by David Roe)', url: 'https://example.com/c' },
  { id: 'bad-verif', date: '2025-05-01', title: 'Odd fields', domain: 'chemistry', significance: 9, verification: 'rumoured', autonomy: 'magic', alanRef: [99] },
  { id: 'no-title', date: '2025-01-01' },
];
const alanRows: AlanDiscovery[] = [
  { n: 12, model: 'GPT-5.2', discovery: 'Erdős #728', org: 'OpenAI', date: '2026-01-01', url: 'https://x.com/1' },
  { n: 13, model: 'Claude S4.5', discovery: 'Found a new enzyme', org: 'Stanford', date: '2025-11-01' },
  { n: 14, model: 'Gemini/AE', discovery: 'Better matrix multiplication', org: 'GDM', date: 'sometime' },
];

const list = buildDiscoveries(curated, alanRows);
const get = (id: string) => list.find((d) => d.id === id)!;

describe('merge', () => {
  it('merges Alan rows referenced by alanRef and drops them as standalone entries', () => {
    expect(get('erdos-728')).toMatchObject({ source: 'both', date: '2026-01-06', precision: 'day', problem: 'Erdős #728', tags: ['erdos', 'lean'] });
    expect(get('erdos-728').alan.map((r) => r.n)).toEqual([12]);
    expect(list.find((d) => d.id === 'alan-12')).toBeUndefined();
  });
  it('keeps unreferenced Alan rows with unknown grades', () => {
    expect(get('alan-13')).toMatchObject({ source: 'alan', significance: null, verification: null, autonomy: null, domain: null, precision: 'month', date: '2025-11-01', labs: ['anthropic'] });
    expect(get('alan-14')).toMatchObject({ date: null, orgs: ['Google DeepMind'], labs: ['google'] });
  });
  it('guards bad and missing curated fields', () => {
    expect(get('bad-verif')).toMatchObject({ domain: null, verification: null, autonomy: null, significance: 5, source: 'curated', tags: [], problem: null, model: null });
    expect(get('claimed-thing')).toMatchObject({ significance: 3, precision: 'month', date: '2026-08-01' });
    expect(list.find((d) => d.id === 'no-title')).toBeUndefined();
    expect(buildDiscoveries(undefined, undefined)).toEqual([]);
  });
  it('builds model and lab facets from model, system and Alan rows', () => {
    expect(get('erdos-728').models).toEqual(['GPT-5.2 Pro', 'Aristotle', 'GPT-5.2']);
    expect(get('erdos-728').labs).toEqual(['openai']);
    expect(get('alphafold2').labs).toEqual(['google']);
  });
  it('sorts newest first, undated last', () => {
    expect(list[0].id).toBe('claimed-thing');
    expect(list.at(-1)!.id).toBe('alan-14');
  });
});

describe('orgParts', () => {
  it('splits, strips parentheticals and merges DeepMind spellings', () => {
    expect(orgParts('Google DeepMind / Isomorphic Labs')).toEqual(['Google DeepMind', 'Isomorphic Labs']);
    expect(orgParts('DeepMind with University of Oxford and University of Sydney mathematicians')).toEqual(['Google DeepMind']);
    expect(orgParts('Anthropic (elicited by David Roe)')).toEqual(['Anthropic']);
    expect(orgParts('UoT/HMS')).toEqual(['UoT', 'HMS']);
    expect(orgParts('GDM')).toEqual(['Google DeepMind']);
    expect(orgParts(null)).toEqual([]);
  });
});

describe('real data', () => {
  it('merges breakthroughs.json with alan.json discoveries without losing rows', () => {
    const real = buildDiscoveries((bt as any).breakthroughs, (alan as any).asi.discoveries);
    const refs = new Set(((bt as any).breakthroughs as any[]).flatMap((b) => (b.alanRef == null ? [] : [].concat(b.alanRef))).map(Number));
    const alanN = ((alan as any).asi.discoveries as AlanDiscovery[]).map((r) => r.n);
    const unreferenced = alanN.filter((n) => !refs.has(n)).length;
    expect(real.length).toBe((bt as any).breakthroughs.length + unreferenced);
    expect(new Set(real.map((d) => d.id)).size).toBe(real.length);
  });
});
