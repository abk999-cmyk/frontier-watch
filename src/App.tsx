import { lazy, Suspense } from 'react';
import { Header } from './components/Header.tsx';
import { ErrorBoundary, TabSkeleton } from './components/ui/basic.tsx';
import { useSelectedModel, useTab, type TabId } from './lib/ui-state.ts';
import { useEffect, useState } from 'react';

const ModelDrawer = lazy(() => import('./components/ModelDrawer.tsx').then((m) => ({ default: m.ModelDrawer })));
const SpaceBackground = lazy(() => import('./components/three/SpaceBackground.tsx').then((m) => ({ default: m.SpaceBackground })));
const AlanTab = lazy(() => import('./tabs/AlanTab.tsx'));
const BenchmarksTab = lazy(() => import('./tabs/BenchmarksTab.tsx'));
const ChartsTab = lazy(() => import('./tabs/ChartsTab.tsx'));
const TimelinesTab = lazy(() => import('./tabs/TimelinesTab.tsx'));
const ReferencesTab = lazy(() => import('./tabs/ReferencesTab.tsx'));

const VIEWS: Record<TabId, React.LazyExoticComponent<() => React.JSX.Element>> = {
  alan: AlanTab,
  benchmarks: BenchmarksTab,
  charts: ChartsTab,
  timelines: TimelinesTab,
  references: ReferencesTab,
};

export default function App() {
  const tab = useTab();
  const View = VIEWS[tab];
  return (
    <>
      <Suspense fallback={null}>
        <SpaceBackground />
      </Suspense>
      <Header />
      <main className="mx-auto max-w-[1520px] px-4 pb-24 pt-6 sm:px-6">
        {/* Keyed wrapper: a new tab remounts and plays a short CSS fade-in. */}
        <div key={tab} className="tab-enter">
          <ErrorBoundary label="Tab">
            <Suspense fallback={<TabSkeleton />}>
              <View />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Footer />
      <Suspense fallback={null}>
        <DrawerGate />
      </Suspense>
    </>
  );
}

/** The model drawer's code (and data) loads the first time any model is opened, not on page load. */
function DrawerGate() {
  const id = useSelectedModel();
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (id) setWanted(true);
  }, [id]);
  return wanted || id ? <ModelDrawer /> : null;
}

function Footer() {
  return (
    <footer className="border-t border-line py-8 text-[11.5px] text-ink-3">
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <span>
          Data: <a className="underline decoration-line-2 underline-offset-2 hover:text-ink" href="https://epoch.ai/benchmarks" target="_blank" rel="noreferrer">Epoch AI</a> (CC-BY) ·{' '}
          <a className="underline decoration-line-2 underline-offset-2 hover:text-ink" href="https://lifearchitect.ai/agi/" target="_blank" rel="noreferrer">Dr Alan D. Thompson, LifeArchitect.ai</a> ·{' '}
          <a className="underline decoration-line-2 underline-offset-2 hover:text-ink" href="https://ai-2027.com" target="_blank" rel="noreferrer">AI Futures Project</a> · lab model cards ·{' '}
          <a className="underline decoration-line-2 underline-offset-2 hover:text-ink" href="#references">all references →</a>
        </span>
        <span className="font-mono">keys 1–4 switch tabs · Esc closes panels</span>
      </div>
    </footer>
  );
}
