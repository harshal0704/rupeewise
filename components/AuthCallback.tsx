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
    <div className="min-h-screen bg-surface-0 text-text-main flex flex-col items-center justify-center p-6 text-center">
      <img src="/logo.png" alt="RupeeWise" className="w-16 h-16 object-contain mb-5" />
      {error ? (
        <>
          <h1 className="text-xl font-bold">Sign-in did not complete</h1>
          <p className="mt-2 text-sm text-text-secondary max-w-sm">{error}</p>
          <Link
            to="/login"
            className="mt-6 rounded-2xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
          >
            Back to sign in
          </Link>
        </>
      ) : (
        <>
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <h1 className="mt-4 text-lg font-semibold">Finishing sign-in…</h1>
          <p className="mt-1 text-sm text-text-muted">Securely restoring your session.</p>
        </>
      )}
    </div>
  );
};

export default AuthCallback;