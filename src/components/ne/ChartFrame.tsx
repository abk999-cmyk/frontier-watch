import { useState, type ReactNode } from 'react';
import { SourceLine } from './Page.tsx';
import { SegmentedControl } from './SegmentedControl.tsx';

export type ChartView = 'chart' | 'table';

/**
 * Every chart sits in a ChartFrame: optional title (Subhead 20) + one line, controls on the
 * right, the Chart | Table toggle when a `table` twin is given (required for numeric charts),
 * and a source line linking to Sources. Unboxed: it sits on the ground.
 *
 * `lead` holds left-side controls (the measure picker): with it, the title block (if any) sits
 * on its own line and the controls row is `lead` on the left, `actions` + the toggle on the right.
 * From md the right-hand group stays on one line; the lead shrinks and wraps first.
 *
 * The table is a render function so its rows are only built when someone opens it.
 * The view is uncontrolled unless you pass `view` + `onViewChange`.
 */
export function ChartFrame({
  title,
  lede,
  lead,
  actions,
  table,
  view: viewProp,
  onViewChange,
  source,
  sourceHref,
  id,
  className = '',
  children,
}: {
  title?: ReactNode;
  lede?: ReactNode;
  /** Left-side controls (e.g. the measure SegmentedControl), on the controls row's left. */
  lead?: ReactNode;
  /** Chart controls (SegmentedControl, lab Chips, ToggleFilter…), placed before the toggle. */
  actions?: ReactNode;
  /** The accessibility twin: the same data as a DataTableNE. */
  table?: () => ReactNode;
  view?: ChartView;
  onViewChange?: (v: ChartView) => void;
  /** Source text, e.g. "Epoch AI Benchmarking Hub (CC-BY)". */
  source?: ReactNode;
  /** Deep link into Sources (defaults to "#sources"); see sourcesHref() in lib/ui-state. */
  sourceHref?: string;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const [own, setOwn] = useState<ChartView>('chart');
  const view = viewProp ?? own;
  const setView = (v: ChartView) => (onViewChange ? onViewChange(v) : setOwn(v));
  const heading = (title || lede) && (
    <div className="flex min-w-0 flex-col gap-1">
      {title && <h3 className="t-subhead m-0 text-ink">{title}</h3>}
      {lede && <p className="t-small m-0 text-ink-2">{lede}</p>}
    </div>
  );
  // With a `lead`, from md the actions group stays on one line and the lead shrinks (its own
  // items wrap) instead of the whole group dropping to a second row.
  const controls = (actions || table) && (
    <div className={`ml-auto flex flex-wrap items-center gap-2 ${lead ? 'md:shrink-0 md:flex-nowrap' : ''}`}>
      {actions}
      {table && (
        <SegmentedControl
          size="sm"
          label="Display"
          value={view}
          onChange={setView}
          options={[
            { value: 'chart', label: 'Chart' },
            { value: 'table', label: 'Table' },
          ]}
        />
      )}
    </div>
  );
  return (
    <figure id={id} className={`m-0 flex min-w-0 flex-col gap-3 ${className}`}>
      {lead ? (
        <>
          {heading}
          <div className="flex flex-wrap items-center gap-3 md:flex-nowrap">
            <div className="flex min-w-0 flex-wrap items-center gap-3 md:flex-1">{lead}</div>
            {controls}
          </div>
        </>
      ) : (
        (heading || controls) && (
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            {heading}
            {controls}
          </div>
        )
      )}
      <div className="min-w-0">{view === 'table' && table ? table() : children}</div>
      {source && (
        <figcaption>
          <SourceLine href={sourceHref}>{source}</SourceLine>
        </figcaption>
      )}
    </figure>
  );
}
