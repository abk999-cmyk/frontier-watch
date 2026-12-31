import { describe, expect, it } from 'vitest';
import { akaLabel, akaSearch, akaTitle, primaryAka, type Aka } from './aka.ts';

const model7: Aka = { name: 'Model 7', kind: 'internal', status: 'confirmed' };
const doug: Aka = { name: 'Doug', kind: 'pretrain', status: 'reported' };

describe('internal names', () => {
  it('labels say what the name is and how sure we are', () => {
    expect(akaLabel(model7)).toBe('Model 7');
    expect(akaLabel(doug)).toBe('Doug base, reported');
  });
  it('prefers a confirmed name for the row, whatever the order', () => {
    expect(primaryAka([doug, model7])).toBe(model7);
    expect(primaryAka([doug])).toBe(doug);
    expect(primaryAka([])).toBeUndefined();
    expect(primaryAka(undefined)).toBeUndefined();
  });
  it('keeps test names and disputed names out of rows', () => {
    expect(primaryAka([{ name: 'gpt2-chatbot', kind: 'preview', status: 'confirmed' }])).toBeUndefined();
    expect(primaryAka([{ name: 'Fennec', kind: 'codename', status: 'disputed' }, doug])).toBe(doug);
  });
  it('lists every name for tooltips and search', () => {
    expect(akaTitle([model7, doug])).toBe('Internal name: Model 7 (confirmed)\nBase model: Doug (reported)');
    expect(akaSearch([model7, doug])).toBe('Model 7 Doug');
    expect(akaSearch(undefined)).toBe('');
  });
});
