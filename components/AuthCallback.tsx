import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const AuthCallback: React.FC = () => {
  const { user, profile, loading, refreshSession } = useAuth();
  const navigate = useNavigate();
  const [attempts, setAttempts] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refreshSession();
      if (!cancelled) setAttempts((a) => a + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshSession]);

  useEffect(() => {
    if (loading) return;
    if (user) {
      navigate(profile?.onboardingCompleted ? '/' : '/onboarding', { replace: true });
      return;
    }
    if (attempts >= 4) {
      setError('We could not complete sign-in. Please try again.');
      return;
    }
    const timer = window.setTimeout(() => setAttempts((a) => a + 1), 1200);
    return () => window.clearTimeout(timer);
  }, [user, profile, loading, attempts, navigate]);

  useEffect(() => {
    if (attempts > 0 && attempts <= 4 && !user && !error) {
      void refreshSession();
    }
  }, [attempts, user, error, refreshSession]);

  return (
    <div className="min-h-screen bg-surface-0 text-text-main flex flex-col items-center justify-center p-6 text-center">
      <img src="/logo.png" alt="RupeeWise" className="w-16 h-16 object-contain mb-5" />
      {error ? (
        <>
          <h1 className="text-xl font-bold">Sign-in did not complete</h1>
          <p className="mt-2 text-sm text-text-secondary max-w-sm">{error}</p>
          <Link
            to="/login"
            className="mt-6 rounded-2xl bg-primary px-5 py-3 text-sm font-bold text-black"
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
