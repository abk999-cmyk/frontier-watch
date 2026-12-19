import { Section, Tag } from '../../components/ne/index.ts';
import type { Citation } from './types.ts';
import { CopyButton, Ext } from './ui.tsx';

/** Attribution text for every upstream whose data this dashboard republishes. */
export function CitePanel({ citations, generatedAt }: { citations: Citation[]; generatedAt: string }) {
  const all = [`Frontier Watch (personal AI-progress dashboard), data compiled ${generatedAt.slice(0, 10)} from:`, ...citations.map((c) => `- ${c.text}`)].join('\n');
  return (
    <Section
      id="src-cite"
      title="Cite this data"
      lede="Attribution for the datasets republished here. Model cards, papers, filings and news are linked, not copied; lab-reported scores are labelled wherever they appear."
      actions={citations.length > 0 ? <CopyButton text={all} label="Copy all" /> : undefined}
    >
      <ul className="m-0 list-none border-t border-line-2 p-0">
        {citations.map((c) => (
          <li key={c.id} className="flex flex-col gap-2 border-b border-line py-5 last:border-b-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="font-semibold text-ink">{c.source}</span>
              <Tag>{c.license}</Tag>
              <CopyButton text={c.text} className="ml-auto" />
            </div>
            <p className="t-small m-0 max-w-[880px] select-all break-words border-l-2 border-line pl-3 text-ink-2">{c.text}</p>
            <Ext href={c.url} className="t-small self-start break-all text-ink-3">
              {c.url.replace(/^https?:\/\//, '')} ↗
            </Ext>
          </li>
        ))}
      </ul>
    </Section>
  );
}
