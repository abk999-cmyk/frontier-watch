import { useEffect, useRef } from 'react';
import { useTheme } from '../../lib/tokens.ts';

/**
 * Starfield background. Painted once to a 2D canvas (and again only on resize/theme change),
 * so it costs nothing per frame and doesn't pull three.js into the initial load. A handful of
 * bright stars twinkle via CSS opacity (compositor-only). Panels above it are not
 * backdrop-blurred, so the static field never forces a re-blur while scrolling.
 */
function paint(canvas: HTMLCanvasElement, dark: boolean) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  // Deterministic PRNG so the field doesn't jump on resize.
  let s = 1234567;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const count = Math.round(Math.min(900, (w * h) / 1800));
  const alpha = dark ? 1 : 0.35;
  for (let i = 0; i < count; i++) {
    // ~35% of stars hug a tilted band: a faint galaxy streak across the screen.
    const band = rnd() < 0.35;
    const x = rnd() * w;
    const y = band ? h * 0.32 + (x / w) * h * 0.28 + (rnd() - 0.5) * h * 0.16 : rnd() * h;
    const r = band ? 0.35 + rnd() * 0.6 : 0.4 + rnd() * 0.9;
    const a = (0.25 + rnd() * 0.65) * alpha;
    const lime = rnd() > 0.985;
    ctx.fillStyle = lime ? `rgba(198,244,50,${a})` : `rgba(170,215,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

const TWINKLES = Array.from({ length: 18 }, (_, i) => {
  let s = 99991 * (i + 7);
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return { left: `${rnd() * 100}%`, top: `${rnd() * 100}%`, size: 1.5 + rnd() * 1.5, delay: `${-rnd() * 6}s`, dur: `${4 + rnd() * 5}s` };
});

export function SpaceBackground() {
  const theme = useTheme();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dark = theme === 'dark';
    paint(c, dark);
    let raf = 0;
    let lastW = window.innerWidth;
    const onResize = () => {
      // Mobile URL-bar show/hide changes only the height; skip those repaints.
      if (Math.abs(window.innerWidth - lastW) < 2 && window.innerHeight < c.height) return;
      lastW = window.innerWidth;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => paint(c, dark));
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
    };
  }, [theme]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(1200px 600px at 12% -10%, rgba(124,92,255,.18), transparent 60%), radial-gradient(900px 500px at 95% 10%, rgba(34,199,240,.12), transparent 60%), radial-gradient(1000px 700px at 50% 120%, rgba(198,244,50,.06), transparent 60%)'
              : 'radial-gradient(1200px 600px at 12% -10%, rgba(124,92,255,.10), transparent 60%), radial-gradient(900px 500px at 95% 10%, rgba(14,165,198,.08), transparent 60%)',
        }}
      />
      <canvas ref={ref} className="absolute left-0 top-0" />
      {theme === 'dark' &&
        TWINKLES.map((t, i) => (
          <span
            key={i}
            className="twinkle absolute rounded-full bg-[#dff1ff]"
            style={{ left: t.left, top: t.top, width: t.size, height: t.size, animationDelay: t.delay, animationDuration: t.dur }}
          />
        ))}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, transparent 60%, var(--bg))' }} />
    </div>
  );
}
