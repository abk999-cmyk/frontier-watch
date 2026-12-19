import { describe, expect, it } from 'vitest';
import type { AgiData, AsiData, AsiItem } from '../../../shared/types.ts';
import alan from '../../../public/data/alan.json';
import bt from '../../../public/data/breakthroughs.json';
import {
  activeLogFilterCount,
  activePreset,
  buildLog,
  buildLogAsync,
  dateCeiling,
  EMPTY_LOG_FILTERS,
  evidenceCounts,
  facetTotals,
  filterLog,
  filtersFromQuery,
  filtersToQuery,
  isCountdownView,
  logDate,
  logFacets,
  matchAsiToDiscoveries,
  presetFilters,
  sortLog,
  urlKey,
  type LogFilters,
} from './logModel.ts';

const L = (label: string, url: string) => ({ label, url });
const items: AsiItem[] = [
  { id: 4, phase: 1, label: 'First major new mathematical proof', keyword: 'Math proof', type: 'Computing', status: 'partial', links: [] },
  { id: 6, phase: 1, label: 'First new discovery', keyword: 'New discovery', type: 'Brain', status: 'partial', links: [] },
];
const agi: Pick<AgiData, 'log'> = {
  log: [
    { date: '2026-11-01', kind: 'pct', value: 99, title: 'Gemini 4 Neon', summary: 'Google result.', links: [L('a', 'https://deepmind.google/neon')] },
    { date: '2026-10-01', kind: 'info', title: 'A note', summary: '', links: [] },
    { date: '2026-10-01', kind: 'pct', value: 98, title: 'GPT-6', summary: 'OpenAI result.', links: [] },
  ],
};
const asi: Pick<AsiData, 'log' | 'events' | 'items' | 'discoveries'> = {
  items,
  events: [],
  discoveries: [{ n: 1, model: 'Claude', discovery: 'Riemann hypothesis', org: 'Anthropic', date: '2026-11-01', url: 'https://alan.example/riemann' }],
  log: [
    // Same URL as the Riemann breakthrough, same month → folded into it.
    { date: '2026-11-01', ids: [{ id: 4, status: 'partial' }], title: 'Riemann hypothesis solved with Claude', summary: 'Alan’s wording.', links: [L('paper', 'https://arxiv.org/abs/2611.00001'), L('x', 'https://x.com/a/status/1')] },
    // Same URL as a breakthrough, but four months apart → kept separate.
    { date: '2026-06-01', ids: [{ id: 6, status: 'partial' }], title: 'Old mention of the enigma result', summary: '', links: [L('enigma', 'https://openai.com/index/enigma')] },
    // First matching link hits two breakthroughs (a roundup) → kept separate.
    { date: '2026-10-01', ids: [{ id: 6, status: 'partial' }], title: 'Kosmos roundup', summary: '', links: [L('kosmos', 'https://kosmos.example/paper')] },
    // Only a homepage link → never matches.
    { date: '2026-09-01', ids: [], title: 'Homepage only', summary: '', links: [L('home', 'https://openai.com/')] },
  ],
};
const breakthroughs = [
  { id: 'riemann', date: '2026-11-20', title: 'Alpöge, working with Claude, proves the Riemann hypothesis', domain: 'math', field: 'number theory', org: 'Anthropic', system: 'Claude', significance: 5, verification: 'formal-proof', autonomy: 'collaborative', summary: 'Lean-certified.', url: 'https://arxiv.org/abs/2611.00001/', alanRef: 1, problem: 'Riemann hypothesis', tags: ['lean'] },
  { id: 'enigma', date: '2026-10-01', title: 'GPT-6 Astra breaks an Enigma message', domain: 'science', field: 'cryptanalysis', org: 'OpenAI', system: 'GPT-6 Astra', significance: 2, verification: 'claimed', autonomy: 'autonomous', summary: '', url: 'https://openai.com/index/enigma?utm_source=x', tags: [] },
  { id: 'kosmos-a', date: '2026-10-04', title: 'Kosmos finds A', domain: 'science', field: 'biology', org: 'FutureHouse', system: 'Kosmos', significance: 1, verification: 'claimed', autonomy: 'autonomous', summary: '', url: 'https://kosmos.example/paper', tags: [] },
  { id: 'kosmos-b', date: '2026-10-04', title: 'Kosmos finds B', domain: 'science', field: 'biology', org: 'FutureHouse', system: 'Kosmos', significance: 1, verification: 'claimed', autonomy: 'autonomous', summary: '', url: 'https://kosmos.example/paper', tags: [] },
  { id: 'old', date: '2016-03-04', title: 'MELVIN designs quantum experiments', domain: 'science', field: 'quantum optics', org: 'Vienna', system: 'MELVIN', significance: 1, verification: 'peer-reviewed', autonomy: 'tool', summary: '', url: 'https://journals.aps.org/prl/x', tags: [] },
];

const log = buildLog(agi, asi, breakthroughs);
const byId = (id: string) => log.find((e) => e.id === id)!;
const F = (p: Partial<LogFilters>): LogFilters => ({ ...EMPTY_LOG_FILTERS, ...p });

describe('urlKey', () => {
  it('ignores scheme, www, trailing slashes and tracking params; keeps meaningful queries', () => {
    expect(urlKey('https://www.arxiv.org/abs/1234/')).toBe('arxiv.org/abs/1234');
    expect(urlKey('http://openai.com/index/x?utm_source=a&s=20')).toBe('openai.com/index/x');
    expect(urlKey('https://youtube.com/watch?v=abc')).toBe('youtube.com/watch?v=abc');
    expect(urlKey('https://youtu.be/abc')).toBe('youtube.com/abc');
  });
  it('a homepage or garbage identifies nothing', () => {
    expect(urlKey('https://openai.com/')).toBeNull();
    expect(urlKey('not a url')).toBeNull();
    expect(urlKey(null)).toBeNull();
  });
});

describe('de-duplication', () => {
  it('folds an ASI entry into the breakthrough with the same URL in the same month', () => {
    const r = byId('bt-riemann');
    expect(r.kinds).toEqual(['breakthrough', 'asi']);
    expect(r.alanLog?.title).toBe('Riemann hypothesis solved with Claude');
    expect(r.indicators.map((i) => i.id)).toEqual([4]);
    expect(r.moved).toBe(true); // first evidence for #4
    expect(r.sources).toEqual(['curated', 'alan-disc', 'asi']);
    // The breakthrough's own link first; the duplicate arXiv URL from Alan is dropped.
    expect(r.links.map((l) => l.url)).toEqual(['https://arxiv.org/abs/2611.00001/', 'https://alan.example/riemann', 'https://x.com/a/status/1']);
    expect(log.some((e) => e.title === 'Riemann hypothesis solved with Claude' && e.kind === 'asi')).toBe(false);
  });
  it('keeps entries apart when the dates are too far apart, the match is ambiguous, or the link is a homepage', () => {
    for (const t of ['Old mention of the enigma result', 'Kosmos roundup', 'Homepage only']) expect(log.some((e) => e.kind === 'asi' && e.title === t)).toBe(true);
    expect(byId('bt-enigma').alanLog).toBeNull();
    expect(byId('bt-kosmos-a').alanLog).toBeNull();
  });
  it('drops a match two ASI entries both claim', () => {
    const a = [
      { id: 'a1', date: '2026-10-01', links: [{ label: 'x', url: 'https://e.com/p', host: 'e.com' }] },
      { id: 'a2', date: '2026-10-01', links: [{ label: 'y', url: 'https://e.com/p/', host: 'e.com' }] },
      { id: 'a3', date: '2026-10-01', links: [{ label: 'z', url: 'https://e.com/q', host: 'e.com' }] },
    ];
    const d = [
      { id: 'p', date: '2026-10-05', url: 'https://e.com/p' },
      { id: 'q', date: '2026-11-30', url: 'https://e.com/q' },
    ];
    expect([...matchAsiToDiscoveries(a, d)]).toEqual([['a3', 'q']]);
  });
  it('never folds countdown entries', () => {
    expect(log.filter((e) => e.sources.includes('agi')).map((e) => e.kind)).toEqual(['countdown', 'countdown', 'note']);
  });
});

describe('buildLog', () => {
  it('is newest first, countdown before other kinds on the same date, undated last', () => {
    expect(log.map((e) => e.date)).toEqual([...log.map((e) => e.date)].sort((a, b) => b.localeCompare(a)));
    const oct = log.filter((e) => e.date === '2026-10-01').map((e) => e.kind);
    expect(oct).toEqual(['countdown', 'asi', 'breakthrough', 'note']);
    expect(log.map((e) => e.rank)).toEqual(log.map((_, i) => i));
    const withUndated = buildLog(agi, asi, [...breakthroughs, { id: 'u', title: 'Undated thing', domain: 'math', significance: 1 }]);
    expect(withUndated.at(-1)?.title).toBe('Undated thing');
    expect(logDate(withUndated.at(-1)!, true)).toBe('Undated');
  });
  it('carries countdown deltas, lab groups and facet values', () => {
    const neon = log.find((e) => e.title === 'Gemini 4 Neon')!;
    expect([neon.pct, neon.prevPct, neon.delta, neon.moved]).toEqual([99, 98, 1, true]);
    expect(neon.groups).toEqual(['google']);
    expect(byId('bt-riemann').groups).toEqual(['anthropic']);
    expect(byId('bt-riemann').fv.fields).toEqual(['number theory']);
    expect(byId('bt-riemann').fv.verifs).toEqual(['formal-proof']);
  });
  it('the yielding build gives the same feed', async () => {
    let pauses = 0;
    const a = await buildLogAsync(agi, asi, breakthroughs, async () => void pauses++);
    expect(a).toEqual(log);
    expect(pauses).toBe(2);
  });
  it('survives missing or malformed inputs', () => {
    expect(buildLog(null, null, null)).toEqual([]);
    expect(buildLog({ log: [] }, { log: [], events: [], items: [], discoveries: [] }, [{ nope: true }, null])).toEqual([]);
  });
  it('formats dates to the source precision', () => {
    expect(logDate({ date: '2026-11-20', precision: 'day' }, false)).toBe('20 Nov');
    expect(logDate({ date: '2026-11-20', precision: 'day' }, true)).toBe('20 Nov 2026');
    expect(logDate({ date: '2026-11-01', precision: 'month' }, false)).toBe('Nov');
    expect(logDate({ date: '2026-11-01', precision: 'month' }, true)).toBe('Nov 2026');
    expect(logDate({ date: '2016-01-01', precision: 'year' }, true)).toBe('2016');
  });
});

describe('filters', () => {
  it('type matches every kind a row stands for (folded breakthroughs count as ASI evidence)', () => {
    const r = filterLog(log, F({ kinds: ['asi'] }));
    expect(r.map((e) => e.id)).toContain('bt-riemann');
    expect(r.every((e) => e.kinds.includes('asi'))).toBe(true);
  });
  it('breakthrough-only attributes exclude other kinds', () => {
    expect(filterLog(log, F({ sig: { min: 4 } })).map((e) => e.id)).toEqual(['bt-riemann']);
    expect(filterLog(log, F({ verifs: ['claimed'] })).every((e) => e.kind === 'breakthrough')).toBe(true);
    expect(filterLog(log, F({ hasProblem: true })).map((e) => e.id)).toEqual(['bt-riemann']);
    expect(filterLog(log, F({ pct: { min: 99 } })).map((e) => e.title)).toEqual(['Gemini 4 Neon']);
  });
  it('indicator filters must hold for the same indicator', () => {
    expect(filterLog(log, F({ indicators: ['4'] })).map((e) => e.id)).toEqual(['bt-riemann']);
    expect(filterLog(log, F({ indicators: ['4'], itypes: ['Brain'] }))).toEqual([]);
    expect(filterLog(log, F({ phases: ['1'], itypes: ['Brain'] })).map((e) => e.title)).toEqual(['Kosmos roundup', 'Old mention of the enigma result']);
  });
  it('moved, date, labs, sources and search', () => {
    expect(filterLog(log, F({ moved: true })).every((e) => e.moved)).toBe(true);
    expect(filterLog(log, F({ date: { mode: 'before', to: '2020-01-01' } })).map((e) => e.id)).toEqual(['bt-old']);
    expect(filterLog(log, F({ labs: ['openai'] })).map((e) => e.title)).toEqual(['GPT-6', 'GPT-6 Astra breaks an Enigma message']);
    expect(filterLog(log, F({ sources: ['alan-disc'] })).map((e) => e.id)).toEqual(['bt-riemann']);
    expect(filterLog(log, F({ q: 'alan’s wording' })).map((e) => e.id)).toEqual(['bt-riemann']);
    expect(filterLog(log, F({ q: 'riemann lean' })).map((e) => e.id)).toEqual(['bt-riemann']);
  });
  it('facet counts ignore their own filter', () => {
    const f = F({ kinds: ['breakthrough'], sig: { min: 1 } });
    const fc = logFacets(log, f);
    expect(fc.kinds.get('countdown')).toBeUndefined(); // sig excludes countdown rows
    expect(fc.kinds.get('breakthrough')).toBe(5);
    expect(fc.kinds.get('asi')).toBe(1); // the folded Riemann row
    expect(fc.verifs.get('claimed')).toBe(3);
    expect(fc.indicators.get('4')).toBe(1);
  });
  it('counts active filters without search, and totals every facet value', () => {
    expect(activeLogFilterCount(F({ q: 'x' }))).toBe(0);
    expect(activeLogFilterCount(F({ kinds: ['asi'], moved: true, sig: { min: 2 }, date: { mode: 'after', from: '2026-01-01' } }))).toBe(4);
    expect(facetTotals(log).kinds[0]).toEqual(['breakthrough', 5]);
  });
});

describe('presets, deep links and views', () => {
  const today = '2026-11-21';
  it('applies and recognises presets (keeping search)', () => {
    const f = presetFilters('breakthroughs', today, 'claude');
    expect(f.q).toBe('claude');
    expect(activePreset(f, today)).toBe('breakthroughs');
    expect(activePreset({ ...f, moved: true }, today)).toBeNull();
    expect(activePreset(EMPTY_LOG_FILTERS, today)).toBeNull();
    expect(filterLog(log, presetFilters('month', today)).map((e) => e.id)).toEqual(['bt-riemann', 'agi-0']);
    expect(filterLog(log, presetFilters('countdown', today)).map((e) => e.title)).toEqual(['Gemini 4 Neon']);
  });
  it('reads deep links', () => {
    expect(filtersFromQuery('preset=countdown', today).kinds).toEqual(['countdown']);
    expect(filtersFromQuery('type=asi,bogus&indicator=6&lab=anthropic&q=x', today)).toMatchObject({ kinds: ['asi'], indicators: ['6'], labs: ['anthropic'], q: 'x' });
    expect(filtersFromQuery('preset=nope', today)).toEqual(EMPTY_LOG_FILTERS);
  });
  it('writes search and presets back to the URL, round-tripping through filtersFromQuery', () => {
    expect(filtersToQuery(EMPTY_LOG_FILTERS, today)).toBe('');
    expect(filtersToQuery(presetFilters('countdown', today, 'gemini'), today)).toBe('preset=countdown&q=gemini');
    const f: LogFilters = { ...EMPTY_LOG_FILTERS, kinds: ['asi', 'breakthrough'], indicators: ['6'], labs: ['anthropic'], q: ' riemann ' };
    const q = filtersToQuery(f, today);
    expect(q).toBe('type=asi,breakthrough&indicator=6&lab=anthropic&q=riemann');
    expect(filtersFromQuery(q, today)).toEqual({ ...f, q: 'riemann' });
    for (const id of ['countdown', 'breakthroughs', 'month', 'asi-status']) expect(activePreset(filtersFromQuery(filtersToQuery(presetFilters(id, today), today), today), today)).toBe(id);
  });
  it('shows the countdown chart only for countdown-only type filters', () => {
    expect(isCountdownView({ kinds: ['countdown'] })).toBe(true);
    expect(isCountdownView({ kinds: ['countdown', 'note'] })).toBe(true);
    expect(isCountdownView({ kinds: ['countdown', 'asi'] })).toBe(false);
    expect(isCountdownView({ kinds: [] })).toBe(false);
  });
  it('date ceiling for the checklist replay', () => {
    expect(dateCeiling({ mode: 'before', to: '2025-03-31' })).toBe('2025-03-31');
    expect(dateCeiling({ mode: 'between', from: '2025-01-01', to: '2025-06-30' })).toBe('2025-06-30');
    expect(dateCeiling({ mode: 'after', from: '2025-01-01' })).toBeNull();
    expect(dateCeiling({ mode: 'any' })).toBeNull();
  });
  it('sorts by move size and significance, newest first on ties', () => {
    expect(sortLog(log, 'oldest')[0].id).toBe('bt-old');
    expect(sortLog(log, 'significance')[0].id).toBe('bt-riemann');
    expect(sortLog(log, 'delta')[0].title).toBe('Gemini 4 Neon');
    expect(sortLog(log, 'newest')).toBe(log);
  });
  it('counts evidence per indicator', () => {
    expect(evidenceCounts(log).get(6)).toBe(2);
  });
});

describe('real data', () => {
  const real = buildLog((alan as any).agi, (alan as any).asi, (bt as any).breakthroughs);
  const a = (alan as any).asi;
  it('merges all four sources without losing or duplicating rows', () => {
    const merged = real.filter((e) => e.alanLog).length;
    expect(merged).toBeGreaterThan(20);
    expect(real.length).toBe((alan as any).agi.log.length + a.log.length + (bt as any).breakthroughs.length - merged);
    expect(new Set(real.map((e) => e.id)).size).toBe(real.length);
    // Every row of Alan's discoveries table is represented (folded into its curated row).
    const alanNs = new Set(real.flatMap((e) => e.disc?.alan.map((r) => r.n) ?? []));
    for (const d of a.discoveries) expect(alanNs.has(d.n)).toBe(true);
  });
  it('is sorted newest first and every row has a title', () => {
    for (let i = 1; i < real.length; i++) expect(real[i - 1].date >= real[i].date).toBe(true);
    expect(real.every((e) => e.title.trim().length > 0)).toBe(true);
  });
  it('presets return something', () => {
    for (const id of ['countdown', 'breakthroughs', 'moved', 'asi-status', 'verified']) expect(filterLog(real, presetFilters(id, '2026-12-18')).length).toBeGreaterThan(0);
  });
});
