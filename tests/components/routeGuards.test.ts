import { describe, expect, it } from 'vitest';
import { resolveRouteGuard } from '../../lib/routeGuards';

const onboarded = { onboardingCompleted: true };
const pending = { onboardingCompleted: false };

describe('resolveRouteGuard', () => {
  it('waits while auth state is loading for every guard variant', () => {
    for (const variant of ['protected', 'public', 'auth-required'] as const) {
      expect(
        resolveRouteGuard({ variant, loading: true, user: null, profile: null })
      ).toEqual({ type: 'loading' });
    }
  });

  it('redirects unauthenticated users away from protected routes', () => {
    expect(
      resolveRouteGuard({ variant: 'protected', loading: false, user: null, profile: null })
    ).toEqual({ type: 'redirect', to: '/welcome' });
  });

  it('redirects authenticated users with a null profile to onboarding', () => {
    expect(
      resolveRouteGuard({
        variant: 'protected',
        loading: false,
        user: { id: 'u1' },
        profile: null,
      })
    ).toEqual({ type: 'redirect', to: '/onboarding' });
  });

  it('redirects authenticated users with incomplete onboarding to onboarding', () => {
    expect(
      resolveRouteGuard({
        variant: 'protected',
        loading: false,
        user: { id: 'u1' },
        profile: pending,
      })
    ).toEqual({ type: 'redirect', to: '/onboarding' });
  });

  it('allows authenticated onboarded users through protected routes', () => {
    expect(
      resolveRouteGuard({
        variant: 'protected',
        loading: false,
        user: { id: 'u1' },
        profile: onboarded,
      })
    ).toEqual({ type: 'allow' });
  });

  it('allows unauthenticated visitors on public routes', () => {
    expect(
      resolveRouteGuard({ variant: 'public', loading: false, user: null, profile: null })
    ).toEqual({ type: 'allow' });
  });

  it('sends authenticated public visitors to onboarding when incomplete, otherwise home', () => {
    expect(
      resolveRouteGuard({
        variant: 'public',
        loading: false,
        user: { id: 'u1' },
        profile: null,
      })
    ).toEqual({ type: 'redirect', to: '/onboarding' });
    expect(
      resolveRouteGuard({
        variant: 'public',
        loading: false,
        user: { id: 'u1' },
        profile: pending,
      })
    ).toEqual({ type: 'redirect', to: '/onboarding' });
    expect(
      resolveRouteGuard({
        variant: 'public',
        loading: false,
        user: { id: 'u1' },
        profile: onboarded,
      })
    ).toEqual({ type: 'redirect', to: '/' });
  });

  it('requires authentication on auth-required routes without requiring onboarding', () => {
    expect(
      resolveRouteGuard({ variant: 'auth-required', loading: false, user: null, profile: null })
    ).toEqual({ type: 'redirect', to: '/login' });
    expect(
      resolveRouteGuard({
        variant: 'auth-required',
        loading: false,
        user: { id: 'u1' },
        profile: pending,
      })
    ).toEqual({ type: 'allow' });
  });

  it('treats snake_case onboarding_completed profiles strictly as well', () => {
    expect(
      resolveRouteGuard({
        variant: 'protected',
        loading: false,
        user: { id: 'u1' },
        profile: { onboarding_completed: false },
      })
    ).toEqual({ type: 'redirect', to: '/onboarding' });
    expect(
      resolveRouteGuard({
        variant: 'protected',
        loading: false,
        user: { id: 'u1' },
        profile: { onboarding_completed: true },
      })
    ).toEqual({ type: 'allow' });
  });
});
