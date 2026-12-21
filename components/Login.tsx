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
    'w-full rounded-2xl border border-surface-3 bg-surface-2 pl-11 pr-11 py-3.5 text-text-main placeholder:text-text-dim outline-none focus:border-primary transition-colors';

  return (
    <div className="min-h-screen bg-surface-0 text-text-main flex items-center justify-center p-4 sm:p-8 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 -left-40 w-[480px] h-[480px] rounded-full bg-primary/10 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 w-[420px] h-[420px] rounded-full bg-secondary/10 blur-[120px]" />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
        <div className="hidden lg:flex flex-col gap-8 pr-4">
          <div className="flex items-center gap-3">
            <Logo className="w-11 h-11" />
            <span className="text-2xl font-black tracking-tight">
              Rupee<span className="text-primary">Wise</span>
            </span>
          </div>
          <div>
            <h1 className="text-4xl xl:text-5xl font-black leading-tight tracking-tight">
              Your money,
              <span className="block text-primary">intelligently in order.</span>
            </h1>
            <p className="mt-4 text-text-secondary text-base leading-relaxed max-w-md">
              Track UPI spending, SIPs, goals and Indian tax with accurate numbers — all in one
              private, mobile-first cockpit.
            </p>
          </div>
          <div className="space-y-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.label}
                className="flex items-center gap-3 rounded-2xl border border-surface-3 bg-surface-1 px-4 py-3"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <feature.icon size={18} />
                </span>
                <span className="text-sm text-text-secondary">{feature.label}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-text-muted flex items-center gap-2">
            <Shield size={14} className="text-primary" />
            Auth & encrypted cookies handled by Neon Auth. Market data & AI run server-side.
          </p>
        </div>

        <div className="w-full max-w-md mx-auto">
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-6 sm:p-8 shadow-2xl">
            <div className="lg:hidden flex items-center justify-center gap-3 mb-6">
              <Logo className="w-10 h-10" />
              <span className="text-xl font-black tracking-tight">
                Rupee<span className="text-primary">Wise</span>
              </span>
            </div>

            <div className="text-center mb-6">
              <h2 className="text-2xl font-bold tracking-tight">{copy.title}</h2>
              <p className="mt-1.5 text-sm text-text-secondary">{copy.subtitle}</p>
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
                className="w-full rounded-2xl bg-primary px-4 py-3.5 font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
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
                    <span className="bg-surface-1 px-3 text-xs uppercase tracking-wider text-text-muted">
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
