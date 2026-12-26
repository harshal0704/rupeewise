import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  authClient,
  clearCachedJwt,
  clearDraftKeys,
  getSessionSnapshot,
  isAuthConfigured,
  signInWithEmailOtp,
  signInWithGoogle,
  signInWithPassword,
  signOutEverywhere,
  signUpWithPassword,
  type SignUpResult,
} from '../services/authClient';
import { api } from '../services/api';
import { onUnauthorized } from '../services/apiClient';
import { clearUserOfflineData } from '../services/offlineStore';

export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
}

export interface AuthProfile {
  id?: string;
  fullName?: string | null;
  avatarUrl?: string | null;
  jobTitle?: string | null;
  dream?: string | null;
  primaryGoal?: string;
  experienceLevel?: string;
  incomeType?: string;
  monthlyIncome?: number;
  defaultFy?: string;
  defaultRegime?: string;
  onboardingCompleted?: boolean;
  isSampleSeeded?: boolean;
  [key: string]: unknown;
}

export interface UserPreferences {
  theme?: string;
  displayMode?: 'dark' | 'light' | 'system';
  currency?: string;
  preferredExchange?: string;
  privacyMode?: boolean;
  hapticsEnabled?: boolean;
  animationsEnabled?: boolean;
  priceAlertsEnabled?: boolean;
  dailySummaryEnabled?: boolean;
  [key: string]: unknown;
}

interface AuthContextType {
  user: AuthUser | null;
  profile: AuthProfile | null;
  preferences: UserPreferences;
  loading: boolean;
  isConfigured: boolean;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  setPrivacyMode: (value: boolean) => void;
  setPreferences: (next: Partial<UserPreferences>) => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<SignUpResult>;
  loginWithOtp: (email: string, code: string) => Promise<void>;
  loginWithGoogle: (callbackURL?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<AuthProfile | null>;
  setProfileData: (next: AuthProfile | null) => void;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

function normalizeProfile(raw: unknown): AuthProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const profile = raw as AuthProfile;
  return {
    ...profile,
    onboardingCompleted: Boolean(profile.onboardingCompleted ?? profile.onboarding_completed),
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const clientWithHook = authClient as {
    useSession?: () => {
      data?: { user?: { id?: string; email?: string; name?: string | null; image?: string | null } } | null;
      isPending?: boolean;
      error?: unknown;
      refetch?: () => Promise<unknown>;
    };
  };
  const sessionState = clientWithHook.useSession
    ? clientWithHook.useSession()
    : { data: null, isPending: false, error: null, refetch: async () => undefined };

  const [snapshot, setSnapshot] = useState<{ user: AuthUser | null; token: string | null }>({
    user: null,
    token: null,
  });
  const [sessionFallbackDone, setSessionFallbackDone] = useState(false);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [preferences, setPreferencesState] = useState<UserPreferences>({});
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileLoadedFor, setProfileLoadedFor] = useState<string | null>(null);
  const [sessionRevoked, setSessionRevoked] = useState(false);
  const prefWriteSeqRef = useRef(0);
  const preferencesRef = useRef<UserPreferences>({});
  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  const sessionData = sessionState?.data;
  const hookUser: AuthUser | null = sessionData?.user?.id
    ? {
        id: String(sessionData.user.id),
        email: String(sessionData.user.email ?? ''),
        name: sessionData.user.name ?? null,
        image: sessionData.user.image ?? null,
      }
    : null;

  const user = sessionRevoked ? null : hookUser ?? snapshot.user;
  const sessionPending = Boolean(sessionState?.isPending);

  // Fallback/manual session fetch so we still hydrate if the hook is unavailable.
  const refreshSession = useCallback(async () => {
    const next = await getSessionSnapshot();
    if (next.user) setSessionRevoked(false);
    setSnapshot(next);
    if (typeof sessionState?.refetch === 'function') {
      try {
        await sessionState.refetch();
      } catch {
        // ignore refetch errors
      }
    }
  }, [sessionState]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!isAuthConfigured) {
        setSessionFallbackDone(true);
        return;
      }
      const next = await getSessionSnapshot();
      if (!active) return;
      setSnapshot(next);
      setSessionFallbackDone(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Reset in-memory auth state on 401 from authenticated API requests without wiping drafts
  // and without looping when Better Auth's useSession() hook still holds a stale user object.
  useEffect(() => {
    return onUnauthorized(() => {
      clearCachedJwt();
      setSessionRevoked(true);
      setSnapshot({ user: null, token: null });
      setProfile(null);
      setProfileLoadedFor(null);
      setPreferencesState({});
    });
  }, []);

  // Handle OAuth redirects where the session verifier lands outside /auth/callback.
  // AuthCallback itself owns the single verifier exchange when mounted on /auth/callback.
  useEffect(() => {
    if (!isAuthConfigured) return;
    if (window.location.pathname === '/auth/callback') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('neon_auth_session_verifier') || params.has('neon_popup')) {
      void refreshSession();
    }
  }, [refreshSession]);

  const fetchProfile = useCallback(async (userId: string): Promise<AuthProfile | null> => {
    try {
      const res = await api.profile.get();
      const normalized = normalizeProfile(res.profile);
      setProfile(normalized);
      return normalized;
    } catch {
      // Keep any existing profile on transient errors so already-onboarded users
      // are never bounced back into /onboarding.
      return null;
    } finally {
      setProfileLoadedFor(userId);
    }
  }, []);

  const fetchPreferences = useCallback(async () => {
    try {
      const res = await api.preferences.get();
      if (res?.preferences) setPreferencesState(res.preferences as UserPreferences);
    } catch {
      // Keep local defaults when offline.
    }
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setProfile(null);
      setProfileLoadedFor(null);
      setPreferencesState({});
      return;
    }
    if (profileLoadedFor === user.id) return;
    setProfileLoading(true);
    fetchProfile(user.id).finally(() => setProfileLoading(false));
    fetchPreferences();
  }, [user?.id, profileLoadedFor, fetchProfile, fetchPreferences]);

  // When auth is not configured for this build, ignore the hook's pending state
  // (it would otherwise wait on a placeholder endpoint and block public pages).
  const loading = (isAuthConfigured ? sessionPending && !sessionFallbackDone : false) || profileLoading;

  const login = useCallback(
    async (email: string, password: string) => {
      clearCachedJwt();
      setSessionRevoked(false);
      await signInWithPassword(email, password);
      await refreshSession();
    },
    [refreshSession]
  );

  const signup = useCallback(
    async (name: string, email: string, password: string) => {
      clearCachedJwt();
      setSessionRevoked(false);
      const result = await signUpWithPassword({ name, email, password });
      if (!result.needsVerification) {
        await refreshSession();
      }
      return result;
    },
    [refreshSession]
  );

  const loginWithOtp = useCallback(
    async (email: string, code: string) => {
      clearCachedJwt();
      setSessionRevoked(false);
      await signInWithEmailOtp(email, code);
      await refreshSession();
    },
    [refreshSession]
  );

  const loginWithGoogle = useCallback(async (callbackURL?: string) => {
    await signInWithGoogle(callbackURL);
  }, []);

  const logout = useCallback(async () => {
    const activeUserId = user?.id;
    await signOutEverywhere();
    clearDraftKeys();
    if (activeUserId) {
      await clearUserOfflineData(activeUserId);
    }
    setSnapshot({ user: null, token: null });
    setProfile(null);
    setProfileLoadedFor(null);
    setPreferencesState({});
    try {
      await sessionState?.refetch?.();
    } catch {
      // ignore
    }
  }, [sessionState, user?.id]);

  const refreshProfile = useCallback(async (): Promise<AuthProfile | null> => {
    if (!user?.id) return null;
    return fetchProfile(user.id);
  }, [user?.id, fetchProfile]);

  const setProfileData = useCallback(
    (next: AuthProfile | null) => {
      const normalized = normalizeProfile(next);
      setProfile(normalized);
      if (user?.id) setProfileLoadedFor(user.id);
    },
    [user?.id]
  );

  const persistPreferences = useCallback(async (patch: Partial<UserPreferences>) => {
    const seq = ++prefWriteSeqRef.current;
    try {
      const res = await api.preferences.update(patch as Record<string, unknown>);
      if (seq !== prefWriteSeqRef.current) return;
      if (res?.preferences) {
        setPreferencesState((prev) => ({ ...prev, ...(res.preferences as UserPreferences) }));
      }
    } catch {
      // Offline — local state still reflects the change.
    }
  }, []);

  const setPreferences = useCallback(
    (next: Partial<UserPreferences>) => {
      setPreferencesState((prev) => {
        const merged = { ...prev, ...next };
        preferencesRef.current = merged;
        return merged;
      });
      if (user?.id) void persistPreferences(next);
    },
    [user?.id, persistPreferences]
  );

  const setPrivacyMode = useCallback(
    (value: boolean) => {
      setPreferencesState((prev) => {
        const merged = { ...prev, privacyMode: value };
        preferencesRef.current = merged;
        return merged;
      });
      if (user?.id) void persistPreferences({ privacyMode: value });
    },
    [user?.id, persistPreferences]
  );

  const togglePrivacyMode = useCallback(() => {
    const next = !preferencesRef.current.privacyMode;
    preferencesRef.current = { ...preferencesRef.current, privacyMode: next };
    setPreferencesState((prev) => ({ ...prev, privacyMode: next }));
    if (user?.id) void persistPreferences({ privacyMode: next });
  }, [user?.id, persistPreferences]);

  const privacyMode = Boolean(preferences.privacyMode);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      profile,
      preferences,
      loading,
      isConfigured: isAuthConfigured,
      privacyMode,
      togglePrivacyMode,
      setPrivacyMode,
      setPreferences,
      login,
      signup,
      loginWithOtp,
      loginWithGoogle,
      logout,
      refreshProfile,
      setProfileData,
      refreshSession,
    }),
    [
      user,
      profile,
      preferences,
      loading,
      privacyMode,
      togglePrivacyMode,
      setPrivacyMode,
      setPreferences,
      login,
      signup,
      loginWithOtp,
      loginWithGoogle,
      logout,
      refreshProfile,
      setProfileData,
      refreshSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
