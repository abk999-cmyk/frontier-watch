// Pure axis helpers shared by the Trends charts (no React). Tested in axes.test.ts.

export const YEAR_MS = 365.25 * 864e5;

/**
 * 1 January ticks (UTC ms) inside [min, max]; every other year (ending on the latest) when there
 * are more than `maxLabels`, so phones don't crowd the axis.
 */
export function yearTicks(min: number, max: number, maxLabels: number): number[] {
  const d = new Date(min);
  const first = d.getUTCFullYear() + (d.getUTCMonth() || d.getUTCDate() > 1 || d.getUTCHours() ? 1 : 0);
  const years: number[] = [];
  for (let y = first; Date.UTC(y, 0, 1) <= max; y++) years.push(y);
  const step = years.length > maxLabels ? 2 : 1;
  const last = years[years.length - 1];
  return years.filter((y) => (last - y) % step === 0).map((y) => Date.UTC(y, 0, 1));
}
