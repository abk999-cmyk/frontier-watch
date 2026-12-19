import { useRef, useState, type KeyboardEvent } from 'react';
import { isDateActive, type DateFilterValue } from '../../lib/filters.ts';
import { monthYear } from '../../lib/format.ts';
import { binInDate, type HistBin } from './feedModel.ts';

const binLabel = (b: HistBin) => (b.from === null ? `Up to ${monthYear(b.to)}` : monthYear(b.from));

/**
 * Entries per month (bar height = entries matching every filter except date), inside the
 * filters sheet's Date block. Click picks a month, shift-click extends the range; the date
 * filter's months are drawn in ink. Arrow keys move between bars (one tab stop).
 */
export function MonthHistogram({ bins, earlier, date, onPick, noun = 'entries' }: { bins: HistBin[]; earlier: HistBin | null; date: DateFilterValue; onPick: (bin: HistBin, extend: boolean) => void; noun?: string }) {
  const all = earlier ? [earlier, ...bins] : bins;
  const max = Math.max(1, ...all.map((b) => b.count));
  const active = isDateActive(date);
  const [hover, setHover] = useState<HistBin | null>(null);
  const [focusIdx, setFocusIdx] = useState(all.length - 1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent) => {
    const next = e.key === 'ArrowRight' ? focusIdx + 1 : e.key === 'ArrowLeft' ? focusIdx - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(all.length - 1, next));
    setFocusIdx(i);
    refs.current[i]?.focus();
  };

  const bar = (b: HistBin, i: number) => {
    const sel = active && binInDate(b, date);
    const h = b.count ? `max(3px, ${(b.count / max) * 100}%)` : '1px';
    return (
      <button
        key={b.key}
        ref={(el) => {
          refs.current[i] = el;
        }}
        type="button"
        tabIndex={i === focusIdx ? 0 : -1}
        aria-pressed={sel}
        aria-label={`${binLabel(b)}: ${b.count} ${noun}. Click to filter, shift-click to extend the range.`}
        onClick={(e) => onPick(b, e.shiftKey)}
        onMouseEnter={() => setHover(b)}
        onFocus={() => (setHover(b), setFocusIdx(i))}
        onBlur={() => setHover(null)}
        className={`group relative flex h-full min-w-0 items-end ${b.from === null ? 'flex-[3]' : 'flex-1'}`}
      >
        <span
          className={`w-full rounded-t-[1px] transition-colors duration-150 ${sel ? 'bg-ink' : b.count ? (active ? 'bg-line-2 group-hover:bg-ink-3' : 'bg-ink-3 group-hover:bg-ink-2') : 'bg-line'} ${b.from === null ? 'opacity-60' : ''}`}
          style={{ height: h }}
        />
      </button>
    );
  };

  return (
    <div className="select-none">
      <p className="t-small m-0 mb-2 truncate text-ink-3" aria-live="polite">
        {hover ? (
          <>
            <span className="text-ink">{binLabel(hover)}</span> · {hover.count} {noun}
          </>
        ) : (
          <>
            {noun[0].toUpperCase() + noun.slice(1)} per month · <span className="max-md:hidden">click a month, shift-click to extend</span>
            <span className="md:hidden">tap a month</span>
          </>
        )}
      </p>
      <div role="toolbar" aria-label={`${noun} per month`} onKeyDown={onKey} onMouseLeave={() => setHover(null)} className="flex h-12 items-end gap-[2px]">
        {earlier && (
          <>
            {bar(earlier, 0)}
            <span aria-hidden className="mx-0.5 h-full w-px shrink-0 bg-line-2" />
          </>
        )}
        {bins.map((b, i) => bar(b, i + (earlier ? 1 : 0)))}
      </div>
      {/* Axis: same flex structure as the bars so labels line up without measuring. */}
      <div aria-hidden className="t-mono mt-1 flex h-4 gap-[2px] text-ink-3">
        {earlier && (
          <>
            <span className="relative flex-[3]">
              <span className="absolute left-0 whitespace-nowrap">≤’{earlier.to.slice(2, 4)}</span>
            </span>
            <span className="mx-0.5 w-px shrink-0" />
          </>
        )}
        {bins.map((b) => (
          <span key={b.key} className="relative min-w-0 flex-1">
            {b.key.endsWith('-01') && <span className="absolute left-0 whitespace-nowrap">’{b.key.slice(2, 4)}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
