import React from 'react';

type Props = { children: React.ReactNode; fallbackTitle?: string };

type State = { error: Error | null };

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-6 space-y-3">
          <h2 className="font-display text-sm font-semibold text-red-800 dark:text-red-300">
            {this.props.fallbackTitle || 'Something went wrong'}
          </h2>
          <p className="text-xs text-red-700 dark:text-red-400 font-mono break-all">
            {this.state.error.message}
          </p>
          <button
            type="button"
            className="text-xs font-medium text-red-800 dark:text-red-300 underline cursor-pointer"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
