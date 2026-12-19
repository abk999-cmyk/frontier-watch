import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'md' | 'sm';

const VARIANT: Record<Variant, string> = {
  // One per view at most (e.g. "Show 23 results" in a filters sheet).
  primary: 'bg-ink text-ground font-semibold hover:opacity-90',
  secondary: 'border border-line-2 bg-ground text-ink font-medium hover:bg-surface',
  ghost: 'text-ink-2 font-medium hover:text-ink',
};
const SIZE: Record<Size, string> = {
  md: 'h-10 px-4 text-[14px]',
  sm: 'h-9 px-3.5 text-[13px]',
};

export const buttonClass = (variant: Variant = 'secondary', size: Size = 'md', extra = '') =>
  `hit inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[8px] leading-none transition-[opacity,background-color,color] duration-150 disabled:pointer-events-none disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${extra}`;

type Common = { variant?: Variant; size?: Size; className?: string };

/** Buttons: primary (ink fill), secondary (hairline, the default), ghost (text only). md 40px, sm 36px; both tap at 44px on touch. */
export function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} {...rest} className={buttonClass(variant, size, className)} />;
}

/** A link styled as a button, e.g. <LinkButton href="#trends" size="sm">Open in Trends →</LinkButton>. */
export function LinkButton({ variant = 'secondary', size = 'md', className = '', ...rest }: Common & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a {...rest} className={buttonClass(variant, size, className)} />;
}

const TONE = { neutral: '', good: 'var(--good)', warn: 'var(--warn)', serious: 'var(--serious)', critical: 'var(--critical)' } as const;

/**
 * Small hairline tag ("no results yet", "on tap", "open weights"). A status tone adds a
 * coloured dot; the word carries the meaning (status colour is never the only cue).
 */
export function Tag({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: keyof typeof TONE; className?: string }) {
  return (
    <span className={`inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-line-2 px-1.5 text-[12px] leading-4 text-ink-2 ${className}`}>
      {tone !== 'neutral' && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: TONE[tone] }} />}
      {children}
    </span>
  );
}
