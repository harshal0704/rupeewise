import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { reportClientError } from '../../services/telemetry';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Changing this key resets a caught error (e.g. route pathname). */
  resetKey?: string;
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred while rendering this view.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
    reportClientError({
      message: error?.message || 'Unknown render error',
      component: this.props.resetKey || 'ErrorBoundary',
    });
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    const containerClass = this.props.compact
      ? 'mx-auto my-8 max-w-lg rounded-3xl border border-surface-3 bg-surface-1 p-8 text-center shadow-xl'
      : 'flex min-h-screen items-center justify-center bg-surface-0 px-6 text-text-main';

    const inner = (
      <div className={this.props.compact ? '' : 'w-full max-w-md rounded-3xl border border-surface-3 bg-surface-1 p-8 text-center shadow-2xl'}>
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-error/25 bg-error/10 text-error">
          <AlertTriangle size={22} />
        </div>
        <h2 className="font-display text-lg font-bold text-text-main">
          Something went wrong
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-text-muted">
          {this.state.message}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
          >
            <RotateCcw size={15} /> Try again
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            className="rounded-xl border border-surface-3 px-4 py-2.5 text-sm font-semibold text-text-secondary hover:text-text-main"
          >
            Reload app
          </button>
        </div>
      </div>
    );

    return (
      <div role="alert" className={containerClass}>
        {inner}
      </div>
    );
  }
}

export default ErrorBoundary;
