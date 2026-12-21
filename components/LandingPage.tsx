import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Calculator,
  CheckCircle2,
  FileText,
  GraduationCap,
  LineChart,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { calculateTaxEstimate } from '../lib/taxEngine';
import { computeStepUpSip } from '../lib/wealthTools';
import { AmountText } from './ui/AmountText';

const FEATURES = [
  {
    icon: Wallet,
    title: 'Money Hub',
    description: 'Quick-add expenses from SMS/natural language, budgets, splits, recurring commitments and CSV import.',
  },
  {
    icon: Target,
    title: 'Goals & Planning',
    description: 'Pots with progress, EMI prepayment optimizer, FIRE planner and CTC to in-hand calculator.',
  },
  {
    icon: LineChart,
    title: 'Invest Hub',
    description: 'Live NSE/BSE quotes, official AMFI mutual fund NAVs, portfolio XIRR and rebalancing hints.',
  },
  {
    icon: Calculator,
    title: 'Quant Simulators',
    description: '1,000-path Monte Carlo, exact options payoff and a paper trading journal with real costs.',
  },
  {
    icon: FileText,
    title: 'Tax Advisor FY 26-27',
    description: 'New & old regime comparison, 87A marginal relief, HRA, harvesting scanner and ITR selector.',
  },
  {
    icon: Bot,
    title: 'AI Money Coach',
    description: 'Context-aware guidance from server-side AI — numbers always come from deterministic maths.',
  },
];

const CURATED_TRACKS = [
  'SIP Fundamentals for India',
  'Term vs Endowment Insurance',
  'CIBIL 750+: Credit Score Mastery',
  'Tax FY 2026-27 for Young Earners',
  'F&O Risk Reality',
];

const PARTICLES = [
  { left: '8%', top: '18%', delay: '0s', size: 6 },
  { left: '22%', top: '72%', delay: '1.2s', size: 4 },
  { left: '46%', top: '12%', delay: '2.1s', size: 5 },
  { left: '64%', top: '66%', delay: '0.6s', size: 7 },
  { left: '78%', top: '28%', delay: '1.8s', size: 4 },
  { left: '90%', top: '78%', delay: '2.6s', size: 5 },
];

const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const dashboardPath = user ? '/' : '/login';

  const [income, setIncome] = useState(1275000);
  const [monthlySip, setMonthlySip] = useState(15000);
  const [years, setYears] = useState(15);

  const taxPreview = useMemo(
    () =>
      calculateTaxEstimate(
        {
          salary: income,
          business: 0,
          capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 },
          houseProperty: 0,
          other: 0,
        },
        {},
        '2026-27',
        { isSalaried: true }
      ),
    [income]
  );

  const sipPreview = useMemo(
    () =>
      computeStepUpSip({
        initialMonthlySip: monthlySip,
        stepUpPctAnnual: 0,
        years,
        expectedReturnPct: 12,
        inflationPct: 6,
      }),
    [monthlySip, years]
  );

  const otherRegimeTax =
    taxPreview.recommended === 'New' ? taxPreview.oldRegime.totalTax : taxPreview.newRegime.totalTax;

  return (
    <div className="min-h-screen bg-surface-0 text-text-main overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-surface-3 bg-surface-0/85 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="RupeeWise" className="w-9 h-9 object-contain" />
            <span className="text-lg font-black tracking-tight">
              Rupee<span className="text-primary">Wise</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-sm font-semibold text-text-main"
            >
              Sign in
            </Link>
            <Link
              to="/login"
              className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-black"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative px-4 sm:px-6 pt-14 pb-16 sm:pt-20">
        <div className="pointer-events-none absolute -top-32 -left-24 h-[420px] w-[420px] rounded-full bg-primary/10 blur-[120px]" />
        <div className="pointer-events-none absolute top-20 -right-24 h-[360px] w-[360px] rounded-full bg-secondary/10 blur-[120px]" />
        {PARTICLES.map((particle, index) => (
          <span
            key={index}
            className="pointer-events-none absolute rounded-full bg-primary/30 animate-float hidden sm:block"
            style={{
              left: particle.left,
              top: particle.top,
              width: particle.size,
              height: particle.size,
              animationDelay: particle.delay,
            }}
            aria-hidden
          />
        ))}

        <div className="relative mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="animate-fade-in-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              <Sparkles size={13} /> Built for India · FY 2026-27 ready
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl lg:text-6xl font-black leading-[1.05] tracking-tight">
              Your money cockpit.
              <span className="block text-primary">Accurate. Private. Mobile-first.</span>
            </h1>
            <p className="mt-5 text-base sm:text-lg text-text-secondary leading-relaxed max-w-xl">
              Track UPI spending, budgets, SIPs, goals and Indian tax in one place — with real
              NSE/BSE and AMFI data, deterministic tax maths, and AI that explains rather than guesses.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to={dashboardPath}
                className="rounded-2xl bg-primary px-5 py-3.5 text-sm font-bold text-black flex items-center gap-2"
              >
                {user ? 'View Dashboard' : 'Open Dashboard'} <ArrowRight size={16} />
              </Link>
              <Link
                to="/login"
                className="rounded-2xl border border-surface-3 bg-surface-1 px-5 py-3.5 text-sm font-semibold text-text-main"
              >
                Create free account
              </Link>
            </div>
            <p className="mt-4 text-xs text-text-muted flex items-center gap-2">
              <ShieldCheck size={14} className="text-primary" />
              Open signup · Email + password, Google, or one-time email code. No card required.
            </p>
          </div>

          {/* Interactive real Tax + SIP preview */}
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-6 shadow-2xl animate-fade-in">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Calculator size={16} className="text-primary" /> Live preview — real tax & SIP maths
            </h2>

            <div className="mt-4 space-y-4">
              <div>
                <label className="flex items-center justify-between text-xs font-medium text-text-muted mb-1.5">
                  <span>Annual salary (₹)</span>
                  <span className="text-text-main font-semibold tabular-nums">
                    <AmountText value={income} compact />
                  </span>
                </label>
                <input
                  type="range"
                  min={400000}
                  max={5000000}
                  step={25000}
                  value={income}
                  onChange={(e) => setIncome(Number(e.target.value))}
                  className="w-full accent-[var(--primary)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div className="rounded-2xl bg-surface-2 p-4 sm:col-span-1">
                  <p className="text-[11px] text-text-muted">FY 2026-27 tax ({taxPreview.recommended})</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    <AmountText value={taxPreview.totalTax} compact />
                  </p>
                  <p className="mt-1 text-[11px] text-success">
                    Saves <AmountText value={taxPreview.savings} compact /> vs other regime
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-2 p-4">
                  <p className="text-[11px] text-text-muted">Other regime tax</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    <AmountText value={otherRegimeTax} compact />
                  </p>
                  <p className="mt-1 text-[11px] text-text-muted">
                    Monthly TDS <AmountText value={taxPreview.monthlyTds} compact />
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-2 p-4">
                  <p className="text-[11px] text-text-muted">Take-home / month</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-primary">
                    <AmountText value={(income - taxPreview.totalTax) / 12} compact />
                  </p>
                </div>
              </div>

              <div className="border-t border-surface-3 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1.5">
                      Monthly SIP (₹{monthlySip.toLocaleString('en-IN')})
                    </label>
                    <input
                      type="range"
                      min={1000}
                      max={100000}
                      step={1000}
                      value={monthlySip}
                      onChange={(e) => setMonthlySip(Number(e.target.value))}
                      className="w-full accent-[var(--primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1.5">
                      Years ({years})
                    </label>
                    <input
                      type="range"
                      min={3}
                      max={30}
                      step={1}
                      value={years}
                      onChange={(e) => setYears(Number(e.target.value))}
                      className="w-full accent-[var(--primary)]"
                    />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-2xl bg-primary/10 border border-primary/30 p-4">
                    <p className="text-[11px] text-text-muted">At 12% expected return</p>
                    <p className="mt-1 text-lg font-bold text-primary tabular-nums">
                      <AmountText value={sipPreview.flatFutureValue} compact />
                    </p>
                    <p className="text-[11px] text-text-muted">
                      Invested <AmountText value={sipPreview.invested} compact />
                    </p>
                  </div>
                  <div className="rounded-2xl bg-surface-2 p-4">
                    <p className="text-[11px] text-text-muted">In today&apos;s money (6% inflation)</p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      <AmountText value={sipPreview.realPurchasingPower} compact />
                    </p>
                    <p className="text-[11px] text-text-muted">Real purchasing power</p>
                  </div>
                </div>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-text-muted">
              Illustrative only — uses the same deterministic engine as the app. Not investment advice.
            </p>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="px-4 sm:px-6 py-14 border-t border-surface-3">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-center">
            Everything you need to run your money
          </h2>
          <p className="mt-2 text-sm text-text-secondary text-center max-w-2xl mx-auto">
            Built as an installable PWA and native Android/iOS shell from one secure codebase.
          </p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="rounded-3xl border border-surface-3 bg-surface-1 p-5"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <feature.icon size={18} />
                </span>
                <h3 className="mt-3 text-sm font-bold">{feature.title}</h3>
                <p className="mt-1.5 text-xs text-text-secondary leading-relaxed">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Academy section */}
      <section id="academy" className="px-4 sm:px-6 py-14 border-t border-surface-3">
        <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-surface-3 bg-surface-1 px-3 py-1 text-xs font-semibold text-text-secondary">
              <GraduationCap size={14} className="text-primary" /> Academy
            </span>
            <h2 className="mt-4 text-2xl sm:text-3xl font-black tracking-tight">
              Practical money education, India-first.
            </h2>
            <p className="mt-3 text-sm text-text-secondary leading-relaxed">
              Short curated tracks and a daily three-question quiz help you build durable habits —
              without jargon or sales pitches.
            </p>
            <ul className="mt-5 space-y-2">
              {CURATED_TRACKS.map((track) => (
                <li key={track} className="flex items-center gap-2 text-sm text-text-secondary">
                  <CheckCircle2 size={15} className="text-success shrink-0" />
                  {track}
                </li>
              ))}
            </ul>
            <Link
              to={dashboardPath}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-bold text-black"
            >
              {user ? 'Open Academy' : 'Start learning free'} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-6">
            <div className="flex items-center gap-3">
              <img src="/coach.png" alt="RupeeWise AI Coach" className="w-16 h-16 rounded-2xl object-cover bg-surface-2" />
              <div>
                <p className="text-sm font-bold">AI Coach + Academy</p>
                <p className="text-xs text-text-muted">Ask questions, take quizzes, track streaks</p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              {[
                { label: 'Curated tracks', value: '5' },
                { label: 'Daily quiz', value: '3 Qs' },
                { label: 'Themes', value: '5' },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl bg-surface-2 px-3 py-4">
                  <p className="text-xl font-black text-primary">{stat.value}</p>
                  <p className="mt-1 text-[11px] text-text-muted">{stat.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-center gap-2 rounded-2xl border border-surface-3 bg-surface-2 px-4 py-3 text-xs text-text-secondary">
              <PiggyBank size={15} className="text-primary shrink-0" />
              Sample data is strictly opt-in, clearly badged and removable in one click.
            </div>
          </div>
        </div>
      </section>

      {/* Honest positioning + Footer */}
      <footer className="border-t border-surface-3 px-4 sm:px-6 py-10">
        <div className="mx-auto max-w-6xl">
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <h3 className="text-sm font-bold">Honest positioning</h3>
            <p className="mt-2 text-xs text-text-secondary leading-relaxed">
              RupeeWise is an AI financial intelligence, wealth tracking, tax planning and trading
              simulator for India. It is <strong>not a bank, broker or SEBI-registered investment
              adviser</strong>, and does not execute real trades or hold your money. Market data may be
              delayed or cached with timestamps shown; tax estimates are educational and not a substitute
              for a Chartered Accountant.
            </p>
            <p className="mt-2 text-xs text-text-muted">
              Security: authentication cookies are managed by Neon Auth; market data, AI calls and
              uploads run in serverless functions so no provider API keys ship in your browser.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted">
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="RupeeWise" className="w-6 h-6 object-contain" />
              <span>© {new Date().getFullYear()} RupeeWise</span>
            </div>
            <div className="flex flex-wrap gap-4">
              <Link to="/privacy" className="hover:text-text-main">Privacy</Link>
              <Link to="/terms" className="hover:text-text-main">Terms</Link>
              <Link to="/risk" className="hover:text-text-main">Risk Disclosure</Link>
              <Link to="/login" className="hover:text-text-main">Sign in</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
