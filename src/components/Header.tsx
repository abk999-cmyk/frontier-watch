import { Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import { prefetchTab, useSummary } from '../lib/data.ts';
import { hasOpenLayer } from '../lib/layers.ts';
import { setTheme, useTheme } from '../lib/theme.ts';
import { getTab, SECTIONS, setTab, setTopBarSlot, TAB_LABEL, useTab, type TabId } from '../lib/ui-state.ts';
import { Logo, MoonIcon, SearchIcon, SectionIcon, SunIcon } from './ne/icons.tsx';

// The app shell. Reads only summary.json (for "Data as of"); never a big bundle.

/** Same-page hash links that switch section without a full hashchange round trip. */
const go = (id: TabId) => (e: MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  setTab(id);
};
const warm = (id: TabId) => () => prefetchTab(id);

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function DataAsOf() {
  const { asOf } = useSummary();
  // Formatted inline ("18 Dec 2026") so lib/format.ts stays out of the initial bundle.
  const [y, m, d] = asOf.split('-').map(Number);
  return <span className="t-small whitespace-nowrap text-ink-3">Data as of {`${d} ${MON[m - 1]} ${y}`}</span>;
}

function ThemeButton({ phone = false }: { phone?: boolean }) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={
        phone
          ? 'flex h-11 w-11 items-center justify-center text-ink-2 hover:text-ink'
          : 'flex h-9 w-9 items-center justify-center rounded-[8px] border border-line-2 bg-surface text-ink-2 transition-colors duration-150 hover:text-ink'
      }
    >
      {theme === 'dark' ? <MoonIcon /> : <SunIcon />}
    </button>
  );
}

/** Desktop: the five sections as a hairline-underlined row; phone: a fixed bottom tab bar. */
export function Header() {
  const tab = useTab();
  const ref = useRef<HTMLElement>(null);
  const sentinel = useRef<HTMLSpanElement>(null);
  const [scrolled, setScrolled] = useState(false);

  // Publish the sticky header's height as --hdr (full-height views size against it).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Phone top bar shows the wordmark at the top of Now, the section name once scrolled.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Keys 1–5 switch sections; ⌘K / Ctrl+K opens Sources. (Esc is handled by each sheet.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // Already on Sources: leave the URL (and its ?filters) alone and push no duplicate
        // entry; the page's search box focuses itself (src/tabs/references/RefList.tsx).
        if (getTab() !== 'sources') setTab('sources');
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || hasOpenLayer() || (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) return;
      const s = SECTIONS.find((x) => x.key === e.key);
      if (s) setTab(s.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const phoneTitle = tab === 'now' && !scrolled ? 'Frontier Watch' : TAB_LABEL[tab];

  return (
    <>
      <span ref={sentinel} aria-hidden className="pointer-events-none absolute left-0 top-10 h-px w-px" />
      {/* Safe-area padding: the status bar in a home-screen install (viewport-fit=cover). */}
      <header ref={ref} className="sticky top-0 z-30 border-b border-line bg-ground pt-[env(safe-area-inset-top)]">
        {/* Desktop and tablet */}
        <div className="mx-auto hidden h-16 max-w-[1280px] items-stretch gap-6 px-6 md:flex lg:gap-8 lg:px-10">
          <a href="#now" onClick={go('now')} onPointerEnter={warm('now')} className="flex shrink-0 items-center gap-2.5 text-ink no-underline">
            <Logo />
            <span className="flex flex-col">
              <span className="text-[15px] font-semibold leading-5 tracking-[-0.01em]">Frontier Watch</span>
              <span className="hidden text-[12px] leading-4 text-ink-3 lg:block">Abhinav’s AGI observatory</span>
            </span>
          </a>
          <nav aria-label="Sections" className="flex items-stretch gap-1">
            {SECTIONS.map((s) => {
              const on = tab === s.id;
              return (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  onClick={go(s.id)}
                  onPointerEnter={warm(s.id)}
                  onFocus={warm(s.id)}
                  aria-current={on ? 'page' : undefined}
                  title={`${s.label} (${s.key})`}
                  className={`flex items-center border-b-2 px-3 pt-0.5 text-[14px] font-medium no-underline transition-colors duration-150 ${on ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
                >
                  {s.label}
                </a>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {/* A same-width placeholder holds the row steady until summary.json arrives. */}
            <span className="hidden xl:inline">
              <Suspense fallback={<span aria-hidden className="t-small invisible whitespace-nowrap">Data as of 18 Dec 2026</span>}>
                <DataAsOf />
              </Suspense>
            </span>
            <a
              href="#sources"
              onClick={go('sources')}
              onPointerEnter={warm('sources')}
              onFocus={warm('sources')}
              aria-current={tab === 'sources' ? 'page' : undefined}
              title="Sources (⌘K)"
              className={`flex h-9 items-center gap-2 whitespace-nowrap rounded-[8px] border bg-surface px-3 text-[13px] no-underline transition-colors duration-150 ${tab === 'sources' ? 'border-ink text-ink' : 'border-line-2 text-ink-2 hover:text-ink'}`}
            >
              <SearchIcon />
              Sources
              <span className="hidden font-mono text-[12px] text-ink-3 lg:inline">⌘K</span>
            </a>
            <ThemeButton />
          </div>
        </div>

        {/* Phone top bar: title on the left; the page's slot, Sources and theme on the right. */}
        <div className="flex h-[52px] items-center justify-between gap-2 pl-5 pr-1 md:hidden">
          <a href="#now" onClick={go('now')} className="flex h-11 min-w-0 items-center gap-2 text-ink no-underline">
            <Logo size={20} />
            <span className="truncate text-[15px] font-semibold tracking-[-0.01em]">{phoneTitle}</span>
          </a>
          {/* flex-1 + justify-end: the group's left edge stays put when a section fills the slot,
              so the icons don't register as a layout shift. */}
          <div className="flex flex-1 items-center justify-end">
            <div ref={setTopBarSlot} className="flex items-center empty:hidden" />
            <a href="#sources" onClick={go('sources')} onTouchStart={warm('sources')} aria-label="Sources" aria-current={tab === 'sources' ? 'page' : undefined} className={`flex h-11 w-11 items-center justify-center ${tab === 'sources' ? 'text-ink' : 'text-ink-2'}`}>
              <SearchIcon size={18} />
            </a>
            <ThemeButton phone />
          </div>
        </div>
      </header>

      {/* Phone tab bar: the same five sections, ≥ 44px targets, above the home indicator. */}
      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ground pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid h-14 grid-cols-5 px-1">
          {SECTIONS.map((s) => {
            const on = tab === s.id;
            return (
              <a
                key={s.id}
                href={`#${s.id}`}
                onClick={go(s.id)}
                onTouchStart={warm(s.id)}
                aria-current={on ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[12px] font-medium leading-4 no-underline ${on ? 'text-ink' : 'text-ink-3'}`}
              >
                <SectionIcon id={s.id} active={on} />
                {s.label}
              </a>
            );
          })}
        </div>
      </nav>
    </>
  );
}

export function Footer() {
  const a = 'hit text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink';
  return (
    <footer className="mt-16 border-t border-line lg:mt-[88px]">
      <div className="t-small mx-auto flex max-w-[1280px] flex-wrap justify-between gap-3 px-5 pb-8 pt-6 text-ink-3 md:px-6 lg:px-10">
        {/* Touch: 44px lines, so each link's 44px hit box (`hit`) has its own line. */}
        <p className="m-0 pointer-coarse:leading-[44px]">
          Sources:{' '}
          <a className={a} href="https://epoch.ai/benchmarks" target="_blank" rel="noreferrer">
            Epoch AI
          </a>{' '}
          (CC-BY) ·{' '}
          <a className={a} href="https://lifearchitect.ai/agi/" target="_blank" rel="noreferrer">
            LifeArchitect.ai
          </a>{' '}
          ·{' '}
          <a className={a} href="https://metr.org" target="_blank" rel="noreferrer">
            METR
          </a>{' '}
          ·{' '}
          <a className={a} href="https://ai-2027.com" target="_blank" rel="noreferrer">
            AI Futures Project
          </a>{' '}
          ·{' '}
          <a className={a} href="https://www.metaculus.com/questions/6592/" target="_blank" rel="noreferrer">
            Metaculus
          </a>{' '}
          · lab model cards ·{' '}
          <a className="hit text-ink underline decoration-line-2 underline-offset-2" href="#sources" onClick={go('sources')}>
            All sources →
          </a>
        </p>
        <p className="m-0 hidden md:block">Keys 1–5 switch sections · ⌘K sources</p>
      </div>
    </footer>
  );
}
