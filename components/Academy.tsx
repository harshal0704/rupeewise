import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CheckCircle2, GraduationCap, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { useDialog } from '../context/DialogContext';
import { useAuth } from '../context/AuthContext';
import { todayIST } from '../lib/format';
import MarkdownRenderer from '../services/markdownRenderer';
import { Sheet } from './ui/Sheet';
import { SkeletonCard } from './ui/Skeleton';

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface CuratedTrack {
  title: string;
  description: string;
  category: string;
  lessons: string[];
  content: string;
  quiz: QuizQuestion[];
}

const TRACKS: CuratedTrack[] = [
  {
    title: 'SIP Fundamentals for India',
    description: 'How systematic investing works, rupee-cost averaging, direct vs regular plans.',
    category: 'Investing',
    lessons: [
      'What a SIP is and why monthly automation beats timing the market',
      'Direct vs Regular plans: how a 1% TER difference compounds over 20 years',
      'Choosing equity vs debt funds for short and long goals',
    ],
    content:
      '## SIP Fundamentals\n\nA **SIP (Systematic Investment Plan)** invests a fixed amount at a fixed frequency into a mutual fund.\n\n- It averages your purchase price across market ups and downs.\n- Start with a goal-linked amount you can sustain for 5+ years.\n- Prefer **Direct plans** — same fund, lower expense ratio.\n- Step up your SIP by 10% every year as income grows.',
    quiz: [
      {
        question: 'What does rupee-cost averaging in a SIP mean?',
        options: [
          'You buy more units when prices are low and fewer when high',
          'Your returns are guaranteed',
          'You must invest a lump sum every year',
          'SIPs only work in falling markets',
        ],
        correctIndex: 0,
        explanation: 'Fixed monthly amounts buy more units at lower NAVs, averaging purchase cost.',
      },
      {
        question: 'Direct plans are usually cheaper than regular plans because…',
        options: [
          'They invest in different stocks',
          'They skip distributor commissions, lowering the TER',
          'They are government guaranteed',
          'They have no market risk',
        ],
        correctIndex: 1,
        explanation: 'Direct plans remove distributor commissions, which compounds into higher terminal wealth.',
      },
      {
        question: 'A 20-year goal is generally best suited for:',
        options: ['Liquid funds', 'Equity mutual funds', 'Savings account', 'Overnight funds'],
        correctIndex: 1,
        explanation: 'Long horizons can ride equity volatility for higher expected compounding.',
      },
    ],
  },
  {
    title: 'Term vs Endowment Insurance',
    description: 'Why mixing insurance and investing usually leaves you under-insured and under-invested.',
    category: 'Protection',
    lessons: [
      'How term insurance gives pure protection at low cost',
      'Why endowment and ULIP returns often lag inflation',
      'How much cover a salaried Indian should hold',
    ],
    content:
      '## Term vs Endowment\n\n**Term insurance** pays a large sum on death and costs a fraction of bundled products.\n\n- Rule of thumb: cover of 10–15× annual income.\n- **Endowment/ULIP** plans bundle insurance with low-yield savings.\n- Keep insurance and investing separate: term for protection, SIPs for wealth.\n- Disclose health and smoking history honestly to avoid claim rejection.',
    quiz: [
      {
        question: 'A common rule of thumb for term cover is:',
        options: ['1× annual income', '10–15× annual income', '100× monthly rent', 'No cover needed if single'],
        correctIndex: 1,
        explanation: 'A 10–15× cover helps protect dependants for years of lost income.',
      },
      {
        question: 'Why are endowment plans often inefficient?',
        options: [
          'They are illegal in India',
          'Low returns plus high premiums reduce both cover and wealth',
          'They only invest in gold',
          'Term plans have higher commissions',
        ],
        correctIndex: 1,
        explanation: 'Bundled plans typically deliver low net yields and modest cover for the premium.',
      },
      {
        question: 'What must you disclose when buying term insurance?',
        options: ['Only your PAN', 'Health and smoking history accurately', 'Your UPI PIN', 'Nothing'],
        correctIndex: 1,
        explanation: 'Non-disclosure can lead to claim rejection at the worst possible time.',
      },
    ],
  },
  {
    title: 'CIBIL 750+: Credit Score Mastery',
    description: 'Build and maintain a strong credit score for cheaper loans and cards.',
    category: 'Credit',
    lessons: [
      'What goes into your CIBIL score: payments, utilization, age, mix',
      'Keeping credit card utilization under 30%',
      'Disputing errors and avoiding a loan-rejection loop',
    ],
    content:
      '## CIBIL 750+\n\nA high credit score lowers your interest rate on home, car and personal loans.\n\n- **Pay on time** — even one 30+ day delay hurts.\n- Keep **credit utilization below 30%** per card and overall.\n- Avoid applying for many loans/cards in a short window.\n- Check your report yearly and dispute wrong entries.',
    quiz: [
      {
        question: 'What is the biggest factor in a CIBIL score?',
        options: ['Number of bank accounts', 'Repayment history', 'Salary level', 'Stock portfolio'],
        correctIndex: 1,
        explanation: 'On-time repayment history carries the highest weight in most credit score models.',
      },
      {
        question: 'Healthy credit card utilization is usually:',
        options: ['Below 30% of limit', 'Exactly 90%', 'Always maxed out', 'Irrelevant'],
        correctIndex: 0,
        explanation: 'Low utilization signals responsible credit use and supports a stronger score.',
      },
      {
        question: 'Which action can damage your score?',
        options: [
          'Paying dues before the due date',
          'Applying to several lenders at once repeatedly',
          'Checking your own report',
          'Keeping an old account open',
        ],
        correctIndex: 1,
        explanation: 'Multiple hard enquiries in a short period can signal credit hunger.',
      },
    ],
  },
  {
    title: 'Tax FY 2026-27 for Young Earners',
    description: 'New regime slabs, 87A rebate with capital gains, advance tax and ITR basics.',
    category: 'Tax',
    lessons: [
      'FY 2026-27 new regime slabs and ₹75k standard deduction',
      'Why equity STCG/LTCG are excluded from the 87A rebate',
      'Old vs new regime breakeven and choosing deductions',
    ],
    content:
      '## Tax FY 2026-27\n\nThe New Regime has slabs of 0–4L (0%), 4–8L (5%), 8–12L (10%), 12–16L (15%), 16–20L (20%), 20–24L (25%), above 24L (30%).\n\n- Salaried standard deduction: **₹75,000**.\n- **Section 87A rebate up to ₹60,000** wipes out normal tax up to ₹12L taxable income, with marginal relief above it.\n- **Equity STCG (20%) / LTCG (12.5% above ₹1.25L)** are special-rate and not covered by 87A.\n- Surcharge on equity capital gains is capped at **15%**.\n- Advance tax installments: 15 Jun (15%), 15 Sep (45%), 15 Dec (75%), 15 Mar (100%).',
    quiz: [
      {
        question: 'Standard deduction for salaried under the New Regime in FY 2026-27 is:',
        options: ['₹50,000', '₹75,000', '₹12,50,000', '₹0'],
        correctIndex: 1,
        explanation: 'Budget 2025 raised the salaried standard deduction under the New Regime to ₹75,000.',
      },
      {
        question: 'Does the 87A rebate wipe out equity STCG tax?',
        options: ['Yes, always', 'No — special-rate capital gains are excluded', 'Only for NSE stocks', 'Only above ₹50L'],
        correctIndex: 1,
        explanation: '87A applies only to normal slab income; equity STCG/LTCG still get taxed at special rates.',
      },
      {
        question: 'Equity LTCG above the exemption limit in FY 2026-27 is taxed at:',
        options: ['10%', '12.5%', '20%', '30%'],
        correctIndex: 1,
        explanation: 'Post-July 2024 transfer rules tax listed equity LTCG at 12.5% above ₹1.25L.',
      },
    ],
  },
  {
    title: 'F&O Risk Reality',
    description: 'Why most retail derivatives traders lose money — and the guardrails that matter.',
    category: 'Risk',
    lessons: [
      'SEBI study findings: majority of retail F&O traders incur losses',
      'Brokerage, STT and GST drag on high-frequency trading',
      'Position sizing and the 1% risk rule',
    ],
    content:
      '## F&O Risk Reality\n\nDerivatives are leveraged products: profits and losses amplify.\n\n- SEBI studies repeatedly find a large majority of individual F&O traders lose money over time.\n- Costs — brokerage, STT, exchange charges, GST and stamp duty — add up quickly.\n- Size positions so one loss stays small (e.g., 1% of capital).\n- Use the **Options Lab** and **Paper Trading Journal** to test ideas before real money.',
    quiz: [
      {
        question: 'What does leverage do in F&O?',
        options: ['Removes risk', 'Amplifies both gains and losses', 'Guarantees profit', 'Lowers STT to zero'],
        correctIndex: 1,
        explanation: 'Leverage magnifies exposure relative to margin, amplifying both outcomes.',
      },
      {
        question: 'A common position-sizing guardrail is:',
        options: ['Risk 50% per trade', 'Risk roughly 1% of capital per trade', 'All-in on index options', 'Ignore stop losses'],
        correctIndex: 1,
        explanation: 'Limiting single-trade risk to about 1% helps survive inevitable losing streaks.',
      },
      {
        question: 'Which is true about F&O transaction costs?',
        options: ['They are zero', 'STT and brokerage can materially erode frequent trades', 'GST does not apply', 'Only buyers pay charges'],
        correctIndex: 1,
        explanation: 'High-frequency F&O traders feel brokerage/STT/GST drag very quickly.',
      },
    ],
  },
];

const QUIZ_KEEP_KEY = 'rupeewise_quiz_keep';

const Academy: React.FC = () => {
  const { toast } = useDialog();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [progressByTitle, setProgressByTitle] = useState<Record<string, any>>({});
  const [selectedTrack, setSelectedTrack] = useState<CuratedTrack | null>(null);
  const [savingTitle, setSavingTitle] = useState<string | null>(null);

  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.courses.list();
      const map: Record<string, any> = {};
      for (const course of res.courses ?? []) {
        map[course.title] = course;
      }
      setProgressByTitle(map);
    } catch {
      // offline — start from local progress
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dailyQuiz = useMemo<QuizQuestion[]>(() => {
    const pool = TRACKS.flatMap((track) => track.quiz);
    const dayKey = todayIST();
    const dayNumber = Math.floor(new Date(`${dayKey}T00:00:00Z`).getTime() / 86_400_000);
    const picks: QuizQuestion[] = [];
    for (let i = 0; i < 3; i += 1) {
      picks.push(pool[(dayNumber * 7 + i * 5) % pool.length]);
    }
    return picks;
  }, []);

  const quizScore = dailyQuiz.filter((q, index) => quizAnswers[index] === q.correctIndex).length;
  const quizKey = `rupeewise_draft_quiz_${user?.id ?? 'guest'}_${todayIST()}`;

  const submitQuiz = () => {
    setQuizSubmitted(true);
    try {
      const score = dailyQuiz.filter((q, index) => quizAnswers[index] === q.correctIndex).length;
      const prev = Number(localStorage.getItem(QUIZ_KEEP_KEY) || 0);
      localStorage.setItem(
        quizKey,
        JSON.stringify({ score, total: dailyQuiz.length, date: todayIST() })
      );
      localStorage.setItem(QUIZ_KEEP_KEY, String(prev + score));
      toast(`Quiz score: ${score}/${dailyQuiz.length}`, score >= 2 ? 'success' : 'info');
    } catch {
      // ignore storage errors
    }
  };

  const saveTrackProgress = async (track: CuratedTrack, progress: number, completed: boolean) => {
    setSavingTitle(track.title);
    try {
      const res = await api.courses.upsert({
        title: track.title,
        description: track.description,
        category: track.category,
        progress,
        completed: completed || progress >= 100,
        content: { lessons: track.lessons, content: track.content },
      });
      setProgressByTitle((prev) => ({ ...prev, [track.title]: res.course }));
      toast(
        completed ? `Completed "${track.title}" 🎉` : `Progress saved for "${track.title}".`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save progress.', 'error');
    } finally {
      setSavingTitle(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Academy</h1>
          <p className="text-sm text-text-secondary">
            India-first money playbooks and a daily 3-question streak quiz.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setQuizOpen(true);
            setQuizAnswers({});
            setQuizSubmitted(false);
          }}
          className="rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground flex items-center gap-2"
        >
          <Sparkles size={16} /> Daily quiz (3 Qs)
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {TRACKS.map((track) => {
            const saved = progressByTitle[track.title];
            const progress = Number(saved?.progress) || 0;
            const completed = Boolean(saved?.isCompleted || saved?.completed || progress >= 100);
            return (
              <div key={track.title} className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                      <GraduationCap size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-text-main">{track.title}</p>
                      <p className="text-[11px] text-text-muted">
                        {track.category} · {track.lessons.length} lessons
                      </p>
                    </div>
                  </div>
                  {completed && <CheckCircle2 size={18} className="text-success shrink-0" />}
                </div>
                <p className="mt-3 text-xs text-text-secondary leading-relaxed">{track.description}</p>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] text-text-muted">
                    <span>{progress.toFixed(0)}% complete</span>
                    {progress > 0 && <span>{progress >= 100 ? 'Completed' : 'In progress'}</span>}
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-surface-3 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${completed ? 'bg-success' : 'bg-primary'}`}
                      style={{ width: `${Math.min(100, progress)}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTrack(track)}
                    className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
                  >
                    {progress > 0 ? 'Continue track' : 'Start track'}
                  </button>
                  {!completed && progress > 0 && (
                    <button
                      type="button"
                      disabled={savingTitle === track.title}
                      onClick={() => void saveTrackProgress(track, 100, true)}
                      className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-success disabled:opacity-50"
                    >
                      Mark done
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Sheet
        open={Boolean(selectedTrack)}
        onClose={() => setSelectedTrack(null)}
        title={selectedTrack?.title}
        description={selectedTrack?.description}
        size="md"
        footer={
          selectedTrack && (
            <div className="flex gap-3">
              <button
                type="button"
                disabled={savingTitle === selectedTrack.title}
                onClick={() => {
                  const saved = progressByTitle[selectedTrack.title];
                  const current = Number(saved?.progress) || 0;
                  const next = Math.min(100, current + 34);
                  void saveTrackProgress(selectedTrack, next, next >= 100);
                }}
                className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-3 text-sm font-semibold disabled:opacity-50"
              >
                Save progress
              </button>
              <button
                type="button"
                disabled={savingTitle === selectedTrack.title}
                onClick={async () => {
                  await saveTrackProgress(selectedTrack, 100, true);
                  setSelectedTrack(null);
                }}
                className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                Complete track
              </button>
            </div>
          )
        }
      >
        {selectedTrack && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-2">Lessons</h3>
            <ol className="space-y-2 mb-4">
              {selectedTrack.lessons.map((lesson, index) => (
                <li key={index} className="flex items-start gap-2 text-sm text-text-secondary">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-bold text-primary">
                    {index + 1}
                  </span>
                  {lesson}
                </li>
              ))}
            </ol>
            <MarkdownRenderer content={selectedTrack.content} />
          </div>
        )}
      </Sheet>

      <Sheet
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
        title="Daily 3-question quiz"
        description="Three fresh questions each day from Indian personal finance."
        size="md"
        footer={
          !quizSubmitted ? (
            <button
              type="button"
              disabled={Object.keys(quizAnswers).length < dailyQuiz.length}
              onClick={submitQuiz}
              className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              Submit answers
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setQuizOpen(false)}
              className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
            >
              Done · scored {quizScore}/{dailyQuiz.length}
            </button>
          )
        }
      >
        <div className="space-y-4">
          {dailyQuiz.map((question, qIndex) => (
            <div key={`${question.question}-${qIndex}`} className="rounded-2xl border border-surface-3 bg-surface-2 p-4">
              <p className="text-sm font-semibold text-text-main">
                {qIndex + 1}. {question.question}
              </p>
              <div className="mt-3 space-y-2">
                {question.options.map((option, oIndex) => {
                  const selected = quizAnswers[qIndex] === oIndex;
                  const correct = question.correctIndex === oIndex;
                  let stateClass = 'border-surface-3 bg-surface-1 text-text-secondary';
                  if (selected) stateClass = 'border-primary bg-primary/10 text-text-main';
                  if (quizSubmitted && correct) stateClass = 'border-success bg-success/10 text-success';
                  if (quizSubmitted && selected && !correct) stateClass = 'border-error bg-error/10 text-error';
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={quizSubmitted}
                      onClick={() =>
                        setQuizAnswers((prev) => ({ ...prev, [qIndex]: oIndex }))
                      }
                      className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs font-medium ${stateClass}`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
              {quizSubmitted && (
                <p className="mt-2 text-[11px] text-text-muted">{question.explanation}</p>
              )}
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  );
};

export default Academy;
