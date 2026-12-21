import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const AuthCallback: React.FC = () => {
  const { user, profile, loading, refreshSession } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const startedRef = useRef(false);

  // Consume the one-time neon_auth_session_verifier exactly once per callback visit.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const urlError = params.get('error_description') || params.get('error');
    if (urlError) {
      setError(urlError.replace(/_/g, ' '));
      setDone(true);
      return;
    }

    let cancelled = false;
    (async () => {
      await refreshSession();
      if (!cancelled) setDone(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshSession]);

  useEffect(() => {
    if (!done || loading || error) return;
    if (user) {
      navigate(profile?.onboardingCompleted ? '/' : '/onboarding', { replace: true });
      return;
    }
    const timer = window.setTimeout(() => {
      setError(
        'We could not verify your sign-in session. Please try again with Google, email code, or password.'
      );
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [done, loading, error, user, profile, navigate]);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-surface-0 p-6 text-center text-text-main">
      <div className="pointer-events-none absolute left-[-10%] top-[-15%] h-[420px] w-[420px] rounded-full bg-primary/10 blur-[140px]" />
      <div className="glass-panel relative flex w-full max-w-sm flex-col items-center rounded-[1.75rem] border-surface-3 bg-surface-1 px-6 py-8 shadow-[0_30px_80px_-24px_rgba(0,0,0,0.65)]">
        <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
        <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_-16px_var(--primary-glow)]">
          <img src="/logo.png" alt="RupeeWise" className="h-10 w-10 object-contain" />
        </span>
        {error ? (
          <>
            <h1 className="text-xl font-black tracking-tight">
              <span className="gradient-text-hero">Sign-in did not complete</span>
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-text-secondary">{error}</p>
            <Link
              to="/login"
              className="mt-6 rounded-2xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
            >
              Back to sign in
            </Link>
          </>
        ) : (
          <>
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-surface-3 border-t-primary" />
            <h1 className="mt-4 text-lg font-bold">Finishing sign-in…</h1>
            <p className="mt-1 text-sm text-text-muted">Securely restoring your session.</p>
          </>
        )}
      </div>
    </div>
  );
};

export default AuthCallback;