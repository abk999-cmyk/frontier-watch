import { cloneElement, Fragment, isValidElement, type ReactNode } from 'react';

/**
 * Vertical rhythm for a section page: blocks 48px apart on phones, 88px from lg.
 * Every section's default export renders <Page> as its root.
 */
export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-12 lg:gap-[88px] ${className}`}>{children}</div>;
}

/**
 * Page title (Title 36/42, or Display 54/58 for the Now hero) with a one-line lede and optional
 * actions on the right. `eyebrow` is a 13px line above the title; `live` puts the signal dot
 * in front of it (only for things that are about "now").
 */
export function PageHeader({
  title,
  lede,
  eyebrow,
  live = false,
  actions,
  size = 'title',
  className = '',
}: {
  title: ReactNode;
  lede?: ReactNode;
  eyebrow?: ReactNode;
  live?: boolean;
  actions?: ReactNode;
  size?: 'title' | 'display';
  className?: string;
}) {
  return (
    <header className={`flex flex-wrap items-end justify-between gap-x-8 gap-y-4 ${className}`}>
      <div className="flex min-w-0 max-w-[780px] flex-col gap-2">
        {eyebrow && (
          <div className="t-small flex items-center gap-2 text-ink-2">
            {live && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-signal" />}
            {eyebrow}
          </div>
        )}
        <h1 className={`m-0 ${size === 'display' ? 't-display' : 't-title'}`}>{title}</h1>
        {lede && <p className={`m-0 text-ink-2 ${size === 'display' ? 't-lede' : 't-body'}`}>{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * An unboxed page block: Heading 28/34 + one line, then content on the ground. Separate rows
 * inside with hairlines (border-line), never with cards. `level` 3 makes it a Subhead block
 * (for sub-sections inside a Section).
 */
export function Section({
  title,
  lede,
  actions,
  id,
  level = 2,
  children,
  className = '',
}: {
  title?: ReactNode;
  lede?: ReactNode;
  actions?: ReactNode;
  id?: string;
  level?: 2 | 3;
  children?: ReactNode;
  className?: string;
}) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <section id={id} aria-labelledby={id && title ? `${id}-h` : undefined} className={`flex min-w-0 flex-col ${level === 2 ? 'gap-6' : 'gap-4'} ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            {title && (
              <H id={id ? `${id}-h` : undefined} className={`m-0 ${level === 2 ? 't-heading' : 't-subhead'}`}>
                {title}
              </H>
            )}
            {lede && <p className={`m-0 text-ink-2 ${level === 2 ? 't-body' : 't-small'}`}>{lede}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Drop a trailing full stop from the source text (also inside a fragment), so the line never reads "… 2023. · All sources". */
function trimStop(n: ReactNode): ReactNode {
  if (typeof n === 'string') return n.replace(/(?<!\.)\.\s*$/, '');
  if (Array.isArray(n)) return n.length ? [...n.slice(0, -1), trimStop(n[n.length - 1])] : n;
  if (isValidElement<{ children?: ReactNode }>(n) && n.type === Fragment) {
    const c = n.props.children;
    return Array.isArray(c) ? cloneElement(n, undefined, ...(trimStop(c) as ReactNode[])) : cloneElement(n, undefined, trimStop(c));
  }
  return n;
}

/**
 * "Source: … · All sources →". Every chart and data block ends with one. `href` deep-links
 * into Sources (build it with `sourcesHref({ host: 'epoch.ai' })` from lib/ui-state).
 */
export function SourceLine({ children, href = '#sources', className = '' }: { children: ReactNode; href?: string; className?: string }) {
  return (
    <p className={`t-small m-0 text-ink-3 ${className}`}>
      Source: {trimStop(children)}
      {' · '}
      <a href={href} className="hit whitespace-nowrap text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
        All sources →
      </a>
    </p>
  );
}
