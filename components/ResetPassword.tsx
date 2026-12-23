import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, KeyRound, Lock, Mail } from 'lucide-react';
import {
  requestPasswordReset,
  resetPasswordWithOtp,
  resetPasswordWithToken,
  sendPasswordResetOtp,
} from '../services/authClient';

const ResetPassword: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tokenFromUrl = useMemo(() => searchParams.get('token') ?? '', [searchParams]);

  const [tab, setTab] = useState<'link' | 'otp'>(tokenFromUrl ? 'link' : 'link');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [token, setToken] = useState(tokenFromUrl);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const resetMessages = () => {
    setError('');
    setInfo('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const settingNewPassword = tab === 'link' ? Boolean(token.trim()) : otpSent;
    if (settingNewPassword) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }
    setLoading(true);
    try {
      if (tab === 'link') {
        if (!token.trim()) {
          await requestPasswordReset(email.trim());
          setInfo('Check your email for the reset link, then paste it or open it in this browser.');
        } else {
          await resetPasswordWithToken(token.trim(), password);
          navigate('/login', { replace: true });
        }
      } else {
        if (!otpSent) {
          await sendPasswordResetOtp(email.trim());
          setOtpSent(true);
          setInfo(`We sent a reset code to ${email.trim()}.`);
        } else {
          await resetPasswordWithOtp(email.trim(), otp.trim(), password);
          navigate('/login', { replace: true });
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reset your password.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-2xl border border-surface-3 bg-surface-2 pl-11 pr-4 py-3.5 text-text-main placeholder:text-text-dim outline-none focus:border-primary';

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-surface-0 p-4 text-text-main sm:p-8">
      <div className="pointer-events-none absolute left-[-10%] top-[-15%] h-[420px] w-[420px] rounded-full bg-primary/10 blur-[140px]" />
      <div className="pointer-events-none absolute bottom-[-15%] right-[-10%] h-[360px] w-[360px] rounded-full bg-secondary/10 blur-[120px]" />

      <div className="glass-panel relative w-full max-w-md rounded-[1.75rem] border-surface-3 bg-surface-1 p-6 shadow-[0_30px_80px_-24px_rgba(0,0,0,0.65)] sm:p-8">
        <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
        <Link to="/login" className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted transition-colors hover:text-text-main">
          <ArrowLeft size={14} /> Back to sign in
        </Link>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
            <KeyRound size={20} />
          </span>
          <div>
            <h1 className="text-2xl font-black tracking-tight">
              <span className="gradient-text-hero">Reset password</span>
            </h1>
            <p className="mt-0.5 text-sm text-text-secondary">
              Choose a link or a one-time code to set a new password.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Password reset method"
          className="segmented-tabs mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-surface-3 bg-surface-1 p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'link'}
            onClick={() => {
              setTab('link');
              resetMessages();
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-colors ${
              tab === 'link'
                ? 'bg-primary text-primary-foreground'
                : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            Email link
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'otp'}
            onClick={() => {
              setTab('otp');
              resetMessages();
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-colors ${
              tab === 'otp'
                ? 'bg-primary text-primary-foreground'
                : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            Email code
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
            <input
              type="email"
              placeholder="you@example.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          {tab === 'link' ? (
            <div className="relative">
              <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
              <input
                type="text"
                placeholder="Reset token (from email link)"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className={inputClass}
              />
            </div>
          ) : otpSent ? (
            <div className="relative">
              <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Reset code"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className={`${inputClass} tracking-[0.3em]`}
                required
              />
            </div>
          ) : null}

          {(tab === 'otp' ? otpSent : Boolean(token.trim())) && (
            <>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                <input
                  type="password"
                  placeholder="New password (8+ chars)"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                <input
                  type="password"
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
            </>
          )}

          {error && (
            <div role="alert" className="rounded-2xl border border-error/30 bg-error/10 px-4 py-3 text-sm text-error">
              {error}
            </div>
          )}
          {info && (
            <div role="status" className="rounded-2xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-primary px-4 py-3.5 font-bold text-primary-foreground flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
            ) : (
              <>
                {tab === 'link'
                  ? token.trim()
                    ? 'Set new password'
                    : 'Send reset link'
                  : otpSent
                    ? 'Set new password'
                    : 'Send reset code'}
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 text-center text-sm">
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
