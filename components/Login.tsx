import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { sendEmailOtp, requestPasswordReset } from '../services/authClient';
import { Logo } from './Logo';

type AuthMode = 'signin' | 'signup' | 'otp' | 'forgot';

const FEATURES = [
  { icon: Bot, label: 'AI Wealth Coach & CA-grade Tax Advisor' },
  { icon: Sparkles, label: 'Safe-to-Spend, Budgets & Goals that adapt' },
  { icon: ShieldCheck, label: 'Server-side security — no API keys in your browser' },
];

const Login: React.FC = () => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { login, signup, loginWithOtp, loginWithGoogle, user, profile, loading, isConfigured } =
    useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user || loading) return;
    navigate(profile?.onboardingCompleted ? '/' : '/onboarding', { replace: true });
  }, [user, loading, profile, navigate]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const copy = useMemo(() => {
    switch (mode) {
      case 'signup':
        return { title: 'Create your RupeeWise account', subtitle: 'Open signup — free to start.' };
      case 'otp':
        return { title: 'Sign in with a code', subtitle: 'We email you a 6-digit one-time code.' };
      case 'forgot':
        return { title: 'Reset your password', subtitle: 'We will email you a secure reset link.' };
      default:
        return { title: 'Welcome back', subtitle: 'Sign in to your money cockpit.' };
    }
  }, [mode]);

  const resetMessages = () => {
    setError('');
    setInfo('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setIsLoading(true);
    try {
      if (mode === 'signin') {
        await login(email.trim(), password);
      } else if (mode === 'signup') {
        const result = await signup(name.trim(), email.trim(), password);
        if (result.needsVerification) {
          setInfo('Check your email to verify your account, then sign in.');
          setMode('signin');
        }
      } else if (mode === 'otp') {
        if (!otpSent) {
          await sendEmailOtp(email.trim());
          setOtpSent(true);
          setCooldown(60);
          setInfo(`We sent a 6-digit code to ${email.trim()}.`);
        } else {
          await loginWithOtp(email.trim(), otp.trim());
          navigate('/');
        }
      } else if (mode === 'forgot') {
        await requestPasswordReset(email.trim());
        setInfo('If that email exists, a password reset link is on its way.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    setIsLoading(true);
    try {
      await loginWithGoogle();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    resetMessages();
    setIsLoading(true);
    try {
      await sendEmailOtp(email.trim());
      setCooldown(60);
      setInfo('A fresh code is on its way.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to resend the code.');
    } finally {
      setIsLoading(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    resetMessages();
    setOtpSent(false);
    setOtp('');
  };

  const inputClass =
    'neumorph-input pr-11 transition-colors';

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-surface-0 p-4 text-text-main selection:bg-primary/30 sm:p-8">
      <div className="pointer-events-none absolute -left-[10%] top-[10%] h-[600px] w-[600px] animate-float rounded-full bg-primary/15 opacity-40 mix-blend-screen blur-[150px]" />
      <div className="pointer-events-none absolute -bottom-[10%] -right-[10%] h-[500px] w-[500px] animate-float rounded-full bg-accent/10 opacity-40 mix-blend-screen blur-[130px] [animation-delay:2s]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(150,150,150,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(150,150,150,0.03)_1px,transparent_1px)] bg-[size:40px_40px]" />

      <div className="relative z-10 grid w-full max-w-6xl grid-cols-1 items-center gap-12 p-2 md:p-6 lg:grid-cols-2">
        <div className="hidden animate-fade-in flex-col gap-10 pr-10 lg:flex">
          <div className="flex items-center gap-3">
            <Logo className="h-12 w-12 drop-shadow-[0_0_15px_var(--primary-glow)]" />
            <span className="text-3xl font-black tracking-tighter text-text-main">
              Rupee<span className="text-primary">Wise</span>
            </span>
          </div>
          <div>
            <h1 className="mb-6 text-5xl font-black leading-[1.05] tracking-tighter xl:text-6xl">
              <span className="block text-text-main">Access the</span>
              <span className="gradient-text-hero block drop-shadow-[0_0_30px_var(--primary-glow)]">
                Inner Circle.
              </span>
            </h1>
            <p className="max-w-md text-lg font-light leading-relaxed text-text-secondary">
              Orchestrate your wealth with autonomous AI and institutional-grade Indian financial
              intelligence.
            </p>
          </div>
          <div className="space-y-4">
            {FEATURES.map((feature, index) => (
              <div
                key={feature.label}
                className="glass-panel flex w-max animate-fade-in-left items-center gap-5 rounded-2xl px-5 py-4 transition-colors hover:border-primary/30"
                style={{ animationDelay: `${300 + index * 150}ms` }}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-surface-0 text-primary shadow-inner">
                  <feature.icon size={20} />
                </span>
                <span className="pr-4 text-sm font-semibold tracking-wide text-text-main">
                  {feature.label}
                </span>
              </div>
            ))}
          </div>
          <p className="flex items-center gap-2 text-sm text-text-muted">
            <Shield size={16} className="text-primary" />
            <span>
              Protected by <span className="font-medium text-text-main">Neon Auth</span> — server-side
              market data &amp; AI, no keys in your browser.
            </span>
          </p>
        </div>

        <div className="mx-auto w-full max-w-md animate-scale-in">
          <div className="glass-panel relative overflow-hidden rounded-[2.5rem] border-surface-3 p-7 shadow-[0_0_80px_rgba(0,0,0,0.5)] sm:p-10">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl" />

            <div className="relative mb-8 flex items-center justify-center gap-3 lg:hidden">
              <Logo className="h-10 w-10" />
              <span className="text-xl font-black tracking-tight">
                Rupee<span className="text-primary">Wise</span>
              </span>
            </div>

            <div className="relative mb-8 text-center">
              <h2 className="text-3xl font-black tracking-tight">{copy.title}</h2>
              <p className="mt-2 text-sm font-light text-text-secondary">{copy.subtitle}</p>
            </div>

            {!isConfigured && (
              <div className="mb-4 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning">
                Neon Auth is not configured for this build. Set <code>VITE_NEON_AUTH_URL</code> in
                your environment to enable sign-in.
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                  <input
                    type="text"
                    autoComplete="name"
                    placeholder="Full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@example.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>

              {(mode === 'signin' || mode === 'signup') && (
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? 'Create a password (8+ chars)' : 'Password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                    minLength={mode === 'signup' ? 8 : undefined}
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              )}

              {mode === 'otp' && otpSent && (
                <div className="relative">
                  <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6-digit code"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className={`${inputClass} tracking-[0.35em] font-semibold`}
                    required
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-error/30 bg-error/10 px-4 py-3 text-sm text-error"
                >
                  {error}
                </div>
              )}
              {info && (
                <div
                  role="status"
                  className="rounded-2xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success"
                >
                  {info}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || !isConfigured}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-accent px-4 py-3.5 font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95 disabled:translate-y-0 disabled:opacity-50"
              >
                {isLoading ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                ) : (
                  <>
                    {mode === 'signin' && 'Sign in'}
                    {mode === 'signup' && 'Create account'}
                    {mode === 'otp' && (otpSent ? 'Verify & sign in' : 'Send code')}
                    {mode === 'forgot' && 'Send reset link'}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>

              {mode === 'otp' && otpSent && (
                <button
                  type="button"
                  disabled={cooldown > 0 || isLoading}
                  onClick={handleResendOtp}
                  className="w-full text-sm font-medium text-primary disabled:text-text-muted"
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                </button>
              )}
            </form>

            {mode !== 'forgot' && (
              <>
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-surface-3" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="rounded-full border border-surface-3 bg-surface-1 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                      or continue with
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={isLoading || !isConfigured}
                  className="w-full rounded-2xl border border-surface-3 bg-surface-2 px-4 py-3.5 text-sm font-semibold text-text-main hover:bg-surface-3 transition-colors disabled:opacity-50 flex items-center justify-center gap-3"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                  </svg>
                  Continue with Google
                </button>
              </>
            )}

            <div className="mt-6 space-y-2 text-center text-sm text-text-secondary">
              {mode === 'signin' && (
                <>
                  <button
                    type="button"
                    onClick={() => switchMode('otp')}
                    className="text-primary font-semibold hover:underline"
                  >
                    Use a one-time email code instead
                  </button>
                  <div>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-text-muted hover:text-text-main"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <p>
                    New here?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="text-primary font-semibold hover:underline"
                    >
                      Create an account
                    </button>
                  </p>
                </>
              )}
              {mode !== 'signin' && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-primary font-semibold hover:underline"
                >
                  Back to sign in
                </button>
              )}
            </div>
          </div>

          <p className="mt-4 text-center text-xs text-text-muted">
            By continuing you agree to our{' '}
            <Link to="/terms" className="text-text-secondary underline">
              Terms
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="text-text-secondary underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
