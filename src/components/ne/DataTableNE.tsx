import { useCallback, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { nextSort, searchRows, sortRows, type SortState, type SortValue } from '../../lib/filters.ts';
import { SearchInput } from '../filters/SearchInput.tsx';

export interface ColumnNE<T> {
  key: string;
  label: ReactNode;
  /** Quiet second header line ("Tier 4 · %"). */
  sub?: ReactNode;
  /** Numeric columns are right-aligned with tabular figures. */
  numeric?: boolean;
  align?: 'left' | 'right';
  /** CSS width, e.g. '25%' or '120px'. */
  width?: string;
  render: (row: T) => ReactNode;
  /** Sort key; a column without one isn't sortable. String keys are searched too. */
  sort?: (row: T) => SortValue;
  /** Extra searchable text (defaults to a string sort key). */
  text?: (row: T) => string | null | undefined;
  /** Render this column's cells as row headers (<th scope="row">): the model/name column. */
  rowHeader?: boolean;
}

/**
 * Hairline table on the ground (no box): line-2 under the header, line-soft between rows,
 * 13px header labels, Body 15 cells (14 when `dense`). Sortable headers, optional search,
 * optional row click (keyboard: Enter). Use it for every chart's Table twin and for list views.
 * Wide tables scroll horizontally inside their own wrapper, never the page.
 */
export function DataTableNE<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty = 'No rows.',
  initialSort = null,
  searchable = false,
  maxHeight,
  minWidth,
  dense = false,
  onRowClick,
}: {
  columns: ColumnNE<T>[];
  rows: T[];
  rowKey: (r: T, i: number) => string;
  /** Screen-reader caption. */
  caption?: string;
  empty?: ReactNode;
  initialSort?: SortState | null;
  searchable?: boolean;
  /** Scroll vertically inside the table (sticky header) past this height. */
  maxHeight?: number;
  /** Minimum table width before it scrolls sideways, e.g. 720. */
  minWidth?: number;
  dense?: boolean;
  onRowClick?: (row: T) => void;
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortState | null>(initialSort);
  const hay = useCallback(
    (r: T) =>
      columns
        .map((c) => {
          if (c.text) return c.text(r) ?? '';
          const v = c.sort?.(r);
          return typeof v === 'string' ? v : '';
        })
        .join(' '),
    [columns],
  );
  const shown = useMemo(() => {
    const found = searchable ? searchRows(rows, hay, q) : [...rows];
    const col = sort ? columns.find((c) => c.key === sort.key) : undefined;
    return sort && col?.sort ? sortRows(found, col.sort, sort.dir) : found;
  }, [rows, hay, q, sort, columns, searchable]);

  const right = (c: ColumnNE<T>) => c.align === 'right' || (c.numeric && c.align !== 'left');
  const onKey = (e: KeyboardEvent, r: T) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onRowClick?.(r);
    }
  };

  return (
    <div className="min-w-0">
      {searchable && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <SearchInput value={q} onChange={setQ} placeholder="Search rows" className="w-full sm:w-72" />
          <span className="t-small text-ink-3">
            <span className="text-ink tnum">{shown.length}</span>
            {shown.length !== rows.length && ` of ${rows.length}`} rows
          </span>
        </div>
      )}
      {/* relative: absolutely positioned descendants (sr-only text) stay inside the scroller. */}
      <div className="relative overflow-x-auto" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
        <table className={`ne-table ${dense ? 'text-[14px] leading-5' : 't-body'}`} style={minWidth ? { minWidth } : undefined} data-dense={dense || undefined} data-clickable={onRowClick ? true : undefined}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead data-sticky={maxHeight ? true : undefined}>
            <tr>
              {columns.map((c) => {
                const on = sort?.key === c.key;
                const label = (
                  <span className={`inline-flex flex-col ${right(c) ? 'items-end' : 'items-start'}`}>
                    <span className={on ? 'text-ink' : ''}>
                      {c.label}
                      {c.sort && (
                        <span aria-hidden className="ml-1 text-[11px] text-ink-3">
                          {on ? (sort!.dir === 'asc' ? '↑' : '↓') : ''}
                        </span>
                      )}
                    </span>
                    {c.sub && <span className="text-[12px] font-normal leading-4 text-ink-3">{c.sub}</span>}
                  </span>
                );
                return (
                  <th
                    key={c.key}
                    scope="col"
                    style={c.width ? { width: c.width } : undefined}
                    aria-sort={c.sort ? (on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                    className={right(c) ? 'text-right' : 'text-left'}
                  >
                    {c.sort ? (
                      <button type="button" onClick={() => setSort((s) => nextSort(s, c.key, rows.map(c.sort!).find((v) => v != null)))} className="font-medium hover:text-ink pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-end">
                        {label}
                      </button>
                    ) : (
                      label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey(r, i)} onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={onRowClick ? (e) => onKey(e, r) : undefined} tabIndex={onRowClick ? 0 : undefined}>
                {columns.map((c) => {
                  const cls = `${right(c) ? 'text-right' : 'text-left'} ${c.numeric ? 'tnum' : ''}`;
                  return c.rowHeader ? (
                    <th key={c.key} scope="row" className={`font-medium text-ink ${cls}`}>
                      {c.render(r)}
                    </th>
                  ) : (
                    <td key={c.key} className={`text-ink ${cls}`}>
                      {c.render(r)}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={columns.length} className="t-small py-8 text-center text-ink-3">
                  {q.trim() ? (
                    <>
                      No rows match “{q.trim()}”.{' '}
                      <button type="button" onClick={() => setQ('')} className="hit text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
                        Clear search
                      </button>
                    </>
                  ) : (
                    empty
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
