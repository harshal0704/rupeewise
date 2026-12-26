import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Camera,
  Check,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme, type Theme } from '../context/ThemeContext';
import { useDialog } from '../context/DialogContext';
import { api } from '../services/api';
import { aiClient } from '../services/aiClient';
import { formatINR } from '../lib/format';

type IncomeType = 'salaried' | 'freelance' | 'business' | 'student';
type PrimaryGoal = 'wealth' | 'retirement' | 'tax' | 'home' | 'emergency';
type ExperienceLevel = 'beginner' | 'intermediate' | 'pro';

interface DraftGoal {
  name: string;
  targetAmount: number;
  category: string;
  icon: string;
}

interface OnboardingDraft {
  fullName: string;
  jobTitle: string;
  dream: string;
  avatarUrl: string;
  incomeType: IncomeType;
  monthlyIncome: number;
  cashBalance: number;
  primaryGoal: PrimaryGoal;
  experienceLevel: ExperienceLevel;
  goals: DraftGoal[];
  defaultFy: '2024-25' | '2025-26' | '2026-27';
  defaultRegime: 'auto' | 'Old' | 'New';
  theme: Theme;
  displayMode: 'dark' | 'light' | 'system';
  seedSampleData: boolean;
}

const GOAL_PRESETS: Array<{ key: PrimaryGoal; goal: DraftGoal }> = [
  { key: 'emergency', goal: { name: 'Emergency Fund', targetAmount: 300000, category: 'Safety', icon: 'Shield' } },
  { key: 'retirement', goal: { name: 'Retirement Corpus', targetAmount: 15000000, category: 'Retirement', icon: 'Sunrise' } },
  { key: 'home', goal: { name: 'Home Down Payment', targetAmount: 1500000, category: 'Home', icon: 'Home' } },
  { key: 'wealth', goal: { name: 'Wealth Building', targetAmount: 1000000, category: 'Wealth', icon: 'TrendingUp' } },
  { key: 'tax', goal: { name: 'Tax Saving (80C)', targetAmount: 150000, category: 'Tax', icon: 'ReceiptText' } },
];

const INCOME_TYPES: Array<{ id: IncomeType; label: string; hint: string }> = [
  { id: 'salaried', label: 'Salaried', hint: 'Monthly salary credited' },
  { id: 'freelance', label: 'Freelance', hint: 'Variable client income' },
  { id: 'business', label: 'Business', hint: 'Own business income' },
  { id: 'student', label: 'Student', hint: 'Allowance / stipend' },
];

const STEPS = ['Identity', 'Monthly Money', 'Goals & Risk', 'Tax & Theme', 'Ready'];

const Onboarding: React.FC = () => {
  const { user, profile, preferences, setProfileData, setPreferences } = useAuth();
  const { themes, setThemeAndMode } = useTheme();
  const { toast } = useDialog();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const draftKey = `rupeewise_draft_onboarding_${user?.id ?? 'guest'}`;

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const defaults: OnboardingDraft = {
      fullName: (profile?.fullName as string) || user?.name || '',
      jobTitle: '',
      dream: '',
      avatarUrl: (profile?.avatarUrl as string) || '',
      incomeType: (profile?.incomeType as IncomeType) || 'salaried',
      monthlyIncome: Number(profile?.monthlyIncome) || 0,
      cashBalance: 0,
      primaryGoal: (profile?.primaryGoal as PrimaryGoal) || 'wealth',
      experienceLevel: (profile?.experienceLevel as ExperienceLevel) || 'beginner',
      goals: [],
      defaultFy: (profile?.defaultFy as OnboardingDraft['defaultFy']) || '2026-27',
      defaultRegime: (profile?.defaultRegime as OnboardingDraft['defaultRegime']) || 'auto',
      theme: (preferences.theme as Theme) || 'obsidian',
      displayMode: preferences.displayMode || 'dark',
      seedSampleData: false,
    };
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) return { ...defaults, ...JSON.parse(raw) };
    } catch {
      // Corrupt draft — fall back to defaults.
    }
    return defaults;
  });

  useEffect(() => {
    if (profile?.onboardingCompleted && !saving) {
      navigate('/', { replace: true });
    }
  }, [profile?.onboardingCompleted, saving, navigate]);

  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // storage full / unavailable
    }
  }, [draft, draftKey]);

  const update = <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setError('');
  };

  const selectedGoalKeys = useMemo(
    () => new Set(draft.goals.map((g) => g.name)),
    [draft.goals]
  );

  const togglePresetGoal = (preset: (typeof GOAL_PRESETS)[number]) => {
    setDraft((prev) => {
      const exists = prev.goals.some((g) => g.name === preset.goal.name);
      const goals = exists
        ? prev.goals.filter((g) => g.name !== preset.goal.name)
        : [...prev.goals, preset.goal];
      return { ...prev, goals, primaryGoal: preset.key };
    });
  };

  const handleAvatarFile = async (file: File | null) => {
    if (!file) return;
    setAvatarUploading(true);
    setError('');
    try {
      const uploaded = await aiClient.uploadFile(file, 'avatar');
      update('avatarUrl', uploaded.url);
      toast('Profile photo uploaded.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Avatar upload failed. Try a smaller JPEG or PNG.');
    } finally {
      setAvatarUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const validateStep = (): string | null => {
    if (step === 0) {
      if (!draft.fullName.trim()) return 'Please enter your name.';
    }
    if (step === 1) {
      if (!Number.isFinite(draft.monthlyIncome) || draft.monthlyIncome < 0) {
        return 'Enter a valid monthly income.';
      }
    }
    if (step === 2) {
      if (draft.goals.length === 0) return 'Pick at least one goal to personalise your plan.';
      if (draft.goals.some((g) => !Number.isFinite(g.targetAmount) || g.targetAmount <= 0)) {
        return 'Every goal needs a target above ₹0.';
      }
    }
    return null;
  };

  const next = () => {
    const issue = validateStep();
    if (issue) {
      setError(issue);
      return;
    }
    setError('');
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const back = () => {
    setError('');
    setStep((s) => Math.max(0, s - 1));
  };

  const applyThemeChoice = (nextTheme: Theme, mode?: OnboardingDraft['displayMode']) => {
    const config = themes.find((t) => t.id === nextTheme);
    const resolvedMode: OnboardingDraft['displayMode'] =
      mode ?? (config?.isLight ? 'light' : 'dark');
    update('theme', nextTheme);
    update('displayMode', resolvedMode);
    setThemeAndMode(nextTheme, resolvedMode);
  };

  const complete = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await api.profile.update({
        fullName: draft.fullName.trim(),
        jobTitle: draft.jobTitle.trim() || null,
        dream: draft.dream.trim() || null,
        avatarUrl: draft.avatarUrl || null,
        primaryGoal: draft.primaryGoal,
        experienceLevel: draft.experienceLevel,
        incomeType: draft.incomeType,
        monthlyIncome: Number(draft.monthlyIncome) || 0,
        defaultFy: draft.defaultFy,
        defaultRegime: draft.defaultRegime,
        onboardingCompleted: true,
        goals: draft.goals.map((g) => ({
          name: g.name,
          targetAmount: g.targetAmount,
          category: g.category,
          icon: g.icon,
        })),
      });

      await api.preferences.update({
        theme: draft.theme,
        displayMode: draft.displayMode,
      }).catch(() => undefined);

      if (draft.cashBalance > 0) {
        await api.accounts
          .create({
            name: 'Cash & Bank',
            institution: 'Manual',
            accountType: 'savings',
            balance: Number(draft.cashBalance),
          })
          .catch(() => undefined);
      }

      if (draft.seedSampleData) {
        await api.sampleData.seed({ incomeType: draft.incomeType }).catch(() => undefined);
      }

      setPreferences({ theme: draft.theme, displayMode: draft.displayMode });
      // Commit returned profile optimistically so ProtectedRoute sees onboardingCompleted: true
      // immediately and never bounces back to /onboarding.
      setProfileData({
        ...(saved.profile ?? {}),
        onboardingCompleted: true,
      });
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
      toast('Your cockpit is ready.', 'success', 'Welcome to RupeeWise');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-2xl border border-surface-3 bg-surface-2 px-4 py-3 text-text-main placeholder:text-text-dim outline-none focus:border-primary';

  return (
    <div className="relative min-h-screen overflow-hidden bg-surface-0 px-4 py-6 text-text-main sm:py-10">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-primary/10 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 h-[420px] w-[420px] rounded-full bg-accent/10 blur-[120px]" />
      <div className="relative mx-auto w-full max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="RupeeWise"
              className="h-10 w-10 object-contain drop-shadow-[0_0_12px_var(--primary-glow)]"
            />
            <span className="text-lg font-black tracking-tight">
              Rupee<span className="gradient-text">Wise</span>
            </span>
          </div>
          <span className="rounded-full border border-surface-3 bg-surface-1/60 px-3 py-1 text-xs font-semibold text-text-muted">
            Step {step + 1} of {STEPS.length}
          </span>
        </div>

        <div className="mb-6 flex gap-1.5" aria-hidden>
          {STEPS.map((label, index) => (
            <div
              key={label}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                index <= step
                  ? 'bg-gradient-to-r from-primary to-accent shadow-[0_0_10px_var(--primary-glow)]'
                  : 'bg-surface-3'
              }`}
            />
          ))}
        </div>

        <div className="glass-panel relative overflow-hidden rounded-3xl border-surface-3 p-5 shadow-2xl sm:p-7">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
          {step === 0 && (
            <section className="space-y-4 animate-fade-in">
              <div>
                <h1 className="text-2xl font-black tracking-tight md:text-[1.75rem]">
                  <span className="gradient-text-hero">Let&apos;s get to know you</span>
                </h1>
                <p className="mt-1 text-sm text-text-secondary">
                  This personalises your dashboard and tax defaults.
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="relative">
                  {draft.avatarUrl ? (
                    <img
                      src={draft.avatarUrl}
                      alt="Avatar preview"
                      className="h-16 w-16 rounded-2xl object-cover border border-surface-3"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center text-xl font-bold">
                      {(draft.fullName || user?.email || 'R').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={avatarUploading}
                    className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow disabled:opacity-60"
                    aria-label="Upload profile photo"
                  >
                    {avatarUploading ? (
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                    ) : (
                      <Camera size={14} />
                    )}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    className="hidden"
                    onChange={(e) => void handleAvatarFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <label className="block text-xs font-medium text-text-muted mb-1.5">
                    Full name
                  </label>
                  <input
                    type="text"
                    value={draft.fullName}
                    onChange={(e) => update('fullName', e.target.value)}
                    className={inputClass}
                    placeholder="Asha Sharma"
                    autoComplete="name"
                  />
                  {avatarUploading && (
                    <p className="mt-1 text-xs text-primary">Uploading photo…</p>
                  )}
                  {!avatarUploading && draft.avatarUrl && (
                    <button
                      type="button"
                      onClick={() => update('avatarUrl', '')}
                      className="mt-1 text-xs text-text-muted hover:text-error"
                    >
                      Remove photo
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">
                  Job title / role (optional)
                </label>
                <div className="relative">
                  <Briefcase className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
                  <input
                    type="text"
                    value={draft.jobTitle}
                    onChange={(e) => update('jobTitle', e.target.value)}
                    className={`${inputClass} pl-11`}
                    placeholder="Software Engineer, Bengaluru"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">
                  One dream you are saving for
                </label>
                <input
                  type="text"
                  value={draft.dream}
                  onChange={(e) => update('dream', e.target.value)}
                  className={inputClass}
                  placeholder="Financial freedom by 45"
                />
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="space-y-5 animate-fade-in">
              <div>
                <h1 className="text-2xl font-black tracking-tight md:text-[1.75rem]">
                  <span className="gradient-text-hero">Monthly money snapshot</span>
                </h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Powers your Safe-to-Spend, Emergency Runway and tax defaults.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-2">Income type</label>
                <div className="grid grid-cols-2 gap-2">
                  {INCOME_TYPES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => update('incomeType', item.id)}
                      className={`rounded-2xl border px-4 py-3 text-left transition-colors ${
                        draft.incomeType === item.id
                          ? 'border-primary bg-primary/10'
                          : 'border-surface-3 bg-surface-2 hover:bg-surface-3'
                      }`}
                    >
                      <p className="text-sm font-semibold">{item.label}</p>
                      <p className="text-[11px] text-text-muted">{item.hint}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">
                  Average monthly take-home income (₹)
                </label>
                <div className="relative">
                  <Wallet className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={draft.monthlyIncome || ''}
                    onChange={(e) => update('monthlyIncome', Number(e.target.value) || 0)}
                    className={`${inputClass} pl-11`}
                    placeholder="75000"
                  />
                </div>
                {draft.monthlyIncome > 0 && (
                  <p className="mt-1.5 text-xs text-text-muted">
                    That&apos;s {formatINR(draft.monthlyIncome)} per month.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">
                  Current bank / cash balance (optional)
                </label>
                <div className="relative">
                  <PiggyBank className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={draft.cashBalance || ''}
                    onChange={(e) => update('cashBalance', Number(e.target.value) || 0)}
                    className={`${inputClass} pl-11`}
                    placeholder="50000"
                  />
                </div>
                <p className="mt-1.5 text-xs text-text-muted">
                  You can add individual bank accounts, FDs and EPF later in Settings.
                </p>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="space-y-5 animate-fade-in">
              <div>
                <h1 className="text-2xl font-black tracking-tight md:text-[1.75rem]">
                  <span className="gradient-text-hero">Goals &amp; risk comfort</span>
                </h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Choose the goals that matter now — we create them as real Pots.
                </p>
              </div>

              <div className="space-y-2">
                {GOAL_PRESETS.map((preset) => {
                  const selected = selectedGoalKeys.has(preset.goal.name);
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => togglePresetGoal(preset)}
                      className={`w-full rounded-2xl border px-4 py-3 flex items-center justify-between transition-colors ${
                        selected ? 'border-primary bg-primary/10' : 'border-surface-3 bg-surface-2'
                      }`}
                    >
                      <div className="flex items-center gap-3 text-left">
                        <span className="h-9 w-9 rounded-xl bg-surface-1 flex items-center justify-center text-primary">
                          {preset.key === 'tax' ? <ShieldCheck size={18} /> : <Target size={18} />}
                        </span>
                        <div>
                          <p className="text-sm font-semibold">{preset.goal.name}</p>
                          <p className="text-xs text-text-muted">
                            Target {formatINR(preset.goal.targetAmount, { compact: true })}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`h-6 w-6 rounded-full flex items-center justify-center ${
                          selected ? 'bg-primary text-primary-foreground' : 'border border-surface-4 text-transparent'
                        }`}
                      >
                        <Check size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>

              {draft.goals
                .filter((g) => !GOAL_PRESETS.some((p) => p.goal.name === g.name))
                .map((goal) => (
                  <div key={goal.name} className="flex gap-2">
                    <input
                      type="text"
                      value={goal.name}
                      onChange={(e) =>
                        update(
                          'goals',
                          draft.goals.map((g) =>
                            g.name === goal.name ? { ...g, name: e.target.value } : g
                          )
                        )
                      }
                      className={inputClass}
                      aria-label="Goal name"
                    />
                    <input
                      type="number"
                      value={goal.targetAmount}
                      onChange={(e) =>
                        update(
                          'goals',
                          draft.goals.map((g) =>
                            g.name === goal.name
                              ? { ...g, targetAmount: Number(e.target.value) || 0 }
                              : g
                          )
                        )
                      }
                      className={inputClass}
                      aria-label="Goal target"
                    />
                  </div>
                ))}

              <div className="grid grid-cols-3 gap-2">
                {(['beginner', 'intermediate', 'pro'] as ExperienceLevel[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => update('experienceLevel', level)}
                    className={`rounded-2xl border py-2.5 text-sm font-semibold capitalize transition-colors ${
                      draft.experienceLevel === level
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-surface-3 bg-surface-2 text-text-secondary'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="space-y-5 animate-fade-in">
              <div>
                <h1 className="text-2xl font-black tracking-tight md:text-[1.75rem]">
                  <span className="gradient-text-hero">Tax &amp; look</span>
                </h1>
                <p className="mt-1 text-sm text-text-secondary">
                  We default to FY 2026-27 and can auto-pick the better regime.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1.5">
                    Financial year
                  </label>
                  <select
                    value={draft.defaultFy}
                    onChange={(e) => update('defaultFy', e.target.value as OnboardingDraft['defaultFy'])}
                    className={inputClass}
                  >
                    <option value="2026-27">FY 2026-27</option>
                    <option value="2025-26">FY 2025-26</option>
                    <option value="2024-25">FY 2024-25</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1.5">
                    Tax regime
                  </label>
                  <select
                    value={draft.defaultRegime}
                    onChange={(e) =>
                      update('defaultRegime', e.target.value as OnboardingDraft['defaultRegime'])
                    }
                    className={inputClass}
                  >
                    <option value="auto">Let RupeeWise compare</option>
                    <option value="New">New Regime</option>
                    <option value="Old">Old Regime</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-2">Theme</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {themes.map((item) => {
                    const active = draft.theme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => applyThemeChoice(item.id)}
                        className={`rounded-2xl border p-3 text-left transition-colors ${
                          active
                            ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                            : 'border-surface-3 bg-surface-2 hover:border-surface-4'
                        }`}
                      >
                        <div
                          className="flex h-8 w-full items-center gap-1.5 rounded-xl border p-1.5 mb-2"
                          style={{
                            backgroundColor: item.colors['--surface-0'],
                            borderColor: item.colors['--surface-3'],
                          }}
                        >
                          <span
                            className="h-full flex-1 rounded-md"
                            style={{ backgroundColor: item.colors['--surface-1'] }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.colors['--primary'] }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.colors['--secondary'] }}
                          />
                        </div>
                        <span className="block text-sm font-semibold text-text-main">
                          {item.name}
                        </span>
                        <span className="block text-[11px] text-text-muted">
                          {item.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-2">Display mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['dark', 'light', 'system'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        const target = themes.find((t) => t.id === draft.theme);
                        const nextTheme: Theme =
                          mode === 'light' && !target?.isLight
                            ? 'porcelain'
                            : mode === 'dark' && target?.isLight
                              ? 'obsidian'
                              : draft.theme;
                        applyThemeChoice(nextTheme, mode);
                      }}
                      className={`rounded-2xl border py-2.5 text-sm font-semibold capitalize transition-colors ${
                        draft.displayMode === mode
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-surface-3 bg-surface-2 text-text-secondary'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="space-y-5 animate-fade-in">
              <div>
                <h1 className="text-2xl font-black tracking-tight md:text-[1.75rem]">
                  <span className="gradient-text-hero">You&apos;re all set</span>
                </h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Review your setup and step into your cockpit.
                </p>
              </div>

              <div className="rounded-2xl border border-surface-3 bg-surface-2 p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-text-muted">Name</span>
                  <span className="font-medium">{draft.fullName || '—'}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-text-muted">Income</span>
                  <span className="font-medium">
                    {draft.incomeType} · {formatINR(draft.monthlyIncome)}/mo
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-text-muted">Goals created</span>
                  <span className="font-medium">{draft.goals.length}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-text-muted">Tax defaults</span>
                  <span className="font-medium">
                    FY {draft.defaultFy} · {draft.defaultRegime}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-text-muted">Theme</span>
                  <span className="font-medium capitalize">
                    {draft.theme} · {draft.displayMode}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => update('seedSampleData', !draft.seedSampleData)}
                className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                  draft.seedSampleData ? 'border-primary bg-primary/10' : 'border-surface-3 bg-surface-2'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold flex items-center gap-2">
                      <Sparkles size={16} className="text-primary" />
                      Load realistic sample data
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      Adds a demo Indian salary profile (clearly badged and removable anytime).
                    </p>
                  </div>
                  <span
                    className={`relative h-6 w-11 rounded-full transition-colors ${
                      draft.seedSampleData ? 'bg-primary' : 'bg-surface-4'
                    }`}
                  >
                    <span
                      className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                        draft.seedSampleData ? 'translate-x-[20px]' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </div>
              </button>
            </section>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-error/30 bg-error/10 px-4 py-3 text-sm text-error"
            >
              {error}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={back}
              disabled={step === 0 || saving}
              className="rounded-2xl border border-surface-3 px-4 py-3 text-sm font-semibold text-text-secondary disabled:opacity-40 flex items-center gap-2"
            >
              <ArrowLeft size={16} />
              Back
            </button>
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={next}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-accent px-5 py-3 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-transform hover:-translate-y-0.5"
              >
                Continue
                <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={complete}
                disabled={saving}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-accent px-5 py-3 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-[transform,opacity] hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-50"
              >
                {saving ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                ) : (
                  <Check size={16} />
                )}
                Enter RupeeWise
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
