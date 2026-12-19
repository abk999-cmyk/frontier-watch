import { describe, expect, it } from 'vitest';
import { parseAlanDate, parseAsiLog } from './alan.ts';

const header = 'Date,Indicators,Short,Long,Links,Achieved,Square,Square status\n';
const row = (cells: string[]) => cells.map((c) => `"${c.replace(/"/g, '""')}"`).join(',') + '\n';
const filler = Array.from({ length: 50 }, (_, i) => row(['Jan/2025', '1', `filler ${i}`, '', '', '', '', ''])).join('');

describe('parseAsiLog', () => {
  it('maps the CSV columns to log rows', () => {
    const csv =
      header +
      row([
        'May/2026',
        '4, 5',
        'Short text',
        '<strong>OpenAI model disproves a conjecture.</strong><br> More detail here.',
        '<a href="https://openai.com/x" target="_blank">Announce</a>, <a href="/relative">skip</a>',
        '4',
        '',
        '',
      ]) +
      filler;
    const [first] = parseAsiLog(csv);
    expect(first).toEqual({
      date: '2026-05-01',
      ids: [
        { id: 4, status: 'achieved' },
        { id: 5, status: 'partial' },
      ],
      title: 'OpenAI model disproves a conjecture.',
      summary: 'More detail here.',
      links: [{ label: 'Announce', url: 'https://openai.com/x' }],
    });
  });

  it('falls back to Short when Long has no bold title, and day-precision dates keep the month', () => {
    const log = parseAsiLog(header + row(['30/Oct/2024', '2', 'Gemini writes code.', '', '', '', '', '']) + filler);
    expect(log[0]).toMatchObject({ date: '2024-10-01', title: 'Gemini writes code.', summary: '' });
    expect(parseAlanDate('30/Oct/2024')).toBe('2024-10-01');
  });

  it('refuses a suspiciously short log', () => {
    expect(() => parseAsiLog(header + row(['Jan/2025', '1', 'x', '', '', '', '', '']))).toThrow(/short/);
  });
});
