import { Component, type ReactNode } from 'react';

// Shell-level UI with no animation-library dependency (kept out of misc.tsx so the
// initial bundle doesn't pull in motion).

export function Skeleton({ h = 320, className = '' }: { h?: number; className?: string }) {
  return <div className={`shimmer rounded-[18px] border border-line ${className}`} style={{ height: h }} />;
}

export function TabSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Skeleton h={420} className="lg:col-span-2" />
      <Skeleton h={420} />
      <Skeleton h={280} className="lg:col-span-3" />
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel p-6">
        <div className="kicker mb-2" style={{ color: 'var(--critical)' }}>
          {this.props.label ?? 'Module'} failed to render
        </div>
        <p className="text-sm text-ink-2">{this.state.error.message}</p>
        <button className="mt-3 rounded-full border border-line-2 px-3 py-1 text-[12px]" onClick={() => this.setState({ error: null })}>
          Retry
        </button>
      </div>
    );
  }
}

/** Small legend row: glyph + label per series (identity never by colour alone). */
