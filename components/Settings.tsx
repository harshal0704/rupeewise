import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Camera,
  Check,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Plus,
  Save,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme, type DisplayMode, type Theme } from '../context/ThemeContext';
import { useDialog } from '../context/DialogContext';
import { api } from '../services/api';
import type { AccountRecord } from '../lib/uiTypes';
import { aiClient } from '../services/aiClient';
import { clearDraftKeys } from '../services/authClient';
import { AmountText } from './ui/AmountText';
import { PageHeader } from './ui/PageHeader';

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-2xl border border-surface-3 bg-surface-2 px-4 py-3 text-left transition-colors hover:border-primary/30"
    >
      <span>
        <span className="block text-sm font-semibold text-text-main">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-text-muted">{description}</span>}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-primary shadow-[0_0_12px_-2px_var(--primary-glow)]' : 'bg-surface-4'
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-[20px]' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

const Settings: React.FC = () => {
  const {
    user,
    profile,
    preferences,
    setPreferences,
    privacyMode,
    setPrivacyMode,
    refreshProfile,
    logout,
  } = useAuth();
  const { theme, setTheme, displayMode, setDisplayMode, themes } = useTheme();
  const { toast, confirm: confirmAction } = useDialog();
  const navigate = useNavigate();

  const [profileForm, setProfileForm] = useState({
    fullName: '',
    jobTitle: '',
    dream: '',
    incomeType: 'salaried',
    monthlyIncome: '',
    primaryGoal: 'wealth',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [accountForm, setAccountForm] = useState({
    name: '',
    institution: '',
    accountType: 'savings',
    balance: '',
  });
  const [byok, setByok] = useState('');
  const [exporting, setExporting] = useState(false);
  const [clearingSample, setClearingSample] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setProfileForm({
      fullName: String(profile?.fullName ?? user?.name ?? ''),
      jobTitle: String(profile?.jobTitle ?? ''),
      dream: String(profile?.dream ?? ''),
      incomeType: String(profile?.incomeType ?? 'salaried'),
      monthlyIncome: profile?.monthlyIncome ? String(profile.monthlyIncome) : '',
      primaryGoal: String(profile?.primaryGoal ?? 'wealth'),
    });
  }, [profile, user?.name]);

  const loadAccounts = useCallback(async () => {
    try {
      const res = await api.accounts.list();
      setAccounts(res.accounts ?? []);
    } catch {
      setAccounts([]);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
    try {
      setByok(sessionStorage.getItem('rupee_ai_byok') ?? '');
    } catch {
      setByok('');
    }
  }, [loadAccounts]);

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    setAvatarUploading(true);
    try {
      const uploaded = await aiClient.uploadFile(file, 'avatar');
      await refreshProfile();
      toast('Profile photo updated.', 'success');
      if (!uploaded.url) throw new Error('Upload succeeded without an image URL.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not upload profile photo.', 'error');
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const removeAvatar = async () => {
    setAvatarUploading(true);
    try {
      await api.profile.update({ avatarUrl: null });
      await refreshProfile();
      toast('Profile photo removed.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove photo.', 'error');
    } finally {
      setAvatarUploading(false);
    }
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      await api.profile.update({
        fullName: profileForm.fullName.trim(),
        jobTitle: profileForm.jobTitle.trim() || null,
        dream: profileForm.dream.trim() || null,
        incomeType: profileForm.incomeType,
        monthlyIncome: Number(profileForm.monthlyIncome) || 0,
        primaryGoal: profileForm.primaryGoal,
      });
      await refreshProfile();
      toast('Profile saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const addAccount = async () => {
    if (!accountForm.name.trim()) {
      toast('Enter an account name.', 'warning');
      return;
    }
    try {
      await api.accounts.create({
        name: accountForm.name.trim(),
        institution: accountForm.institution.trim() || 'Manual',
        accountType: accountForm.accountType,
        balance: Number(accountForm.balance) || 0,
      });
      setAccountForm({ name: '', institution: '', accountType: 'savings', balance: '' });
      await loadAccounts();
      toast('Account added.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add account.', 'error');
    }
  };

  const deleteAccount = async (account: AccountRecord) => {
    const ok = await confirmAction({
      title: `Delete ${account.name}?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await api.accounts.remove(account.id).catch(() => undefined);
    setAccounts((prev) => prev.filter((a) => a.id !== account.id));
  };

  const saveByok = () => {
    try {
      if (byok.trim()) {
        sessionStorage.setItem('rupee_ai_byok', byok.trim());
        toast('AI key stored for this browser session only.', 'success');
      } else {
        sessionStorage.removeItem('rupee_ai_byok');
        toast('Session AI key cleared.', 'info');
      }
    } catch {
      toast('Session storage is unavailable.', 'error');
    }
  };

  const exportData = async () => {
    setExporting(true);
    try {
      const data = await api.account.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `rupeewise-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast('Your data export has been downloaded.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const clearSampleData = async () => {
    const ok = await confirmAction({
      title: 'Clear sample data?',
      message: 'Only demo rows marked as sample are removed. Your own data stays.',
      confirmLabel: 'Clear sample data',
      destructive: true,
    });
    if (!ok) return;
    setClearingSample(true);
    try {
      await api.sampleData.clear();
      await refreshProfile();
      toast('Sample data cleared.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not clear sample data.', 'error');
    } finally {
      setClearingSample(false);
    }
  };

  const resetLocalCache = () => {
    clearDraftKeys();
    try {
      localStorage.removeItem('rupeewise_sample_banner_dismissed');
      localStorage.removeItem('rupeewise_quiz_keep');
    } catch {
      // ignore
    }
    toast('Local drafts and cache cleared. Your account data is untouched.', 'success');
  };

  const deleteAccountForever = async () => {
    const ok = await confirmAction({
      title: 'Delete your RupeeWise account?',
      message:
        'This permanently deletes your profile, transactions, portfolio, tax records, uploads and login. This cannot be undone.',
      confirmLabel: 'Delete account permanently',
      destructive: true,
      requireText: 'DELETE',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await api.account.delete('DELETE');
      await logout();
      navigate('/welcome', { replace: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete account.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/welcome', { replace: true });
  };

  const displayName = String(profile?.fullName || user?.name || user?.email || 'Friend');

  return (
    <div className="space-y-5">
      <PageHeader
        icon={SettingsIcon}
        title="Settings"
        subtitle={`Signed in as ${displayName} · ${user?.email ?? ''}`}
      />

      {/* Profile */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-text-main">
          <span className="h-4 w-1 rounded-full bg-primary shadow-[0_0_8px_var(--primary-glow)]" /> Profile
        </h2>
        <div className="mt-4 flex flex-wrap items-center gap-4 pb-4 border-b border-surface-3">
          <div className="relative">
            {profile?.avatarUrl ? (
              <img
                src={String(profile.avatarUrl)}
                alt={displayName}
                className="h-16 w-16 rounded-2xl object-cover border border-surface-3"
              />
            ) : (
              <div className="h-16 w-16 rounded-2xl bg-primary/15 text-primary flex items-center justify-center text-xl font-bold border border-primary/25">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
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
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              className="hidden"
              onChange={(e) => void handleAvatarUpload(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-text-main truncate">{displayName}</p>
            <p className="text-xs text-text-muted">JPEG, PNG, or WebP · automatically resized to 512×512</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarUploading}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-main hover:border-primary/40 disabled:opacity-50"
              >
                {avatarUploading ? 'Uploading…' : profile?.avatarUrl ? 'Change photo' : 'Upload photo'}
              </button>
              {profile?.avatarUrl && (
                <button
                  type="button"
                  onClick={removeAvatar}
                  disabled={avatarUploading}
                  className="rounded-xl px-3 py-1.5 text-xs font-semibold text-text-muted hover:text-error disabled:opacity-50"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Full name</label>
            <input
              type="text"
              value={profileForm.fullName}
              onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Job title</label>
            <input
              type="text"
              value={profileForm.jobTitle}
              onChange={(e) => setProfileForm({ ...profileForm, jobTitle: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Income type</label>
            <select
              value={profileForm.incomeType}
              onChange={(e) => setProfileForm({ ...profileForm, incomeType: e.target.value })}
              className={inputClass}
            >
              {['salaried', 'freelance', 'business', 'student'].map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Monthly income (₹)</label>
            <input
              type="number"
              min={0}
              value={profileForm.monthlyIncome}
              onChange={(e) => setProfileForm({ ...profileForm, monthlyIncome: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Primary goal</label>
            <select
              value={profileForm.primaryGoal}
              onChange={(e) => setProfileForm({ ...profileForm, primaryGoal: e.target.value })}
              className={inputClass}
            >
              {['wealth', 'retirement', 'tax', 'home', 'emergency'].map((goal) => (
                <option key={goal} value={goal}>{goal}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Your dream</label>
            <input
              type="text"
              value={profileForm.dream}
              onChange={(e) => setProfileForm({ ...profileForm, dream: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={saveProfile}
          disabled={savingProfile}
          className="mt-4 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground flex items-center gap-2 disabled:opacity-50"
        >
          <Save size={15} /> {savingProfile ? 'Saving…' : 'Save profile'}
        </button>
      </section>

      {/* Appearance */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-text-main">
          <span className="h-4 w-1 rounded-full bg-primary shadow-[0_0_8px_var(--primary-glow)]" /> Appearance
        </h2>
        <div className="mt-3">
          <label className={labelClass}>Theme</label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {themes.map((item) => {
              const active = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTheme(item.id as Theme)}
                  aria-pressed={active}
                  className={`rounded-2xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                      : 'border-surface-3 bg-surface-2 hover:border-surface-4'
                  }`}
                >
                  <div
                    className="flex h-9 w-full items-center gap-1.5 rounded-xl border p-1.5 mb-2"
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
                      className="h-4 w-4 rounded-full shrink-0"
                      style={{ backgroundColor: item.colors['--primary'] }}
                    />
                    <span
                      className="h-4 w-4 rounded-full shrink-0"
                      style={{ backgroundColor: item.colors['--secondary'] }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-text-main">{item.name}</span>
                    {active && <Check size={13} className="text-primary shrink-0" />}
                  </div>
                  <span className="block text-[11px] text-text-muted mt-0.5 truncate">
                    {item.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-4">
          <label className={labelClass}>Display mode</label>
          <div className="grid grid-cols-3 gap-2">
            {(['dark', 'light', 'system'] as DisplayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDisplayMode(mode)}
                className={`rounded-2xl border px-3 py-2.5 text-xs font-semibold capitalize ${
                  displayMode === mode
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-surface-3 bg-surface-2 text-text-secondary'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <ToggleRow
            label="Privacy / discrete mode"
            description="Blur all rupee figures instantly — useful in public."
            checked={privacyMode}
            onChange={setPrivacyMode}
          />
          <ToggleRow
            label="App-switcher shield & biometric lock"
            description="Masks the screen when backgrounded and prompts FaceID/Biometrics on mobile resume."
            checked={
              typeof window !== 'undefined' &&
              window.localStorage.getItem('rw:biometric-lock') === '1'
            }
            onChange={(value) => {
              if (typeof window !== 'undefined') {
                if (value) window.localStorage.setItem('rw:biometric-lock', '1');
                else window.localStorage.removeItem('rw:biometric-lock');
                window.dispatchEvent(new Event('rw:biometric-lock-changed'));
                toast(
                  value
                    ? 'App-switcher shield & biometric lock enabled.'
                    : 'App-switcher shield disabled.',
                  'info'
                );
              }
            }}
          />
          <ToggleRow
            label="Animations"
            description="Subtle motion and transitions across the app."
            checked={preferences.animationsEnabled !== false}
            onChange={(value) => setPreferences({ animationsEnabled: value })}
          />
          <ToggleRow
            label="Haptics (mobile)"
            description="Light vibration on tab switches and key actions."
            checked={preferences.hapticsEnabled !== false}
            onChange={(value) => setPreferences({ hapticsEnabled: value })}
          />
        </div>
      </section>

      {/* Preferences */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-text-main">
          <span className="h-4 w-1 rounded-full bg-primary shadow-[0_0_8px_var(--primary-glow)]" /> Preferences
        </h2>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Preferred exchange</label>
            <select
              value={String(preferences.preferredExchange ?? 'NSE')}
              onChange={(e) => setPreferences({ preferredExchange: e.target.value })}
              className={inputClass}
            >
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
              <option value="US">US</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Currency</label>
            <select
              value={String(preferences.currency ?? 'INR')}
              onChange={(e) => setPreferences({ currency: e.target.value })}
              className={inputClass}
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Language</label>
            <select
              value={String(preferences.language ?? 'en')}
              onChange={(e) => setPreferences({ language: e.target.value })}
              className={inputClass}
            >
              <option value="en">English</option>
            </select>
          </div>
        </div>
        <div className="mt-3 space-y-2">
          <ToggleRow
            label="Price alerts"
            description="Allow price alert evaluation and notifications."
            checked={preferences.priceAlertsEnabled !== false}
            onChange={(value) => setPreferences({ priceAlertsEnabled: value })}
          />
          <ToggleRow
            label="Daily summary"
            description="Morning brief and daily summary eligibility."
            checked={Boolean(preferences.dailySummaryEnabled)}
            onChange={(value) => setPreferences({ dailySummaryEnabled: value })}
          />
        </div>
      </section>

      {/* Accounts */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Database size={15} className="text-primary" /> Accounts & balances
        </h2>
        <p className="mt-1 text-xs text-text-muted">
          Manual balances for bank accounts, cash, FD, EPF/PPF and credit card dues.
        </p>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {accounts.map((account) => (
            <div
              key={account.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-surface-3 bg-surface-2 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{account.name}</p>
                <p className="text-[11px] text-text-muted capitalize">
                  {account.institution} · {account.accountType.replace('_', ' ')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <AmountText value={Number(account.balance) || 0} className="text-sm font-semibold" />
                <button
                  type="button"
                  aria-label={`Delete ${account.name}`}
                  onClick={() => deleteAccount(account)}
                  className="rounded-lg p-1.5 text-text-muted hover:text-error"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
          <input
            type="text"
            value={accountForm.name}
            onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
            placeholder="Account name"
            className={`${inputClass} sm:col-span-1`}
          />
          <input
            type="text"
            value={accountForm.institution}
            onChange={(e) => setAccountForm({ ...accountForm, institution: e.target.value })}
            placeholder="Bank"
            className={inputClass}
          />
          <select
            value={accountForm.accountType}
            onChange={(e) => setAccountForm({ ...accountForm, accountType: e.target.value })}
            className={inputClass}
          >
            {['savings', 'current', 'credit_card', 'cash', 'fd', 'epf', 'ppf'].map((type) => (
              <option key={type} value={type}>{type.replace('_', ' ')}</option>
            ))}
          </select>
          <input
            type="number"
            value={accountForm.balance}
            onChange={(e) => setAccountForm({ ...accountForm, balance: e.target.value })}
            placeholder="Balance (₹)"
            className={inputClass}
          />
          <button
            type="button"
            onClick={addAccount}
            className="rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground flex items-center justify-center gap-1.5"
          >
            <Plus size={15} /> Add
          </button>
        </div>
      </section>

      {/* Sample data */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Sparkles size={15} className="text-primary" /> Sample data
        </h2>
        <p className="mt-1 text-xs text-text-muted">
          Demo rows are always visibly badged and can be removed in one click.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={clearSampleData}
            disabled={clearingSample}
            className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-text-main disabled:opacity-50"
          >
            {clearingSample ? 'Clearing…' : 'Clear sample data'}
          </button>
          <button
            type="button"
            onClick={() => void api.sampleData.seed({ incomeType: profile?.incomeType }).then(() => toast('Sample data loaded.', 'success')).catch((err) => toast(err instanceof Error ? err.message : 'Could not load sample data.', 'error'))}
            className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-text-main"
          >
            Load sample data
          </button>
        </div>
      </section>

      {/* Advanced */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <KeyRound size={15} className="text-primary" /> Advanced
        </h2>
        <div className="mt-3">
          <label className={labelClass}>Session-only AI key (BYOK, optional)</label>
          <div className="flex gap-2">
            <input
              type="password"
              value={byok}
              onChange={(e) => setByok(e.target.value)}
              placeholder="Leave empty to use server AI"
              autoComplete="off"
              className={inputClass}
            />
            <button
              type="button"
              onClick={saveByok}
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-xs font-semibold"
            >
              Save
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-text-muted">
            Stored only in sessionStorage for this tab and never written to the database or localStorage.
          </p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={resetLocalCache}
            className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
          >
            Reset local drafts & cache
          </button>
          <button
            type="button"
            onClick={exportData}
            disabled={exporting}
            className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download size={14} /> {exporting ? 'Exporting…' : 'Export all my data (JSON)'}
          </button>
        </div>
      </section>

      {/* Danger zone */}
      <section className="rounded-3xl border border-error/30 bg-error/5 p-5">
        <h2 className="text-sm font-bold text-error flex items-center gap-2">
          <ShieldAlert size={15} /> Account & session
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs font-semibold flex items-center gap-1.5"
          >
            <LogOut size={14} /> Sign out
          </button>
          <button
            type="button"
            onClick={deleteAccountForever}
            disabled={deleting}
            className="rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-xs font-semibold text-error disabled:opacity-50"
          >
            {deleting ? 'Deleting…' : 'Delete account permanently'}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-text-muted">
          Deleting removes your data from Neon Postgres, uploaded blobs and Neon Auth. Confirmation requires
          typing DELETE.
        </p>
      </section>

      {/* Quick links */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-text-main">
          <span className="h-4 w-1 rounded-full bg-primary shadow-[0_0_8px_var(--primary-glow)]" /> Quick links
        </h2>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          <Link to="/tax" className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2">Tax Advisor</Link>
          <Link to="/learn" className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2">Academy</Link>
          <Link to="/goals" className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2">Goals & Planning</Link>
          <Link to="/privacy" className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2">Privacy Policy</Link>
          <Link to="/terms" className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2">Terms of Use</Link>
          <Link to="/risk" className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2">Risk Disclosure</Link>
        </div>
      </section>
    </div>
  );
};

export default Settings;
