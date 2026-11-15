import { useEffect, useState } from 'react';
import { REDUCED_MOTION } from '../lib/perf.ts';

/**
 * Lightweight AGI gauge: the same ring + gradient + ticks as the 3D orb, in SVG.
 * Paints instantly (no WebGL), so it's the first frame on every device and the
 * permanent version on phones and low-power machines.
 */
export function GaugeSvg({ value }: { value: number }) {
  const R = 120;
  const C = 2 * Math.PI * R;
  const [shown, setShown] = useState(REDUCED_MOTION ? value : 0);
  useEffect(() => {
    if (REDUCED_MOTION) return;
    const id = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  return (
    <svg viewBox="-160 -160 320 320" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="gauge-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--glow-a)" />
          <stop offset="0.5" stopColor="var(--glow-b)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
        <radialGradient id="gauge-core">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r={70} fill="url(#gauge-core)" />
      {Array.from({ length: 100 }, (_, i) => {
        const a = (i / 100) * Math.PI * 2 - Math.PI / 2;
        const r0 = i % 10 === 0 ? 136 : 140;
        return <line key={i} x1={Math.cos(a) * r0} y1={Math.sin(a) * r0} x2={Math.cos(a) * 146} y2={Math.sin(a) * 146} stroke="var(--text-3)" strokeOpacity="0.45" strokeWidth="1" />;
      })}
      <circle r={R} fill="none" stroke="var(--text-3)" strokeOpacity="0.22" strokeWidth="3" />
      {/* Soft halo under the progress stroke (cheap stand-in for bloom). */}
      <circle
        r={R}
        fill="none"
        stroke="url(#gauge-grad)"
        strokeOpacity="0.22"
        strokeWidth="18"
        strokeLinecap="round"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - shown / 100)}
        transform="rotate(-90)"
        style={{ transition: 'stroke-dashoffset 2.2s cubic-bezier(.2,.8,.2,1)' }}
      />
      <circle
        r={R}
        fill="none"
        stroke="url(#gauge-grad)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - shown / 100)}
        transform="rotate(-90)"
        style={{ transition: 'stroke-dashoffset 2.2s cubic-bezier(.2,.8,.2,1)' }}
      />
    </svg>
  );
}
