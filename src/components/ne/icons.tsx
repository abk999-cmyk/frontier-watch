import type { SectionId } from '../../lib/ui-state.ts';

// Shell icons from the Night Edition mockups. This module is in the initial bundle, so it holds
// only what the header and tab bar draw, as compact path strings; other icons live next to the
// component that uses them. Strokes are currentColor; the Now icon's centre dot is the signal
// colour when `active` (signal means "now").

export type P = { size?: number; className?: string };

/** Circle as a path (so an icon is one or two <path>s). */
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

function Icon({ size, vb, d, dots, dotFill = 'currentColor', w = 1.5, className }: { size: number; vb: number; d: string; dots?: string; dotFill?: string; w?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
      {dots && <path d={dots} fill={dotFill} stroke="none" />}
    </svg>
  );
}

export const Logo = ({ size = 22, className }: P) => <Icon size={size} vb={22} d={ring(11, 11, 9)} w={2} dots={ring(11, 11, 3)} dotFill="var(--ink)" className={`text-signal ${className ?? ''}`} />;
export const SearchIcon = ({ size = 14, className }: P) => <Icon size={size} vb={14} d={`${ring(6, 6, 4.5)}M9.5 9.5L13 13`} className={className} />;
export const MoonIcon = ({ size = 16, className }: P) => <Icon size={size} vb={16} d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z" className={className} />;
export const SunIcon = ({ size = 16, className }: P) => (
  <Icon size={size} vb={16} d={`${ring(8, 8, 3)}M8 1.5V3M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1`} className={className} />
);

const SECTION_PATHS: Record<SectionId, [d: string, dots?: string]> = {
  now: [ring(11, 11, 8), ring(11, 11, 2.5)],
  models: ['M5 4h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 9h16M9 9v9'],
  trends: ['M3 17l5-6 4 3 7-9'],
  forecasts: ['M3 11h16M13 6l5 5-5 5', ring(5, 11, 2)],
  log: ['M8 6h11M8 11h11M8 16h11', `${ring(4, 6, 1.2)}${ring(4, 11, 1.2)}${ring(4, 16, 1.2)}`],
};

/** Phone tab-bar icons, one per section (22px). */
export function SectionIcon({ id, active, size = 22 }: { id: SectionId; active?: boolean; size?: number }) {
  const [d, dots] = SECTION_PATHS[id];
  return <Icon size={size} vb={22} d={d} dots={dots} dotFill={active && id === 'now' ? 'var(--signal)' : 'currentColor'} w={1.6} />;
}
