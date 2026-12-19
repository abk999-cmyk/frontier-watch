import { describe, expect, it } from 'vitest';
import { resolveHash, sourcesHref } from './ui-state.ts';

describe('resolveHash', () => {
  it('accepts the new section ids', () => {
    for (const id of ['now', 'models', 'trends', 'forecasts', 'log', 'sources']) expect(resolveHash(`#${id}`)).toEqual({ tab: id, query: '', redirect: null });
  });
  it('redirects pre-redesign hashes and keeps the query', () => {
    expect(resolveHash('#alan').tab).toBe('now');
    expect(resolveHash('#benchmarks')).toEqual({ tab: 'models', query: '', redirect: '#models' });
    expect(resolveHash('#charts').redirect).toBe('#trends');
    expect(resolveHash('#timelines').redirect).toBe('#forecasts');
    expect(resolveHash('#references?host=arxiv.org&kind=paper')).toEqual({ tab: 'sources', query: 'host=arxiv.org&kind=paper', redirect: '#sources?host=arxiv.org&kind=paper' });
  });
  it('falls back to Now for empty or unknown hashes', () => {
    expect(resolveHash('').tab).toBe('now');
    expect(resolveHash('#nope?x=1')).toEqual({ tab: 'now', query: '', redirect: null });
  });
});

describe('sourcesHref', () => {
  it('builds a filtered Sources link', () => {
    expect(sourcesHref()).toBe('#sources');
    expect(sourcesHref({ host: 'epoch.ai', q: '' })).toBe('#sources?host=epoch.ai');
  });
});
