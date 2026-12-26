import { describe, expect, it } from 'vitest';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';

describe('ErrorBoundary', () => {
  it('captures thrown render errors via getDerivedStateFromError', () => {
    expect(ErrorBoundary.getDerivedStateFromError(new Error('Boom'))).toEqual({
      hasError: true,
      message: 'Boom',
    });
    expect(ErrorBoundary.getDerivedStateFromError(new Error(''))).toEqual({
      hasError: true,
      message: 'An unexpected error occurred while rendering this view.',
    });
  });

  it('renders children normally when healthy and resets when resetKey changes', () => {
    const instance = new ErrorBoundary({ children: 'ok', resetKey: '/home' });
    expect(instance.render()).toBe('ok');

    instance.state = { hasError: true, message: 'Crash' };
    let nextState: Record<string, unknown> | null = null;
    instance.setState = ((partial: Record<string, unknown>) => {
      nextState = partial;
    }) as typeof instance.setState;
    instance.componentDidUpdate({ children: 'ok', resetKey: '/expenses' });
    expect(nextState).toEqual({ hasError: false, message: '' });
  });
});
