import { lazy, Suspense, useEffect, useState, type LazyExoticComponent, type ReactNode } from 'react';
import { Footer, Header } from './components/Header.tsx';
import { ErrorBoundary, TabSkeleton } from './components/ui/basic.tsx';
import { TAB_CODE } from './lib/data.ts';
import { TAB_LABEL, useSelectedModel, useTab, type TabId } from './lib/ui-state.ts';

const ModelDrawer = lazy(() => import('./components/ModelDrawer.tsx').then((m) => ({ default: m.ModelDrawer })));

/** One lazy chunk per section; the same loaders prefetchTab() warms on hover/touch/focus. */
const VIEWS = Object.fromEntries(Object.entries(TAB_CODE).map(([id, load]) => [id, lazy(load)])) as Record<TabId, LazyExoticComponent<() => React.JSX.Element>>;

export default function App() {
  const tab = useTab();
  const View = VIEWS[tab];
  useEffect(() => {
    document.title = tab === 'now' ? 'Frontier Watch' : `${TAB_LABEL[tab]} · Frontier Watch`;
  }, [tab]);
  return (
    // Phones: room at the bottom for the fixed tab bar (56px + the home-indicator inset).
    <div className="pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0">
      <Header />
      {/* Keyed wrapper: a new section remounts and plays a short CSS fade-in. The footer renders
          with the section, not under the skeleton, and <main> is at least a screen tall, so
          nothing visible moves when a section (or a block inside it) finishes loading. */}
      <div key={tab} className="tab-enter">
        <Suspense
          fallback={
            <Main>
              <TabSkeleton />
            </Main>
          }
        >
          <Main>
            <ErrorBoundary label={TAB_LABEL[tab]}>
              <View />
            </ErrorBoundary>
          </Main>
          <Footer />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <DrawerGate />
      </Suspense>
    </div>
  );
}

function Main({ children }: { children: ReactNode }) {
  return <main className="mx-auto min-h-[calc(100svh-var(--hdr,64px))] max-w-[1280px] px-5 pt-5 md:px-6 md:pt-12 lg:px-10">{children}</main>;
}

/** The model sheet's code (and data) loads the first time any model is opened, not on page load. */
function DrawerGate() {
  const id = useSelectedModel();
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (id) setWanted(true);
  }, [id]);
  return wanted || id ? <ModelDrawer /> : null;
}
