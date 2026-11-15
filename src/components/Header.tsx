import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { prefetchTab, useSummary } from '../lib/data.ts';
import { monthYear, shortDate } from '../lib/format.ts';
import { setTheme, useTheme } from '../lib/tokens.ts';
import { setTab, TABS, useTab } from '../lib/ui-state.ts';

function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="var(--glow-a)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="15" fill="none" stroke="var(--line-2)" strokeWidth="1" />
      <circle cx="20" cy="20" r="15" fill="none" stroke="url(#lg)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="85 100" transform="rotate(-90 20 20)">
        <animateTransform attributeName="transform" type="rotate" from="-90 20 20" to="270 20 20" dur="18s" repeatCount="indefinite" />
      </circle>
      <ellipse cx="20" cy="20" rx="15" ry="5" fill="none" stroke="var(--glow-b)" strokeOpacity=".5" strokeWidth="1" transform="rotate(-25 20 20)" />
      <circle cx="20" cy="20" r="3.2" fill="var(--accent)" />
    </svg>
  );
}

export function Header() {
  const tab = useTab();
  const theme = useTheme();
  const ref = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [thumb, setThumb] = useState({ x: 0, w: 0 });
  // Measure the active button so the pill can slide to it (re-measured on resize and font load).
  useLayoutEffect(() => {
    const measure = () => {
      const btn = navRef.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
      setThumb(btn ? { x: btn.offsetLeft, w: btn.offsetWidth } : { x: 0, w: 0 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (navRef.current) ro.observe(navRef.current);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [tab]);

  // Publish the sticky header's height as --hdr so full-height views (e.g. the benchmark table) can fill the rest.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      const t = TABS.find((x) => x.key === e.key);
      if (t) setTab(t.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header ref={ref} className="header-bar sticky top-0 z-30 border-b border-line bg-[color-mix(in_oklab,var(--bg)_72%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1520px] items-center gap-4 px-4 py-3 sm:px-6">
        <a href="#alan" onClick={(e) => (e.preventDefault(), setTab('alan'))} className="flex items-center gap-2.5">
          <Logo />
          <div className="leading-tight">
            <div className="whitespace-nowrap font-mono text-[13px] font-semibold tracking-[0.22em]">FRONTIER WATCH</div>
            <div className="hidden text-[11px] text-ink-3 sm:block">Abhinav's AGI observatory</div>
          </div>
        </a>

        <nav ref={navRef} aria-label="Sections" className="relative mx-auto hidden items-center gap-1 rounded-full border border-line bg-surface/60 p-1 md:flex">
          <span
            aria-hidden
            className="pointer-events-none absolute left-0 top-1 bottom-1 rounded-full bg-accent shadow-[0_0_24px_-4px_var(--accent)] transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
            style={{ width: thumb.w, transform: `translateX(${thumb.x}px)`, opacity: thumb.w ? 1 : 0 }}
          />
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              onPointerEnter={() => prefetchTab(t.id)}
              onFocus={() => prefetchTab(t.id)}
              data-tab={t.id}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`relative whitespace-nowrap rounded-full px-4 py-1.5 text-left transition-colors ${tab === t.id ? 'text-accent-ink' : 'text-ink-2 hover:text-ink'}`}
            >
              <span className="relative flex items-baseline gap-2">
                <span className="text-[13px] font-semibold">{t.label}</span>
                <span className={`hidden font-mono text-[10px] xl:inline ${tab === t.id ? 'opacity-70' : 'text-ink-3'}`}>{t.sub}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <button
            onClick={() => setTab('references')}
            onPointerEnter={() => prefetchTab('references')}
            aria-current={tab === 'references' ? 'page' : undefined}
            aria-label="Sources and references"
            className={`whitespace-nowrap rounded-full border px-3 py-1.5 font-mono text-[11px] ${tab === 'references' ? 'border-[var(--accent)] text-ink' : 'border-line bg-surface/60 text-ink-2 hover:text-ink'}`}
          >
            ⌘<span className="hidden sm:inline"> sources</span>
          </button>
          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="whitespace-nowrap rounded-full border border-line bg-surface/60 px-3 py-1.5 font-mono text-[11px] text-ink-2 hover:text-ink"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? '☾' : '☀'}
            <span className="hidden sm:inline">{theme === 'dark' ? ' dark' : ' light'}</span>
          </button>
        </div>
      </div>

      {/* Mobile tabs */}
      <nav aria-label="Sections" className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} onTouchStart={() => prefetchTab(t.id)} className={`shrink-0 rounded-full px-3 py-1 text-[12.5px] font-semibold ${tab === t.id ? 'bg-accent text-accent-ink' : 'border border-line text-ink-2'}`}>
            {t.label}
          </button>
        ))}
      </nav>

      <Suspense fallback={<div className="h-8 border-t border-line" />}>
        <Ticker />
      </Suspense>
    </header>
  );
}

/** Live marquee of headline numbers, all derived from the data bundles. */
function Ticker() {
  const { ticker } = useSummary();
  const items = useMemo(
    () =>
      ticker.map((i) => {
        if (i.k === 'Latest frontier release' && i.date) {
          const days = Math.max(0, Math.round((Date.now() - Date.parse(i.date)) / 864e5));
          return { ...i, s: `${shortDate(i.date)} · ${days}d ago` };
        }
        if (i.k === 'AGI countdown' && i.date) return { ...i, s: `${i.s} · ${monthYear(i.date)}` };
        return i;
      }),
    [ticker],
  );

  const row = (
    <div className="flex shrink-0 items-center">
      {items.map((i) => (
        <span key={i.k} className="flex items-center gap-2 whitespace-nowrap px-5 text-[11.5px]">
          <span className="kicker !text-[10px]">{i.k}</span>
          <span className="font-mono font-semibold text-ink">{i.v}</span>
          {i.s && <span className="text-ink-3">{i.s}</span>}
          <span className="pl-3 text-ink-3/50">/</span>
        </span>
      ))}
    </div>
  );
  return (
    <div className="relative flex h-8 items-center overflow-hidden border-t border-line" aria-label="Headline numbers">
      <div className="marquee flex w-max">
        {row}
        {row}
      </div>
    </div>
  );
}
