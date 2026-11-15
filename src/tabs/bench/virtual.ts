/**
 * Windowing math for the benchmark matrix: which columns/rows are on screen, so only those
 * render (the full grid is ~90 rows × ~110 columns ≈ 25k DOM nodes).
 */

/** Visible data-column range [c0, c1] (inclusive). Column i spans [first + i*w, first + (i+1)*w)
 *  in table coordinates; the sticky first column covers the left `first` px of the viewport. */
export function colRange(scrollLeft: number, viewportW: number, first: number, w: number, n: number, overscan = 4): [number, number] {
  if (n <= 0) return [0, -1];
  const lo = Math.floor(scrollLeft / w) - overscan;
  const hi = Math.ceil((scrollLeft + Math.max(viewportW - first, w)) / w) + overscan;
  return [Math.max(0, lo), Math.min(n - 1, hi)];
}

/** Cumulative offsets for rows of given heights: offsets[i] = top of row i; offsets[n] = total. */
export function offsets(heights: number[]): number[] {
  const out = new Array<number>(heights.length + 1);
  out[0] = 0;
  for (let i = 0; i < heights.length; i++) out[i + 1] = out[i] + heights[i];
  return out;
}

/** Visible row range [r0, r1] (inclusive) for a viewport [top, bottom] in body coordinates. */
export function rowRange(offs: number[], top: number, bottom: number, overscanPx = 400): [number, number] {
  const n = offs.length - 1;
  if (n <= 0) return [0, -1];
  const a = top - overscanPx;
  const b = bottom + overscanPx;
  // Binary search for the first row whose bottom is below `a`.
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offs[mid + 1] <= a) lo = mid + 1;
    else hi = mid;
  }
  let r1 = lo;
  while (r1 < n - 1 && offs[r1 + 1] < b) r1++;
  return [lo, r1];
}
