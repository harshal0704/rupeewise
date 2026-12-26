import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart2,
  BookOpen,
  CheckCircle2,
  Circle,
  DollarSign,
  Flame,
  Plus,
  Rocket,
  Shield,
  Sparkles,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { api } from '../services/api';
import type { ChallengeRecord, GoalRecord } from '../lib/uiTypes';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { AmountText } from './ui/AmountText';
import { SkeletonCard } from './ui/Skeleton';

interface Milestone {
  id: string;
  label: string;
  description: string;
  x: number;
  y: number;
  unlocked: boolean;
}

const CHALLENGE_PRESETS = [
  { slug: 'expense-log-21', title: '21-day expense log', targetValue: 21, description: 'Log at least one transaction daily.' },
  { slug: 'no-spend-week', title: 'No-spend week', targetValue: 7, description: 'Seven days without discretionary spends.' },
  { slug: 'sip-starter', title: 'SIP starter month', targetValue: 1, description: 'Start or maintain one SIP for a month.' },
  { slug: 'budget-keeper', title: 'Budget keeper', targetValue: 4, description: 'Stay within budgets for 4 weeks.' },
  { slug: 'tax-saver', title: 'Tax saver', targetValue: 150000, description: 'Invest ₹1.5L under 80C.' },
];

const WealthTree: React.FC = () => {
  const { profile, user } = useAuth();
  const { toast } = useDialog();
  const [loading, setLoading] = useState(true);
  const [challenges, setChallenges] = useState<ChallengeRecord[]>([]);
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [hasHoldings, setHasHoldings] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [challengeRes, goalRes, portfolioRes] = await Promise.all([
      api.challenges.list().catch(() => null),
      api.goals.list().catch(() => null),
      api.portfolio.list().catch(() => null),
    ]);
    if (challengeRes) setChallenges(challengeRes.challenges ?? []);
    if (goalRes) setGoals(goalRes.goals ?? []);
    if (portfolioRes) {
      const holdings = portfolioRes.holdings ?? portfolioRes.portfolio ?? [];
      setHasHoldings(Array.isArray(holdings) && holdings.length > 0);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Persist streaks per user in localStorage (encoded in a dedicated key).
  const streakKey = `rupeewise_draft_streak_${user?.id ?? 'guest'}`;
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(streakKey);
      if (raw) setStreak(Number(JSON.parse(raw).count) || 0);
    } catch {
      setStreak(0);
    }
  }, [streakKey]);

  const bumpStreak = () => {
    const next = streak + 1;
    setStreak(next);
    try {
      localStorage.setItem(streakKey, JSON.stringify({ count: next, updatedAt: new Date().toISOString() }));
    } catch {
      // ignore
    }
    void syncChallengeProgress('expense-log-21', next);
  };

  const syncChallengeProgress = async (slug: string, progressValue: number) => {
    const preset = CHALLENGE_PRESETS.find((p) => p.slug === slug);
    if (!preset) return;
    const existing = challenges.find((c) => c.slug === slug);
    try {
      if (existing) {
        const res = await api.challenges.update(existing.id, {
          progressValue: Math.min(preset.targetValue, Math.max(existing.progressValue, progressValue)),
        });
        setChallenges((prev) => prev.map((c) => (c.id === existing.id ? res.challenge : c)));
        if (res.challenge.status === 'completed' && existing.status !== 'completed') {
          toast(`Challenge complete: ${preset.title} 🎉`, 'success');
        }
      } else {
        const res = await api.challenges.create({
          slug,
          title: preset.title,
          targetValue: preset.targetValue,
          progressValue: Math.min(preset.targetValue, progressValue),
        });
        setChallenges((prev) => [res.challenge, ...prev.filter((c) => c.id !== res.challenge.id)]);
      }
    } catch {
      // Background sync failure is non-fatal.
    }
  };

  const joinChallenge = async (preset: (typeof CHALLENGE_PRESETS)[number]) => {
    try {
      const res = await api.challenges.create({
        slug: preset.slug,
        title: preset.title,
        targetValue: preset.targetValue,
        progressValue: 0,
      });
      setChallenges((prev) => [res.challenge, ...prev.filter((c) => c.id !== res.challenge.id)]);
      toast(`Joined: ${preset.title}`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not join challenge.', 'error');
    }
  };

  const advanceChallenge = async (challenge: ChallengeRecord) => {
    const step = challenge.targetValue <= 10 ? 1 : Math.max(1, Math.round(challenge.targetValue / 10));
    const next = Math.min(challenge.targetValue, (Number(challenge.progressValue) || 0) + step);
    try {
      const res = await api.challenges.update(challenge.id, { progressValue: next });
      setChallenges((prev) => prev.map((c) => (c.id === challenge.id ? res.challenge : c)));
      if (res.challenge.status === 'completed') {
        toast(`Completed: ${challenge.title} 🎉`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update progress.', 'error');
    }
  };

  const completedChallenges = challenges.filter((c) => c.status === 'completed').length;
  const completedGoals = goals.filter(
    (g) => Number(g.targetAmount) > 0 && Number(g.currentAmount) >= Number(g.targetAmount)
  ).length;
  const hasGoals = goals.length > 0;
  const hasProfile = Boolean(profile?.onboardingCompleted);
  const hasTaxDraft = Boolean(profile?.defaultFy);

  const milestones = useMemo<Milestone[]>(() => {
    const items: Array<Omit<Milestone, 'x' | 'y'>> = [
      { id: 'profile', label: 'Onboarded', description: 'Profile & preferences ready', unlocked: hasProfile },
      { id: 'goal', label: 'First goal pot', description: 'A target to aim for', unlocked: hasGoals },
      { id: 'streak', label: 'Habit streak 3', description: 'Log 3 days in a row', unlocked: streak >= 3 },
      { id: 'challenge', label: 'Challenge cleared', description: 'Finish any money challenge', unlocked: completedChallenges >= 1 },
      { id: 'goal-done', label: 'Goal funded', description: 'Reach 100% of a goal', unlocked: completedGoals >= 1 },
      { id: 'invest', label: 'First investment', description: 'Add a holding to portfolio', unlocked: hasHoldings },
      { id: 'tax', label: 'Tax ready', description: 'FY defaults configured', unlocked: hasTaxDraft },
      { id: 'streak-7', label: 'Week warrior', description: '7-day logging streak', unlocked: streak >= 7 },
    ];
    // Coordinates across a 820x300 pixel SVG canvas along a rising curve.
    const xs = [60, 168, 276, 384, 492, 600, 708, 792];
    return items.map((item, index) => {
      const progress = index / (items.length - 1);
      const x = xs[index];
      const y = 240 - Math.pow(progress, 0.85) * 185;
      return { ...item, x, y };
    });
  }, [hasProfile, hasGoals, streak, completedChallenges, completedGoals, hasHoldings, hasTaxDraft]);

  const unlockedCount = milestones.filter((m) => m.unlocked).length;
  const pathD = milestones
    .map((m, i) => (i === 0 ? `M ${m.x} ${m.y}` : `L ${m.x} ${m.y}`))
    .join(' ');

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Sparkles size={18} className="text-primary" /> Wealth Tree
            </h2>
            <p className="mt-1 text-xs text-text-muted">
              {unlockedCount} of {milestones.length} milestones unlocked from your real activity.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-surface-3 bg-surface-2 px-3 py-2 text-center">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Streak</p>
              <p className="text-lg font-bold text-warning flex items-center gap-1 justify-center">
                <Flame size={15} /> {streak}d
              </p>
            </div>
            <button
              type="button"
              onClick={bumpStreak}
              className="rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground"
            >
              Log today +1
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto pb-2">
          <svg
            viewBox="0 0 860 300"
            className="w-full min-w-[720px] h-[300px]"
            role="img"
            aria-label="Wealth tree milestone path"
          >
            <defs>
              <linearGradient id="treePathGradient" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="var(--surface-4)" />
                <stop offset="100%" stopColor="var(--primary)" />
              </linearGradient>
            </defs>
            <path
              d={pathD}
              fill="none"
              stroke="var(--surface-3)"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
              d={pathD}
              fill="none"
              stroke="url(#treePathGradient)"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={`${unlockedCount * 120} 2000`}
            />

            {milestones.map((milestone, index) => {
              const prev = milestones[index - 1];
              const next = milestones[index + 1];
              const curveToNext = next
                ? `Q ${(milestone.x + next.x) / 2} ${Math.min(milestone.y, next.y) - 22} ${next.x} ${next.y}`
                : '';
              return (
                <g key={milestone.id}>
                  {next && (
                    <path
                      d={`M ${milestone.x} ${milestone.y} ${curveToNext}`}
                      fill="none"
                      stroke={milestone.unlocked ? 'var(--primary)' : 'var(--surface-3)'}
                      strokeWidth={milestone.unlocked ? 3 : 2}
                      strokeLinecap="round"
                      opacity={milestone.unlocked ? 0.9 : 0.6}
                    />
                  )}
                  <circle
                    cx={milestone.x}
                    cy={milestone.y}
                    r={milestone.unlocked ? 17 : 13}
                    fill={milestone.unlocked ? 'var(--primary)' : 'var(--surface-2)'}
                    stroke={milestone.unlocked ? 'var(--primary)' : 'var(--surface-4)'}
                    strokeWidth="3"
                  />
                  <text
                    x={milestone.x}
                    y={milestone.y + 5}
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight="700"
                    fill={milestone.unlocked ? 'var(--primary-foreground)' : 'var(--text-muted)'}
                  >
                    {milestone.unlocked ? '✓' : index + 1}
                  </text>
                  <text
                    x={milestone.x}
                    y={milestone.y - 26}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill={milestone.unlocked ? 'var(--text-main)' : 'var(--text-muted)'}
                  >
                    {milestone.label}
                  </text>
                  <text
                    x={milestone.x}
                    y={milestone.y + 34}
                    textAnchor="middle"
                    fontSize="9"
                    fill="var(--text-muted)"
                  >
                    {milestone.description}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Trophy size={16} className="text-primary" /> Money Challenges
          </h2>
          <span className="text-xs text-text-muted">
            {completedChallenges} completed · {challenges.filter((c) => c.status === 'active').length} active
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {CHALLENGE_PRESETS.map((preset) => {
            const active = challenges.find((c) => c.slug === preset.slug);
            const progress = Number(active?.progressValue) || 0;
            const pct = Math.max(0, Math.min(100, (progress / preset.targetValue) * 100));
            return (
              <div key={preset.slug} className="rounded-2xl border border-surface-3 bg-surface-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-text-main flex items-center gap-2">
                      {active?.status === 'completed' ? (
                        <CheckCircle2 size={15} className="text-success" />
                      ) : active ? (
                        <Circle size={15} className="text-primary" />
                      ) : (
                        <Plus size={15} className="text-text-muted" />
                      )}
                      {preset.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-muted">{preset.description}</p>
                  </div>
                  {active && (
                    <button
                      type="button"
                      disabled={active.status === 'completed'}
                      onClick={() => advanceChallenge(active)}
                      className="rounded-lg border border-surface-3 px-2 py-1 text-[11px] font-semibold text-primary disabled:opacity-40"
                    >
                      + Progress
                    </button>
                  )}
                </div>
                {active ? (
                  <>
                    <div className="mt-3 h-1.5 rounded-full bg-surface-4 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${active.status === 'completed' ? 'bg-success' : 'bg-primary'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-text-muted tabular-nums">
                      {preset.slug === 'tax-saver' ? (
                        <>
                          <AmountText value={progress} compact /> /{' '}
                          <AmountText value={preset.targetValue} compact />
                        </>
                      ) : (
                        `${progress} / ${preset.targetValue}`
                      )}
                    </p>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => joinChallenge(preset)}
                    className="mt-3 w-full rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs font-semibold text-text-main hover:border-primary/40 hover:text-primary"
                  >
                    Join challenge
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ════════════════════════════════════════════════
   CURRICULUM PATHWAY — used by Academy
   ════════════════════════════════════════════════ */
const CURRICULUM_NODES = [
  { id: 'basics', title: 'Financial Basics', desc: 'Money, Inflation', icon: BookOpen, pos: { x: 50, y: 50 } },
  { id: 'investing', title: 'Investing 101', desc: 'Stocks, MFs, Risk', icon: TrendingUp, pos: { x: 25, y: 25 } },
  { id: 'sip', title: 'Mastering SIP', desc: 'Systematic Saving', icon: BarChart2, pos: { x: 75, y: 25 } },
  { id: 'funds', title: 'Mutual Fund Secrets', desc: 'Direct & Index', icon: DollarSign, pos: { x: 25, y: 75 } },
  { id: 'portfolio', title: 'Risk & Portfolio', desc: 'Asset Allocation', icon: Shield, pos: { x: 75, y: 75 } },
  { id: 'psychology', title: 'Market Psychology', desc: 'Greed & Fear', icon: Zap, pos: { x: 50, y: 15 } },
] as const;

const CURRICULUM_PATHS = [
  'M 350 300 Q 175 300 175 150',
  'M 350 300 Q 525 300 525 150',
  'M 350 300 Q 175 300 175 450',
  'M 350 300 Q 525 300 525 450',
  'M 350 300 L 350 90',
];

export const CurriculumTree: React.FC<{
  onNodeClick: (topic: string) => void;
  completedTopics?: string[];
}> = ({ onNodeClick, completedTopics = [] }) => (
  <div className="glass-panel relative overflow-hidden rounded-3xl border border-surface-3 bg-surface-0/40">
    <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,var(--primary-soft),transparent_60%)]" />

    <div className="custom-scrollbar overflow-x-auto">
      <div className="relative h-[600px] min-w-[700px] w-full">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 700 600"
          preserveAspectRatio="none"
          aria-hidden
        >
          <defs>
            <linearGradient id="activeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.8" />
              <stop offset="100%" stopColor="var(--secondary)" stopOpacity="0.8" />
            </linearGradient>
          </defs>
          <g className="animate-fade-in">
            {CURRICULUM_PATHS.map((d) => (
              <path
                key={d}
                d={d}
                fill="none"
                stroke="url(#activeGrad)"
                strokeWidth="2.5"
                strokeDasharray="6 6"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="animate-dash"
              />
            ))}
          </g>
        </svg>

        {CURRICULUM_NODES.map((node, index) => {
          const Icon = node.icon;
          const isCompleted = completedTopics.includes(node.title);
          return (
            <div
              key={node.id}
              className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${node.pos.x}%`, top: `${node.pos.y}%` }}
            >
              <button
                type="button"
                onClick={() => onNodeClick(node.title)}
                style={{ animationDelay: `${index * 80}ms` }}
                className={`animate-scale-in group relative flex w-[150px] cursor-pointer flex-col items-center gap-2 rounded-3xl border p-4 text-center backdrop-blur-md transition-[transform,border-color,background-color] duration-300 hover:-translate-y-2 ${
                  isCompleted
                    ? 'border-primary/50 bg-primary/20 shadow-[0_0_30px_var(--primary-glow)] hover:bg-primary/30'
                    : 'border-secondary/40 bg-surface-1/80 shadow-xl hover:border-secondary'
                }`}
              >
                <div
                  className={`rounded-2xl p-4 transition-[transform,background-color,color] duration-300 ${
                    isCompleted
                      ? 'bg-primary text-primary-foreground shadow-lg'
                      : 'bg-secondary/15 text-secondary group-hover:bg-secondary group-hover:text-primary-foreground group-hover:shadow-lg'
                  }`}
                >
                  <Icon size={24} />
                </div>
                <div className="max-w-[120px]">
                  <h4 className="text-sm font-bold tracking-wide text-text-main">{node.title}</h4>
                  <p className="mt-1 text-[10px] uppercase leading-tight tracking-widest text-text-muted transition-colors group-hover:text-text-secondary">
                    {node.desc}
                  </p>
                </div>
                {isCompleted && (
                  <div className="absolute -right-3 -top-3 rounded-full border-2 border-surface-0 bg-success p-1.5 text-primary-foreground shadow-lg">
                    <Award size={14} strokeWidth={3} />
                  </div>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>

    <div className="pointer-events-none absolute right-10 top-10 opacity-5">
      <Rocket size={150} className="text-primary" />
    </div>
  </div>
);

const FinancialTree: React.FC<{
  onNodeClick?: (topic: string) => void;
  completedTopics?: string[];
}> = ({ onNodeClick, completedTopics }) => {
  if (onNodeClick) {
    return <CurriculumTree onNodeClick={onNodeClick} completedTopics={completedTopics} />;
  }
  return <WealthTree />;
};

export default FinancialTree;
