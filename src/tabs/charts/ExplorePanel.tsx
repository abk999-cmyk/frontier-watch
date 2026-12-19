import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Button, PageHeader, Section } from '../../components/ne/index.ts';
import { ErrorBoundary } from '../../components/ui/basic.tsx';
import { ChartSkeleton, useNarrow } from './common.tsx';
import { TrendsFilterPills, TrendsFilters } from './filters.tsx';

// Each block's code (and, for the skyline, scores.json) loads on its first tap.
const CapabilitySpacePanel = lazy(() => import('./CapabilitySpacePanel.tsx'));
const SkylinePanel = lazy(() => import('./SkylinePanel.tsx'));
const EffortPanel = lazy(() => import('./EffortPanel.tsx'));

type Scene = 'space' | 'skyline';

/**
 * Trends › Explore in 3D: the heavier, demoted views. Nothing here loads until tapped, and at most
 * one WebGL scene is mounted at a time: loading one returns the other to its flat preview.
 */
export default function ExplorePanel() {
  // Which WebGL scene is live (one at a time), and which blocks have been opened at all.
  const [live, setLive] = useState<Scene | null>(null);
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const open = (k: string) => setOpened((s) => new Set(s).add(k));
  const narrow = useNarrow();
  const h = narrow ? 380 : 520;

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-3">
        <PageHeader
          title="Explore in 3D"
          lede="Three heavier views for poking around, each loaded only when you ask. One 3D scene runs at a time."
          actions={<TrendsFilters />}
        />
        <TrendsFilterPills />
      </div>

      <Section id="space" level={3} title="Capability space" lede="Every model Epoch rates, by release date, ECI and a third axis: training compute, METR horizon or lab.">
        <Block h={h}>
          <CapabilitySpacePanel live={live === 'space'} onLoad={() => setLive('space')} />
        </Block>
      </Section>

      <Section id="skyline" level={3} title="Benchmark skyline" lede="One bar per flagship model and benchmark: how high each score sits within that benchmark’s range.">
        {opened.has('skyline') ? (
          <Block h={h}>
            <SkylinePanel live={live === 'skyline'} onLoad={() => setLive('skyline')} />
          </Block>
        ) : (
          <Intro
            h={h}
            art={<SkylineArt />}
            note="Loads the full score table and three.js"
            onLoad={() => {
              open('skyline');
              setLive('skyline');
            }}
            label="Load 3D view"
          />
        )}
      </Section>

      <Section id="effort" level={3} title="Effort against tokens" lede="Does thinking harder pay off? Scores by reasoning-effort level, or against cost and output tokens per task.">
        {opened.has('effort') ? (
          <Block h={h}>
            <EffortPanel />
          </Block>
        ) : (
          <Intro h={narrow ? 240 : 320} art={<EffortArt />} note="A 2D chart from Epoch’s effort sweeps" onLoad={() => open('effort')} label="Show chart" />
        )}
      </Section>
    </div>
  );
}

function Block({ h, children }: { h: number; children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<ChartSkeleton h={h + 56} />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Static first paint for a block whose data and code haven't loaded yet. */
function Intro({ h, art, note, label, onLoad }: { h: number; art: ReactNode; note: string; label: string; onLoad: () => void }) {
  return (
    <div className="relative overflow-hidden rounded-[12px] border border-line" style={{ height: h }}>
      {art}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
        <Button variant="primary" onClick={onLoad}>
          {label}
        </Button>
        <span className="t-small rounded-[6px] bg-ground px-2 text-ink-3">{note}</span>
      </div>
    </div>
  );
}

/** Decorative skyline silhouette (no data needed). */
function SkylineArt() {
  const bars = Array.from({ length: 48 }, (_, i) => 0.18 + 0.7 * (i / 47) ** 1.6 * (0.75 + 0.25 * Math.sin(i * 2.1)));
  return (
    <svg viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 w-full opacity-40">
      {bars.map((b, i) => (
        <rect key={i} x={i * 10 + 2} width={6} y={100 - b * 100} height={b * 100} fill="var(--ink-3)" />
      ))}
    </svg>
  );
}

/** Decorative diminishing-returns curves (no data needed). */
function EffortArt() {
  const curve = (k: number, y0: number) =>
    Array.from({ length: 30 }, (_, i) => `${20 + i * 15},${90 - y0 - k * Math.log1p(i * 0.6) * 14}`).join(' ');
  return (
    <svg viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full opacity-40">
      {[0.9, 1.3, 1.7].map((k, i) => (
        <polyline key={k} points={curve(k, i * 6)} fill="none" stroke="var(--ink-3)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
