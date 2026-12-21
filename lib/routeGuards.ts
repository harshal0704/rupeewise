export type RouteGuardVariant = 'protected' | 'public' | 'auth-required';

export interface RouteGuardUser {
  id: string;
}

export interface RouteGuardProfile {
  onboardingCompleted?: boolean | null;
  onboarding_completed?: boolean | null;
}

export interface RouteGuardInput {
  variant: RouteGuardVariant;
  loading: boolean;
  user: RouteGuardUser | null;
  profile: RouteGuardProfile | null;
}

export type RouteGuardResult =
  | { type: 'loading' }
  | { type: 'allow' }
  | { type: 'redirect'; to: string };

export function isOnboardingComplete(profile: RouteGuardProfile | null): boolean {
  if (!profile) return false;
  if (typeof profile.onboardingCompleted === 'boolean') {
    return profile.onboardingCompleted;
  }
  if (typeof profile.onboarding_completed === 'boolean') {
    return profile.onboarding_completed;
  }
  return false;
}

export function resolveRouteGuard(input: RouteGuardInput): RouteGuardResult {
  const { variant, loading, user, profile } = input;

  if (loading) return { type: 'loading' };

  if (variant === 'public') {
    if (!user) return { type: 'allow' };
    return isOnboardingComplete(profile)
      ? { type: 'redirect', to: '/' }
      : { type: 'redirect', to: '/onboarding' };
  }

  if (variant === 'auth-required') {
    return user ? { type: 'allow' } : { type: 'redirect', to: '/login' };
  }

  if (!user) return { type: 'redirect', to: '/welcome' };
  if (!isOnboardingComplete(profile)) {
    return { type: 'redirect', to: '/onboarding' };
  }
  return { type: 'allow' };
}
