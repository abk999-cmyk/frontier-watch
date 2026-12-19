import { Component, type ReactNode } from 'react';

// Shell-level UI with no dependencies (App imports these, so they're in the initial bundle).

export function Skeleton({ h = 320, className = '' }: { h?: number; className?: string }) {
  return <div className={`shimmer rounded-[12px] ${className}`} style={{ height: h }} />;
}

export function TabSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <Skeleton h={88} className="max-w-[640px]" />
      <Skeleton h={360} />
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
      <div role="alert" className="rounded-[12px] border border-line-2 p-6">
        <p className="t-small m-0 font-medium text-ink">
          <span aria-hidden style={{ color: 'var(--critical)' }}>
            ●{' '}
          </span>
          {this.props.label ?? 'Module'} failed to render
        </p>
        <p className="t-small m-0 mt-1 text-ink-2">{this.state.error.message}</p>
        <button type="button" className="mt-3 h-9 rounded-[8px] border border-line-2 px-3.5 text-[13px] font-medium text-ink hover:bg-surface" onClick={() => this.setState({ error: null })}>
          Retry
        </button>
      </div>
    );
  }
}
