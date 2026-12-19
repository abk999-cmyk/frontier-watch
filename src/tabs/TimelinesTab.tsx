import { useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from '../components/ui/basic.tsx';
import { Page, SourceLine, sourcesHref } from '../components/ne/index.ts';
import { useSummary, useTimelines } from '../lib/data.ts';
import { Ai2040Section } from './timelines/Ai2040Panel.tsx';
import { DetailSheet, type Selection } from './timelines/DetailSheet.tsx';
import { summarizeLag } from './timelines/lag.ts';
import { MediansSection } from './timelines/Medians.tsx';
import { Hero, ProxySection } from './timelines/Scorecard.tsx';
import { TrackSection } from './timelines/Track.tsx';
import { normalizeTimelines } from './timelines/types.ts';

// Forecasts: "Are the forecasts right?" One glance (the headline and four vitals), then the
// proxy-by-proxy scorecard, the scenario's track, the authors' own medians, and AI 2040.

const JUMPS = [
  { id: 'fc-ai2027', label: 'AI 2027' },
  { id: 'fc-ai2040', label: 'AI 2040' },
  { id: 'fc-medians', label: 'Authors’ medians' },
] as const;
type JumpId = (typeof JUMPS)[number]['id'];

/** In-page jumps (buttons, not hash links: the hash is the route). The section in view is marked. */
function JumpNav({ onJump }: { onJump: (id: JumpId) => void }) {
  const [current, setCurrent] = useState<JumpId>('fc-ai2027');
  useEffect(() => {
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = JUMPS.find((j) => seen.get(j.id));
        if (first) setCurrent(first.id);
      },
      { rootMargin: '-30% 0px -55% 0px' },
    );
    for (const j of JUMPS) {
      const el = document.getElementById(j.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return (
    <nav aria-label="On this page" className="flex flex-wrap gap-2">
      {JUMPS.map((j) => (
        <button
          key={j.id}
          type="button"
          aria-current={current === j.id ? 'location' : undefined}
          onClick={() => onJump(j.id)}
          className={`hit t-small h-9 rounded-[8px] px-3 font-medium transition-colors duration-150 ${current === j.id ? 'bg-surface-2 text-ink' : 'text-ink-2 hover:text-ink'}`}
        >
          {j.label}
        </button>
      ))}
    </nav>
  );
}

export default function TimelinesTab() {
  const raw = useTimelines();
  // "Now" is the build date, as on the Now page, so both pages quote the same lag.
  const { asOf: now } = useSummary();
  const data = useMemo(() => normalizeTimelines(raw), [raw]);
  const summary = useMemo(() => summarizeLag(data.proxies, now), [data.proxies, now]);
  const milestones = data.ai2027?.milestones ?? [];
  const paceRaw = (raw as { ai2027?: { authorsPaceEstimate?: unknown } } | null)?.ai2027?.authorsPaceEstimate;

  const [sel, setSel] = useState<Selection | null>(null);
  const close = useCallback(() => setSel(null), []);
  const [ai2040Open, setAi2040Open] = useState(false);

  const jump = useCallback((id: JumpId) => {
    if (id === 'fc-ai2040') setAi2040Open(true);
    // Let an opening section render before scrolling to it.
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  }, []);

  return (
    <Page>
      <div id="fc-ai2027" className="flex flex-col gap-6">
        <JumpNav onJump={jump} />
        <Hero summary={summary} milestones={milestones} proxies={data.proxies} published={data.ai2027?.published ?? null} now={now} />
      </div>

      <ErrorBoundary label="Proxy by proxy">
        <ProxySection proxies={data.proxies} summary={summary} onOpen={setSel} />
      </ErrorBoundary>

      <ErrorBoundary label="The scenario’s track">
        <TrackSection ai2027={data.ai2027} proxies={data.proxies} lags={summary.lags} now={now} onOpen={setSel} />
      </ErrorBoundary>

      <ErrorBoundary label="Authors’ medians">
        <MediansSection updates={data.updates} paceRaw={paceRaw} summary={summary} now={now} />
      </ErrorBoundary>

      <div className="flex flex-col gap-6">
        <ErrorBoundary label="AI 2040">
          <Ai2040Section data={data.ai2040} open={ai2040Open} onToggle={() => setAi2040Open((o) => !o)} />
        </ErrorBoundary>
        <SourceLine href={sourcesHref({ section: 'forecasts' })}>
          <a href="https://ai-2027.com" target="_blank" rel="noreferrer noopener" className="hit text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
            AI Futures Project
          </a>{' '}
          (AI 2027, its grading and the authors’ updates) ·{' '}
          <a href="https://ai-2040.com" target="_blank" rel="noreferrer noopener" className="hit text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
            AI 2040
          </a>
          ; reality dates from Epoch AI, METR, company filings and Gallup
        </SourceLine>
      </div>

      <DetailSheet sel={sel} onClose={close} onOpen={setSel} milestones={milestones} proxies={data.proxies} lags={summary.lags} now={now} />
    </Page>
  );
}
