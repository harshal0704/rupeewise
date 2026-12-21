import { createClient } from '@neon/neon-js';
import { isNativePlatform, openExternalUrl } from '../lib/native';
import { BetterAuthReactAdapter } from '@neon/neon-js/auth/react/adapters';

const DEFAULT_AUTH_URL = 'https://placeholder.neonauth.local/auth';
const ENV_NEON_AUTH_URL = (import.meta.env.VITE_NEON_AUTH_URL as string | undefined)?.trim();
const ENV_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const USE_DIRECT_NEON_AUTH =
  String(import.meta.env.VITE_USE_DIRECT_NEON_AUTH ?? '').toLowerCase() === 'true';

/**
 * Resolve the Neon Auth endpoint.
 * On Web/PWA we always route through our same-origin `/api/auth` proxy so auth
 * works reliably even when an ISP DNS fails to resolve `*.aws.neon.tech` (e.g.
 * Jio) and keeps auth cookies first-party.
 */
function resolveAuthUrl(): { url: string; configured: boolean } {
  if (USE_DIRECT_NEON_AUTH && ENV_NEON_AUTH_URL?.startsWith('http')) {
    return { url: ENV_NEON_AUTH_URL.replace(/\/+$/, ''), configured: true };
  }

  if (isNativePlatform()) {
    const nativeBase = (ENV_API_BASE_URL || 'https://rupeewise.harshal.pro').replace(/\/+$/, '');
    return { url: `${nativeBase}/api/auth`, configured: true };
  }

  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    const apiBase = ENV_API_BASE_URL ? ENV_API_BASE_URL.replace(/\/+$/, '') : window.location.origin;
    return { url: `${apiBase}/api/auth`, configured: true };
  }

  if (ENV_NEON_AUTH_URL?.startsWith('http')) {
    return { url: ENV_NEON_AUTH_URL.replace(/\/+$/, ''), configured: true };
  }

  return { url: DEFAULT_AUTH_URL, configured: false };
}

const resolvedAuth = resolveAuthUrl();

export const NEON_AUTH_URL = resolvedAuth.url;

export const NEON_DATA_API_URL = (
  (import.meta.env.VITE_NEON_DATA_API_URL as string | undefined) ||
  `${NEON_AUTH_URL.replace(/\/(api\/)?auth$/, '')}/rest/v1`
).replace(/\/+$/, '');

export const isAuthConfigured = resolvedAuth.configured;

export const neon = createClient({
  auth: {
    adapter: BetterAuthReactAdapter(),
    url: NEON_AUTH_URL,
  },
  dataApi: { url: NEON_DATA_API_URL },
});

export const authClient = neon.auth;

export interface AuthSessionUser {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
}

export interface AuthSessionSnapshot {
  user: AuthSessionUser | null;
  token: string | null;
}

function messageFromError(error: unknown, fallback: string): string {
  if (!error) return fallback;
  const raw =
    typeof error === 'string'
      ? error
      : error instanceof Error && error.message
        ? error.message
        : typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
          ? String((error as { message: string }).message)
          : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (/failed to fetch|networkerror|load failed/i.test(trimmed)) {
    return 'Network error while reaching sign-in. Check your connection and try again.';
  }
  return trimmed;
}

function throwIfError(error: unknown, fallback: string): void {
  if (error) throw new Error(messageFromError(error, fallback));
}

export async function getSessionSnapshot(): Promise<AuthSessionSnapshot> {
  if (!isAuthConfigured) return { user: null, token: null };
  try {
    const result: any = await (authClient as any).getSession();
    const user = result?.data?.user ?? null;
    const token = result?.data?.session?.token ?? null;
    if (!user || !user.id) return { user: null, token: null };
    return {
      user: {
        id: String(user.id),
        email: String(user.email ?? ''),
        name: user.name ?? null,
        image: user.image ?? null,
      },
      token: typeof token === 'string' ? token : null,
    };
  } catch {
    return { user: null, token: null };
  }
}

let cachedJwt: { token: string; expMs: number } | null = null;
let inflightJwtFetch: Promise<string | null> | null = null;

function looksLikeJwt(token: unknown): token is string {
  return typeof token === 'string' && token.split('.').length === 3 && token.startsWith('eyJ');
}

function decodeJwtExpMs(jwt: string): number {
  try {
    const payloadPart = jwt.split('.')[1];
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof decoded.exp === 'number') return decoded.exp * 1000;
  } catch {
    // ignore malformed token
  }
  return Date.now() + 5 * 60 * 1000;
}

export function clearCachedJwt(): void {
  cachedJwt = null;
}

async function fetchFreshJwtFromTokenEndpoint(): Promise<string | null> {
  if (inflightJwtFetch) return inflightJwtFetch;
  inflightJwtFetch = (async () => {
    try {
      const response = await fetch(`${NEON_AUTH_URL}/token`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const headerJwt = response.headers.get('set-auth-jwt');
      if (looksLikeJwt(headerJwt)) {
        cachedJwt = { token: headerJwt, expMs: decodeJwtExpMs(headerJwt) };
        return headerJwt;
      }
      if (!response.ok) return null;
      const body = (await response.json()) as { token?: unknown };
      if (looksLikeJwt(body?.token)) {
        cachedJwt = { token: body.token, expMs: decodeJwtExpMs(body.token) };
        return body.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightJwtFetch = null;
    }
  })();
  return inflightJwtFetch;
}

let inflightAccessToken: Promise<string | null> | null = null;

export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  if (!isAuthConfigured) return null;
  if (forceRefresh) {
    cachedJwt = null;
    return fetchFreshJwtFromTokenEndpoint();
  }
  if (cachedJwt && cachedJwt.expMs - Date.now() > 30_000) {
    return cachedJwt.token;
  }
  if (inflightAccessToken) return inflightAccessToken;
  inflightAccessToken = (async () => {
    try {
      const result: any = await (authClient as any).getSession();
      const candidate = result?.data?.session?.token;
      if (looksLikeJwt(candidate)) {
        cachedJwt = { token: candidate, expMs: decodeJwtExpMs(candidate) };
        return candidate;
      }
    } catch {
      // Fall through to /token endpoint.
    }
    // Better Auth sometimes returns an opaque session token instead of an EdDSA JWT;
    // /api/auth/token always mints a fresh verifiable EdDSA JWT from the session cookie.
    return fetchFreshJwtFromTokenEndpoint();
  })();
  try {
    return await inflightAccessToken;
  } finally {
    inflightAccessToken = null;
  }
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const result: any = await authClient.signIn.email({ email, password });
  throwIfError(result?.error, 'Unable to sign in. Check your email and password.');
}

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
}

export interface SignUpResult {
  needsVerification: boolean;
}

export async function signUpWithPassword(input: SignUpInput): Promise<SignUpResult> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const result: any = await authClient.signUp.email({
    name: input.name,
    email: input.email,
    password: input.password,
    callbackURL: `${window.location.origin}/auth/callback`,
  });
  throwIfError(result?.error, 'Unable to create your account.');
  return { needsVerification: !result?.data?.session };
}

export async function signInWithGoogle(callbackURL?: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const target = callbackURL ?? `${window.location.origin}/auth/callback`;

  // Capacitor: never run Google OAuth inside the WebView (Google blocks disallowed_useragent).
  // Ask Better Auth for the OAuth URL and open it in the system browser; the App/Universal
  // Link on <domain>/auth/callback returns the session verifier to the app.
  if (isNativePlatform()) {
    const nativeResult: any = await (authClient as any).signIn.social({
      provider: 'google',
      callbackURL: target,
      disableRedirect: true,
    });
    throwIfError(nativeResult?.error, 'Unable to start Google sign-in.');
    const url = nativeResult?.data?.url;
    if (typeof url === 'string' && url.startsWith('http')) {
      await openExternalUrl(url);
      return;
    }
  }

  const result: any = await authClient.signIn.social({
    provider: 'google',
    callbackURL: target,
  });
  throwIfError(result?.error, 'Unable to start Google sign-in.');
}

export async function sendEmailOtp(email: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  const result = await client.emailOtp.sendVerificationOtp({
    email,
    type: 'sign-in',
  });
  throwIfError(result?.error, 'Unable to send the sign-in code.');
}

export async function signInWithEmailOtp(email: string, otp: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  const result = await client.signIn.emailOtp({ email, otp });
  throwIfError(result?.error, 'Invalid or expired sign-in code.');
}

export async function resendVerificationEmail(email: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  const result = await client.sendVerificationEmail({
    email,
    callbackURL: `${window.location.origin}/auth/callback`,
  });
  throwIfError(result?.error, 'Unable to resend the verification email.');
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  const fn = client.requestPasswordReset ?? client.forgetPassword;
  const result = await fn({
    email,
    redirectTo: `${window.location.origin}/reset-password`,
  });
  throwIfError(result?.error, 'Unable to send the password reset email.');
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  const result = await client.resetPassword({ token, newPassword });
  throwIfError(result?.error, 'Unable to reset your password.');
}

export async function sendPasswordResetOtp(email: string): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  if (typeof client.emailOtp?.requestPasswordReset === 'function') {
    const result = await client.emailOtp.requestPasswordReset({ email });
    throwIfError(result?.error, 'Unable to send the reset code.');
    return;
  }
  await requestPasswordReset(email);
}

export async function resetPasswordWithOtp(
  email: string,
  otp: string,
  newPassword: string
): Promise<void> {
  if (!isAuthConfigured) throw new Error('Authentication is not configured for this build.');
  const client = authClient as any;
  if (typeof client.emailOtp?.resetPassword === 'function') {
    const result = await client.emailOtp.resetPassword({ email, otp, password: newPassword });
    throwIfError(result?.error, 'Unable to reset your password.');
    return;
  }
  await resetPasswordWithToken(otp, newPassword);
}

export async function signOutEverywhere(): Promise<void> {
  clearCachedJwt();
  try {
    await (authClient as any).signOut();
  } catch {
    // Ignore network failures on sign-out; local session is cleared below.
  }
  clearDraftKeys();
}

/** Remove only RupeeWise draft keys — never wipe all localStorage. */
export function clearDraftKeys(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('rupeewise_draft_') || key === 'rupeewise_onboarding_draft')) {
        keys.push(key);
      }
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable (private mode / SSR) — nothing to clear.
  }
}

export { authClient as default };
