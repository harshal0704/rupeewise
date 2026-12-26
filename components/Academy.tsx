import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart2,
  BookOpen,
  Brain,
  CheckCircle,
  ChevronRight,
  DollarSign,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Loader2,
  Network,
  PieChart as PieChartIcon,
  PlayCircle,
  Plus,
  RefreshCw,
  Shield,
  TrendingUp,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../services/api';
import type { SavedCourseRecord } from '../lib/uiTypes';
import { ApiError } from '../services/apiClient';
import { aiClient, type AiQuizQuestion } from '../services/aiClient';
import { useDialog } from '../context/DialogContext';
import { safeUrl } from '../lib/format';
import MarkdownRenderer from '../services/markdownRenderer';
import FinancialTree from './FinancialTree';
import { PageHeader } from './ui/PageHeader';

interface CourseLesson {
  title: string;
  duration?: string;
  content?: string;
  url?: string;
}

interface CourseModule {
  id?: string;
  title: string;
  description?: string;
  icon?: string;
  color?: string;
  bg?: string;
  category?: string;
  lessons: CourseLesson[];
  progress: number;
  isCompleted: boolean;
  aiGenerated?: boolean;
  badge?: string;
}

const DEFAULT_COURSES: Array<Omit<CourseModule, 'progress' | 'isCompleted'>> = [
  {
    title: 'Financial Basics',
    description: 'Learn the fundamentals of money, inflation, and compounding.',
    icon: 'BookOpen',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
    category: 'Foundations',
    lessons: [
      {
        title: 'Understanding Inflation',
        duration: '5 min',
        content:
          '# Understanding Inflation\n\nInflation is the rate at which the general level of prices for goods and services is rising. As inflation rises, every rupee you own buys a smaller percentage of a good or service.\n\n### Why it matters\nIf your savings account gives you 4% interest, but inflation is 6%, your money is actually **losing** 2% of its purchasing power every year.\n\n### How to beat it\nYou must invest your money in assets that generate returns higher than the inflation rate, such as Equity (Stocks/Mutual Funds) or Real Estate.',
      },
      {
        title: 'Power of Compounding',
        duration: '8 min',
        content:
          '# The Power of Compounding\n\nCompounding is the process where the value of an investment increases because the earnings on an investment, both capital gains and interest, earn interest as time passes.\n\n### The Magic Formula\n`A = P(1 + r/n)^(nt)`\n\nAlbert Einstein reportedly called compound interest the "eighth wonder of the world". He who understands it, earns it; he who doesn\'t, pays it.\n\n### Example\nIf you invest ₹5,000 every month (SIP) at 12% annual return for 20 years, your total investment of ₹12 Lakhs will grow to approximately **₹50 Lakhs**!',
      },
      {
        title: 'Assets vs Liabilities',
        duration: '6 min',
        content:
          '# Assets vs Liabilities\n\nThe fundamental rule of getting rich is understanding the difference between an asset and a liability.\n\n### Simple Definition\n*   **Asset:** Puts money IN your pocket (e.g., Dividend-paying stocks, Rental property, Bonds).\n*   **Liability:** Takes money OUT of your pocket (e.g., Car loan, Credit card debt, Expensive gadgets).\n\n### The Golden Rule\nRich people acquire assets. The poor and middle class acquire liabilities that they *think* are assets.',
      },
    ],
  },
  {
    title: 'Mastering SIP',
    description: 'The ultimate guide to Systematic Investment Plans and wealth creation.',
    icon: 'BarChart2',
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'What is a SIP?',
        duration: '5 min',
        content:
          '# What is a SIP?\n\nA Systematic Investment Plan (SIP) is a method of investing a fixed sum of money in a mutual fund scheme at regular intervals—monthly, quarterly, or semi-annually.\n\n### Benefits\n1.  **Disciplined Investing:** Automated savings.\n2.  **No Market Timing:** You don\'t need to guess when the market is low.\n3.  **Rupee Cost Averaging:** You buy more units when prices are low and fewer when they are high.',
      },
      {
        title: 'Lumpsum vs SIP',
        duration: '7 min',
        content:
          '# Lumpsum vs SIP\n\n### Lumpsum\nInvesting a large amount at once. Best when the market has crashed or is significantly undervalued.\n\n### SIP\nInvesting small amounts regularly. Best for long-term wealth creation and managing volatility.\n\n### The Winner?\nFor most salaried individuals, **SIP** is the superior strategy as it matches their income stream and reduces the emotional stress of market crashes.',
      },
      {
        title: 'Magic of Step-up SIP',
        duration: '10 min',
        content:
          '# The Magic of Step-up SIP\n\nA Step-up SIP is increasing your monthly investment by a fixed percentage or amount every year (e.g., increasing by 10% annually as your salary grows).\n\n### Impact\nIf you start a SIP of ₹10,000 for 20 years at 12%, you get **₹99 Lakhs**.\nIf you **Step-up** by just 10% every year, you get **₹1.5 Crores**!\n\nThat\'s the power of incremental growth.',
      },
    ],
  },
  {
    title: 'Mutual Fund Secrets',
    description: 'Everything you need to know about fund types, ratios, and picks.',
    icon: 'PieChart',
    color: 'text-purple-400',
    bg: 'bg-purple-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'Direct vs Regular Plans',
        duration: '8 min',
        content:
          '# Direct vs Regular Mutual Funds\n\n### Regular Plans\nYou invest through a broker/distributor. They get a commission from your investment every year.\n\n### Direct Plans\nYou invest directly with the AMC. No commission is paid to anyone.\n\n### The Cost\nDirect plans usually have a **1% lower** expense ratio. Over 20 years, this "small" 1% can save you **Lakhs of Rupees** in lost returns.',
      },
      {
        title: 'Expense Ratio & Exit Load',
        duration: '6 min',
        content:
          '# Fund Costs Explained\n\n### Expense Ratio\nThe annual fee the mutual fund charges to manage your money. Always look for funds with lower expense ratios (ideally < 1%).\n\n### Exit Load\nA fee charged if you sell your units before a certain period (usually 1 year). This is to discourage short-term trading.',
      },
      {
        title: 'Active vs Passive Funds',
        duration: '10 min',
        content:
          '# Active vs Passive Investing\n\n### Active Funds\nFund managers try to "beat the market" by picking specific stocks. High fees.\n\n### Passive (Index) Funds\nThe fund simply copies an index like Nifty 50. Low fees.\n\n### Which to choose?\nIn developed markets, passive wins. In India, many active funds still beat the index, but Index funds are becoming increasingly popular for their low cost and simplicity.',
      },
    ],
  },
  {
    title: 'Risk & Portfolio',
    description: 'Learn to balance your portfolio and manage market volatility.',
    icon: 'Shield',
    color: 'text-red-400',
    bg: 'bg-red-500/10',
    category: 'Risk',
    lessons: [
      {
        title: 'Asset Allocation',
        duration: '10 min',
        content:
          '# Asset Allocation\n\nAsset allocation is the most important decision you will make. It is the process of dividing your investments among different asset categories, such as stocks, bonds, and cash.\n\n### The 100-Age Rule\nA common rule of thumb is: `Equity % = 100 - your age`.\nIf you are 25, you should have 75% in equity. If you are 60, only 40%.\n\n### Why it works\nDifferent assets perform differently in various market conditions. When stocks are down, gold or bonds might be up, protecting your overall wealth.',
      },
      {
        title: 'Emergency Fund',
        duration: '5 min',
        content:
          '# The Emergency Fund\n\nBefore you invest a single rupee in the stock market, you MUST have an emergency fund.\n\n### How much?\nAt least **6 months** of your essential living expenses (Rent, Food, EMI, Insurance).\n\n### Where to keep it?\nIn a highly liquid place like a Savings Bank account or a Liquid Mutual Fund. It is not meant to earn high returns; it is meant to provide **Peace of Mind**.',
      },
      {
        title: 'Rebalancing',
        duration: '8 min',
        content:
          '# Portfolio Rebalancing\n\nOver time, some investments grow faster than others, changing your original asset allocation.\n\n### Example\nYou started with 50% Equity and 50% Debt. After a bull market, your Equity is now 70%.\n\n### The Action\nYou sell some equity and buy debt to bring it back to 50/50. This forces you to **Sell High and Buy Low** automatically!',
      },
    ],
  },
  {
    title: 'Market Psychology',
    description: 'Understand the emotional roller coaster of investing.',
    icon: 'Zap',
    color: 'text-purple-400',
    bg: 'bg-purple-500/10',
    category: 'Behaviour',
    lessons: [
      {
        title: 'Greed vs Fear',
        duration: '7 min',
        content:
          '# Greed vs Fear\n\nThe stock market is driven by two primary emotions.\n\n### Greed\nWhen prices are rising, everyone wants to buy. This pushes prices even higher, creating a bubble. People often buy at the top because of **FOMO** (Fear of Missing Out).\n\n### Fear\nWhen prices fall, panic sets in. People sell their good investments at low prices just to make the pain stop.\n\n### The Pro Tip\n"Be fearful when others are greedy, and greedy when others are fearful." — Warren Buffett',
      },
      {
        title: 'Loss Aversion',
        duration: '6 min',
        content:
          '# Loss Aversion\n\nPsychologically, the pain of losing ₹1,000 is **twice as powerful** as the joy of gaining ₹1,000.\n\n### Why it hurts\nThis bias often makes investors hold onto "losers" (falling stocks) for too long, hoping they will break even, while selling "winners" too early to lock in small gains.',
      },
    ],
  },
  {
    title: 'Investing 101',
    description: 'A beginner guide to stocks, mutual funds, and risk.',
    icon: 'TrendingUp',
    color: 'text-green-400',
    bg: 'bg-green-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'Stocks vs Mutual Funds',
        duration: '10 min',
        content:
          '# Stocks vs Mutual Funds\n\n### Direct Stocks\nBuying shares of a single company (e.g., Reliance, TCS).\n*   **Pros:** High return potential, full control.\n*   **Cons:** High risk, requires deep research and time.\n\n### Mutual Funds\nA pool of money from many investors managed by a professional fund manager.\n*   **Pros:** Built-in diversification, professionally managed, easy to start via SIP.\n*   **Cons:** Management fees (Expense Ratio), less control over specific stock picks.',
      },
      {
        title: 'Risk Management',
        duration: '7 min',
        content:
          '# Risk Management\n\nIn investing, risk and reward are directly correlated. Higher potential returns usually come with higher risk.\n\n### Types of Risk\n1.  **Market Risk:** The entire market goes down.\n2.  **Inflation Risk:** Your returns don\'t beat inflation.\n3.  **Liquidity Risk:** You can\'t sell your asset when you need cash.\n\n### How to manage it\n*   Never invest money you need in the short term (next 1-3 years) into the stock market.\n*   Maintain an Emergency Fund (6 months of living expenses) in a liquid asset like an FD or liquid mutual fund.',
      },
      {
        title: 'Diversification Strategy',
        duration: '12 min',
        content:
          '# Diversification\n\n"Don\'t put all your eggs in one basket."\n\nDiversification is a risk management strategy that mixes a wide variety of investments within a portfolio. A diversified portfolio contains a mix of distinct asset types and investment vehicles in an attempt at limiting exposure to any single asset or risk.\n\n### Asset Allocation in India\nA standard balanced portfolio might look like:\n*   **Equity (High Risk/High Reward):** 60%\n*   **Debt/FD/Bonds (Low Risk/Stable):** 30%\n*   **Gold (Hedge against inflation):** 10%',
      },
    ],
  },
];

// Keep these literal strings in the bundle so Tailwind generates the classes
// even when they arrive dynamically from the AI course endpoint.
const ALLOWED_COLORS = [
  'text-primary',
  'text-secondary',
  'text-accent',
  'text-amber-400',
  'text-blue-400',
  'text-purple-400',
  'text-red-400',
  'text-green-400',
  'text-emerald-400',
  'text-cyan-400',
  'text-orange-400',
];
const ALLOWED_BGS = [
  'bg-primary/10',
  'bg-secondary/10',
  'bg-accent/10',
  'bg-amber-500/10',
  'bg-blue-500/10',
  'bg-purple-500/10',
  'bg-red-500/10',
  'bg-green-500/10',
  'bg-emerald-500/10',
  'bg-cyan-500/10',
  'bg-orange-500/10',
];

const normalizeColor = (value?: string | null) =>
  value && ALLOWED_COLORS.includes(value) ? value : 'text-primary';
const normalizeBg = (value?: string | null) =>
  value && ALLOWED_BGS.includes(value) ? value : 'bg-primary/10';

const ICONS: Record<string, React.ElementType> = {
  BookOpen,
  TrendingUp,
  FileText,
  Globe,
  BarChart2,
  PieChart: PieChartIcon,
  DollarSign,
  Zap,
  Shield,
};

function renderIcon(iconName: string | undefined, className: string) {
  const IconComponent = ICONS[iconName ?? 'BookOpen'] ?? BookOpen;
  return <IconComponent className={className} size={24} />;
}

function getByokKey(): string | null {
  try {
    return sessionStorage.getItem('rupee_ai_byok');
  } catch {
    return null;
  }
}

const TUTOR_FALLBACKS: Array<{ match: RegExp; answer: string }> = [
  {
    match: /\bsip\b|systematic investment/i,
    answer:
      '### SIP in simple words\n\nA **Systematic Investment Plan (SIP)** lets you invest a fixed amount in a mutual fund every month.\n\n- **Rupee-cost averaging:** you automatically buy more units when markets fall and fewer when they rise.\n- **Discipline:** investing happens on schedule, without timing the market.\n- **Start small:** even ₹500/month builds the habit.\n\n> Takeaway: SIPs smooth out volatility over long horizons, but they do not guarantee returns.',
  },
  {
    match: /compound/i,
    answer:
      '### The power of compounding\n\nCompounding means your **returns start earning returns**.\n\nExample: ₹10,000/month for 20 years at 12% grows to roughly **₹99 lakh**, while you contributed only ₹24 lakh.\n\n> Takeaway: time in the market matters more than timing the market.',
  },
  {
    match: /p\/?e|price[- ]to[- ]earnings/i,
    answer:
      '### What is the P/E ratio?\n\n**P/E = Share price ÷ Earnings per share.** It tells you how much investors pay for each ₹1 of annual profit.\n\n- A high P/E can mean high growth expectations **or** an expensive stock.\n- Always compare P/E with the company\'s own history and its sector peers.\n\n> Takeaway: P/E is a starting point for questions, not a buy/sell signal.',
  },
  {
    match: /inflation/i,
    answer:
      '### Inflation, simply\n\nInflation is the rate at which prices rise. At 6% inflation, something costing ₹100 today costs ₹106 next year.\n\n- If your savings account pays 4% while inflation is 6%, your real return is **−2%**.\n- Equity, gold, and real assets have historically helped protect purchasing power over long periods.\n\n> Takeaway: measure returns after inflation, not just in rupees.',
  },
  {
    match: /emergency fund/i,
    answer:
      '### Emergency fund basics\n\nKeep **6 months of essential expenses** (rent, food, EMIs, insurance) in a liquid, low-risk place such as a savings account or liquid fund.\n\n- It protects you from selling investments during a downturn.\n- Rebuild it whenever you use it.\n\n> Takeaway: emergency money is for peace of mind, not high returns.',
  },
  {
    match: /tax|regime|80c|ltcg|stcg/i,
    answer:
      '### Indian tax basics\n\n- **Old vs New regime:** the New regime has lower slab rates but few deductions; the Old regime allows deductions like 80C and 80D.\n- **Equity LTCG:** gains above ₹1.25 lakh are taxed at 12.5% (for listed equity).\n- **Section 87A:** gives a rebate on normal slab income up to the eligible limit; special-rate capital gains are excluded.\n\n> Takeaway: use the Tax Advisor tab to compare both regimes on your actual numbers.',
  },
  {
    match: /diversif/i,
    answer:
      '### Diversification\n\nDiversification means spreading money across assets, sectors, and geographies so one bad bet does not sink your portfolio.\n\n- A simple Indian mix could be equity + debt + gold.\n- Diversification reduces **unsystematic** risk, not overall market risk.\n\n> Takeaway: don\'t put all your eggs in one basket.',
  },
  {
    match: /credit score|cibil/i,
    answer:
      '### Credit score basics\n\nA healthy CIBIL score is usually **750+**. Key habits:\n\n- Pay credit card bills in full and on time.\n- Keep utilisation below 30% of your limit.\n- Avoid frequent loan applications in a short period.\n\n> Takeaway: on-time repayment is the single biggest score driver.',
  },
];

function fallbackTutorAnswer(question: string): string {
  const hit = TUTOR_FALLBACKS.find((item) => item.match.test(question));
  if (hit) return hit.answer;
  return (
    `### ${question}\n\n` +
    `I can't reach the AI model right now, so here is a simple framework to evaluate this:\n\n` +
    `1. **Goal & horizon:** what is this money for, and when do you need it?\n` +
    `2. **Risk:** could you tolerate a 20–30% temporary fall?\n` +
    `3. **Cost & tax:** check fees, exit loads, and how gains are taxed in India.\n` +
    `4. **Regulator:** verify the product is regulated by RBI, SEBI, or IRDAI.\n\n` +
    `> Takeaway: write down your goal and risk capacity before choosing any product. Try the AI Tutor again in a moment for a tailored explanation.`
  );
}

function normalizeLessons(raw: unknown, fallbackContent?: string): CourseLesson[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return raw.map((item, index) => {
    if (typeof item === 'string') {
      const content =
        index === 0 && typeof fallbackContent === 'string'
          ? fallbackContent
          : `# ${item}\n\nThis lesson is part of your course. Ask the AI Tutor for a deeper explanation of **${item}**, or generate a fresh AI course on this topic.`;
      return { title: item, duration: '5 min', content };
    }
    const lesson = item as Record<string, unknown>;
    return {
      title: String(lesson.title ?? `Lesson ${index + 1}`),
      duration: lesson.duration ? String(lesson.duration) : '5 min',
      content: typeof lesson.content === 'string' ? lesson.content : '',
      url: typeof lesson.url === 'string' ? lesson.url : undefined,
    };
  });
}

function mapSavedCourse(raw: SavedCourseRecord, fallback?: Omit<CourseModule, 'progress' | 'isCompleted'>): CourseModule {
  const contentObj =
    raw?.content && typeof raw.content === 'object' ? raw.content : null;
  const legacyContent =
    typeof raw?.content === 'string'
      ? raw.content
      : typeof contentObj?.content === 'string'
        ? contentObj.content
        : undefined;
  const savedLessons = normalizeLessons(raw?.lessons, legacyContent);
  const fallbackLessons = fallback?.lessons ?? [];
  const lessons =
    savedLessons.length > 0
      ? savedLessons.every((lesson) => lesson.content) || !fallbackLessons.length
        ? savedLessons
        : fallbackLessons
      : fallbackLessons;
  const progress = Math.max(0, Math.min(100, Math.round(Number(raw?.progress) || 0)));
  const isCompleted = Boolean(raw?.isCompleted ?? raw?.completed ?? progress >= 100);
  return {
    id: raw?.id ? String(raw.id) : undefined,
    title: String(raw?.title ?? fallback?.title ?? 'Untitled course'),
    description: raw?.description ?? fallback?.description ?? '',
    icon: String(raw?.icon ?? fallback?.icon ?? 'BookOpen'),
    color: normalizeColor(raw?.color ?? fallback?.color),
    bg: normalizeBg(raw?.bg ?? fallback?.bg),
    category: String(raw?.category ?? fallback?.category ?? 'General'),
    lessons,
    progress,
    isCompleted,
    aiGenerated: Boolean(contentObj?.aiGenerated) || (!fallback && Boolean(raw?.title)),
    badge: typeof contentObj?.badge === 'string' ? contentObj.badge : undefined,
  };
}

function buildModules(saved: SavedCourseRecord[]): CourseModule[] {
  const defaultsByTitle = new Map(DEFAULT_COURSES.map((course) => [course.title, course]));
  const savedByTitle = new Map<string, SavedCourseRecord>();
  for (const course of saved) {
    if (course?.title) savedByTitle.set(String(course.title), course);
  }

  const userCourses: CourseModule[] = [];
  for (const course of saved) {
    const title = String(course?.title ?? '');
    if (!title || defaultsByTitle.has(title)) continue;
    userCourses.push(mapSavedCourse(course));
  }

  const defaultModules: CourseModule[] = DEFAULT_COURSES.map((course) => {
    const savedCourse = savedByTitle.get(course.title);
    const merged = savedCourse ? mapSavedCourse(savedCourse, course) : null;
    return (
      merged ?? {
        ...course,
        color: normalizeColor(course.color),
        bg: normalizeBg(course.bg),
        progress: 0,
        isCompleted: false,
      }
    );
  });

  // Newest AI-generated courses first, then the curated library.
  return [...userCourses.reverse(), ...defaultModules];
}

// ── Lesson Reader ──────────────────────────────────────────────────────────────
const LessonReader: React.FC<{ lesson: CourseLesson; onClose: () => void }> = ({
  lesson,
  onClose,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const total = scrollHeight - clientHeight;
    setProgress(total > 0 ? Math.min(100, Math.round((scrollTop / total) * 100)) : 100);
  };

  const wordCount = lesson.content ? lesson.content.split(/\s+/).filter(Boolean).length : 0;
  const readingMins = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div className="animate-fade-in fixed inset-0 z-[10000] flex flex-col overflow-hidden bg-surface-0 text-text-main">
      <div className="absolute left-0 top-0 z-10 h-[3px] w-full bg-primary/20">
        <div
          className="h-full bg-gradient-to-r from-primary to-secondary transition-transform duration-150 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mt-[3px] flex shrink-0 items-center justify-between border-b border-surface-3 bg-surface-0/95 px-4 py-4 backdrop-blur-xl sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="group flex items-center gap-2 text-text-secondary transition-colors hover:text-text-main"
        >
          <div className="rounded-xl bg-surface-2 p-2 transition-colors group-hover:bg-surface-3">
            <X size={18} />
          </div>
          <span className="hidden text-sm font-semibold sm:inline">Back to Course</span>
        </button>
        <div className="min-w-0 text-center">
          <h1 className="mx-auto max-w-[200px] truncate text-sm font-black text-text-main sm:max-w-md">
            {lesson.title}
          </h1>
          <div className="mt-0.5 flex items-center justify-center gap-2">
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              {readingMins} min read
            </p>
            <span className="text-text-dim">·</span>
            <p className="text-[11px] text-text-muted">{progress}% read</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-opacity hover:opacity-90 sm:px-5"
        >
          <CheckCircle size={14} /> Done
        </button>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="custom-scrollbar flex-1 overflow-y-auto"
      >
        <div className="mx-auto max-w-3xl px-6 py-12">
          <div className="mb-10 border-b border-surface-3 pb-8">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
              <BookOpen size={12} /> Lesson
            </div>
            <h1 className="mb-3 text-3xl font-black leading-tight tracking-tight text-text-main md:text-4xl">
              {lesson.title}
            </h1>
            <div className="flex items-center gap-4 text-sm text-text-muted">
              <span>{readingMins} min read</span>
              <span>·</span>
              <span>{wordCount} words</span>
            </div>
          </div>

          <article className="max-w-none space-y-1">
            <MarkdownRenderer
              content={lesson.content || '# ' + lesson.title}
              className="text-[17px] leading-[1.75]"
            />
          </article>

          <div className="mt-16 rounded-2xl border border-primary/20 bg-primary/5 p-6 text-center">
            <CheckCircle className="mx-auto mb-3 text-primary" size={28} />
            <p className="mb-1 font-bold text-text-main">You've finished this lesson!</p>
            <p className="mb-4 text-sm text-text-secondary">
              Head back to the course to track your progress.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-primary px-8 py-3 text-sm font-black text-primary-foreground shadow-lg shadow-primary/20 transition-opacity hover:opacity-90"
            >
              Back to Course →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Academy: React.FC = () => {
  const { toast } = useDialog();
  const [activeTab, setActiveTab] = useState<'courses' | 'tree'>('courses');
  const [courseTab, setCourseTab] = useState<'inprogress' | 'completed'>('inprogress');
  const [modules, setModules] = useState<CourseModule[]>(() =>
    DEFAULT_COURSES.map((course) => ({
      ...course,
      color: normalizeColor(course.color),
      bg: normalizeBg(course.bg),
      progress: 0,
      isCompleted: false,
    }))
  );
  const [loading, setLoading] = useState(true);

  // AI Tutor
  const [aiQuery, setAiQuery] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);

  // Course Generator
  const [courseTopic, setCourseTopic] = useState('');
  const [generatingCourse, setGeneratingCourse] = useState(false);

  // Reader / Course overlay
  const [selectedLesson, setSelectedLesson] = useState<CourseLesson | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<CourseModule | null>(null);
  const [markingComplete, setMarkingComplete] = useState(false);

  // Quiz
  const [quizStarted, setQuizStarted] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [score, setScore] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<AiQuizQuestion[]>([]);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.courses.list();
      setModules(buildModules(Array.isArray(res.courses) ? res.courses : []));
    } catch {
      // Offline — keep the curated local library.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  const handleAskAI = async (event: React.FormEvent) => {
    event.preventDefault();
    const question = aiQuery.trim();
    if (!question || loadingAi) return;
    setLoadingAi(true);
    setAiResponse('');
    try {
      const response = await aiClient.tutor(question, getByokKey());
      setAiResponse(response.reply || 'I could not generate an answer right now. Please try again.');
    } catch (err) {
      const offline =
        err instanceof ApiError &&
        (err.code === 'AI_NOT_CONFIGURED' || err.status === 503 || err.status === 502);
      if (offline) {
        setAiResponse(fallbackTutorAnswer(question));
        toast('AI tutor is offline — showing a curated answer.', 'info');
      } else {
        const message = err instanceof Error ? err.message : 'I could not reach the tutor.';
        toast(message, 'error');
      }
    } finally {
      setLoadingAi(false);
    }
  };

  const generateCourse = async (rawTopic: string) => {
    const targetTopic = rawTopic.trim();
    if (!targetTopic || generatingCourse) return;
    setGeneratingCourse(true);
    setActiveTab('courses');
    try {
      const response = await aiClient.generateCourse(targetTopic, 'beginner', getByokKey());
      const generated = response.course;
      const lessons = (generated.lessons ?? []).map((lesson, index) => ({
        title: lesson.title || `Lesson ${index + 1}`,
        duration: lesson.duration || '5 min',
        content: lesson.content || '',
      }));
      if (lessons.length === 0) {
        throw new Error('The course generator returned no lessons. Please try another topic.');
      }

      const existing = modules.find((m) => m.title === generated.title);
      const progress = existing?.progress ?? 0;
      const isCompleted = existing?.isCompleted ?? false;
      const coursePayload = {
        title: generated.title,
        description: generated.description,
        category: generated.category || 'AI Course',
        icon: generated.icon || 'BookOpen',
        color: normalizeColor(generated.color),
        bg: normalizeBg(generated.bg),
        lessons,
        progress,
        completed: isCompleted,
        content: { aiGenerated: response.aiGenerated, badge: response.badge },
      };

      let savedId: string | undefined;
      try {
        const saved = await api.courses.upsert(coursePayload);
        savedId = saved.course?.id ? String(saved.course.id) : undefined;
      } catch {
        toast('Course generated, but it could not be saved to your account.', 'info');
      }

      const newModule: CourseModule = {
        id: savedId,
        title: coursePayload.title,
        description: coursePayload.description,
        category: coursePayload.category,
        icon: coursePayload.icon,
        color: coursePayload.color,
        bg: coursePayload.bg,
        lessons,
        progress,
        isCompleted,
        aiGenerated: response.aiGenerated,
        badge: response.badge,
      };

      setModules((prev) => [
        newModule,
        ...prev.filter((m) => m.title !== newModule.title),
      ]);
      setCourseTopic('');
      setCourseTab(isCompleted ? 'completed' : 'inprogress');
      toast(
        response.aiGenerated
          ? `Generated "${newModule.title}" with AI`
          : `Added starter course "${newModule.title}"`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the course.', 'error');
    } finally {
      setGeneratingCourse(false);
    }
  };

  const handleGenerateCourse = (event: React.FormEvent) => {
    event.preventDefault();
    void generateCourse(courseTopic);
  };

  const handleNodeClick = (topic: string) => {
    const existing = modules.find((m) => m.title === topic);
    if (existing) {
      setActiveTab('courses');
      setSelectedCourse(existing);
    } else {
      void generateCourse(topic);
    }
  };

  const handleMarkAsComplete = async () => {
    if (!selectedCourse || markingComplete) return;
    setMarkingComplete(true);
    try {
      const updated: CourseModule = {
        ...selectedCourse,
        progress: 100,
        isCompleted: true,
      };
      const saved = await api.courses.upsert({
        title: updated.title,
        description: updated.description ?? '',
        category: updated.category ?? 'General',
        icon: updated.icon,
        color: updated.color,
        bg: updated.bg,
        lessons: updated.lessons,
        progress: 100,
        completed: true,
        content: {
          aiGenerated: Boolean(updated.aiGenerated),
          badge: updated.badge ?? null,
        },
      });
      if (saved.course?.id) updated.id = String(saved.course.id);
      setModules((prev) => prev.map((m) => (m.title === updated.title ? updated : m)));
      setSelectedCourse(updated);
      toast(`Completed "${updated.title}" 🎉`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not mark the course complete.', 'error');
    } finally {
      setMarkingComplete(false);
    }
  };

  const handleLessonClick = (lesson: CourseLesson) => {
    if (lesson.content) {
      setSelectedLesson(lesson);
      return;
    }
    if (lesson.url) {
      const href = safeUrl(lesson.url);
      if (href) {
        window.open(href, '_blank', 'noopener,noreferrer');
        return;
      }
    }
    toast('This lesson has no content yet. Try the AI Tutor for this topic.', 'info');
  };

  const startDailyQuiz = async () => {
    if (quizLoading) return;
    setQuizLoading(true);
    try {
      const response = await aiClient.generateQuiz(undefined, 5, getByokKey());
      const questions = (response.questions ?? []).filter(
        (q) => Array.isArray(q.options) && q.options.length >= 2
      );
      if (questions.length > 0) {
        setQuizQuestions(questions);
        setCurrentQuestion(0);
        setScore(0);
        setShowResults(false);
        setSelectedAnswer(null);
        setQuizStarted(true);
        toast(response.badge || 'Daily quiz ready', 'info');
      } else {
        toast('Could not generate a quiz right now. Please try again.', 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load the quiz.', 'error');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleAnswer = (index: number) => {
    if (selectedAnswer !== null) return;
    setSelectedAnswer(index);
    const isCorrect = index === quizQuestions[currentQuestion].correct;
    const nextScore = score + (isCorrect ? 1 : 0);

    window.setTimeout(() => {
      if (currentQuestion < quizQuestions.length - 1) {
        setScore(nextScore);
        setCurrentQuestion((c) => c + 1);
        setSelectedAnswer(null);
      } else {
        setScore(nextScore);
        setShowResults(true);
        toast(
          `Quiz complete — ${nextScore}/${quizQuestions.length}`,
          nextScore >= Math.ceil(quizQuestions.length * 0.6) ? 'success' : 'info'
        );
        try {
          const prev = Number(localStorage.getItem('rupeewise_quiz_keep') || 0);
          localStorage.setItem('rupeewise_quiz_keep', String(prev + nextScore));
        } catch {
          // ignore storage errors
        }
      }
    }, 1000);
  };

  const resetQuiz = () => {
    setQuizStarted(false);
    setCurrentQuestion(0);
    setScore(0);
    setShowResults(false);
    setSelectedAnswer(null);
    setQuizQuestions([]);
  };

  const filteredModules = modules.filter((module) =>
    courseTab === 'completed' ? module.isCompleted : !module.isCompleted
  );
  const completedTopics = modules.filter((m) => m.isCompleted).map((m) => m.title);

  return (
    <div className="animate-fade-in relative space-y-6 pb-10">
      <PageHeader
        icon={GraduationCap}
        title="RupeeWise Academy"
        subtitle="Master your money with structured paths, AI tutoring and adaptive quizzes."
        actions={
          <div
            role="tablist"
            aria-label="Academy view"
            className="segmented-tabs flex rounded-2xl border border-surface-3 bg-surface-1 p-1.5 backdrop-blur-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tree'}
              onClick={() => setActiveTab('tree')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors duration-200 ${
                activeTab === 'tree'
                  ? 'bg-primary text-primary-foreground shadow-xl shadow-primary/20'
                  : 'text-text-muted hover:bg-surface-2 hover:text-text-main'
              }`}
            >
              <Network size={14} /> Curriculum Tree
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'courses'}
              onClick={() => setActiveTab('courses')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors duration-200 ${
                activeTab === 'courses'
                  ? 'bg-primary text-primary-foreground shadow-xl shadow-primary/20'
                  : 'text-text-muted hover:bg-surface-2 hover:text-text-main'
              }`}
            >
              <BookOpen size={14} /> My Courses
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Main Content Area */}
        <div className="space-y-6 lg:col-span-2">
          {/* AI Course Generator */}
          <div className="glass-panel flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 p-4 shadow-lg shadow-primary/5">
            <Brain className="shrink-0 text-primary" size={24} />
            <form onSubmit={handleGenerateCourse} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                placeholder="Generate a full course on any topic (e.g. 'Bitcoin', 'Options')"
                aria-label="Course topic"
                className="min-w-0 flex-1 border-none bg-transparent text-sm text-text-main outline-none placeholder:text-text-muted"
                value={courseTopic}
                onChange={(event) => setCourseTopic(event.target.value)}
              />
              <button
                type="submit"
                disabled={generatingCourse || !courseTopic.trim()}
                className="flex shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {generatingCourse ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Plus size={16} />
                )}
                Create Course
              </button>
            </form>
          </div>

          {activeTab === 'tree' ? (
            <div className="space-y-4">
              <h2 className="mb-2 text-xl font-bold text-text-main">Finance Major Pathway</h2>
              <p className="mb-6 text-sm text-text-secondary">
                Click on any node to open its course, or automatically generate a tailored crash
                course on that topic using AI.
              </p>
              <FinancialTree onNodeClick={handleNodeClick} completedTopics={completedTopics} />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="mb-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <h2 className="text-xl font-bold text-text-main">Course Library</h2>
                <div className="flex rounded-xl border border-surface-3 bg-surface-1/50 p-1">
                  <button
                    type="button"
                    onClick={() => setCourseTab('inprogress')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-bold transition-colors ${
                      courseTab === 'inprogress'
                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                        : 'text-text-muted hover:bg-surface-2 hover:text-text-main'
                    }`}
                  >
                    In Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => setCourseTab('completed')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-bold transition-colors ${
                      courseTab === 'completed'
                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                        : 'text-text-muted hover:bg-surface-2 hover:text-text-main'
                    }`}
                  >
                    Completed
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {[0, 1, 2, 3].map((index) => (
                    <div key={index} className="glass-panel animate-pulse rounded-2xl p-6">
                      <div className="mb-4 h-12 w-12 rounded-xl bg-surface-2" />
                      <div className="mb-2 h-5 w-2/3 rounded bg-surface-2" />
                      <div className="mb-4 h-3 w-full rounded bg-surface-2" />
                      <div className="mb-2 h-3 w-4/5 rounded bg-surface-2" />
                      <div className="mb-2 h-3 w-3/4 rounded bg-surface-2" />
                      <div className="mt-4 h-9 w-full rounded-lg bg-surface-2" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {generatingCourse && (
                    <div className="glass-panel animate-fade-in flex min-h-[240px] flex-col items-center justify-center rounded-2xl border-primary/30 p-6 text-center">
                      <Loader2 className="mb-3 animate-spin text-primary" size={28} />
                      <p className="text-sm font-bold text-text-main">Designing your course…</p>
                      <p className="mt-1 text-xs text-text-muted">
                        Building lessons on "{courseTopic || 'your topic'}" with Indian context.
                      </p>
                    </div>
                  )}

                  {filteredModules.map((module) => (
                    <div
                      key={module.id ?? module.title}
                      onClick={() => setSelectedCourse(module)}
                      className={`glass-panel group animate-scale-in cursor-pointer rounded-2xl p-6 transition-[border-color,box-shadow] ${
                        module.isCompleted
                          ? 'border-transparent opacity-60 grayscale hover:border-surface-4 hover:grayscale-0'
                          : 'hover:border-primary/50'
                      }`}
                    >
                      <div className="mb-4 flex items-start justify-between gap-2">
                        <div
                          className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                            module.bg || 'bg-primary/10'
                          }`}
                        >
                          {renderIcon(module.icon, module.color || 'text-primary')}
                        </div>
                        <div className="flex items-center gap-2">
                          {module.aiGenerated && (
                            <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-primary">
                              AI
                            </span>
                          )}
                          {module.isCompleted && (
                            <CheckCircle size={18} className="text-success opacity-70" />
                          )}
                        </div>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="mb-2 text-lg font-bold text-text-main transition-colors group-hover:text-primary">
                          {module.title}
                        </h3>
                      </div>
                      {module.description && (
                        <p className="mb-4 line-clamp-2 text-xs text-text-secondary">
                          {module.description}
                        </p>
                      )}
                      <div className="pointer-events-none space-y-3">
                        {module.lessons.map((lesson, index) => (
                          <div
                            key={`${lesson.title}-${index}`}
                            className="flex items-center justify-between gap-2 text-sm text-text-secondary opacity-80"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <PlayCircle size={14} className="shrink-0" />
                              <span className="line-clamp-1">{lesson.title}</span>
                            </div>
                            <span className="shrink-0 whitespace-nowrap text-xs opacity-60">
                              {lesson.duration || '5 min'}
                            </span>
                          </div>
                        ))}
                      </div>
                      {!module.isCompleted && module.progress > 0 && (
                        <div className="mt-4">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, module.progress)}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[10px] text-text-muted">
                            {module.progress}% complete
                          </p>
                        </div>
                      )}
                      <button
                        type="button"
                        className="pointer-events-none mt-4 block w-full rounded-lg bg-surface-2 py-2 text-center text-sm font-semibold text-text-main transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
                      >
                        {module.isCompleted ? 'Review Course' : 'Start Learning'}
                      </button>
                    </div>
                  ))}

                  {!generatingCourse && filteredModules.length === 0 && (
                    <div className="col-span-full rounded-2xl border-2 border-dashed border-surface-3 py-12 text-center">
                      <BookOpen className="mx-auto mb-4 text-text-muted" size={32} />
                      <h3 className="text-lg font-bold text-text-main">No courses found</h3>
                      <p className="mt-2 text-sm text-text-muted">
                        {courseTab === 'completed'
                          ? "You haven't completed any courses yet. Keep learning!"
                          : 'You have no active courses. Generate one using AI!'}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Side Panel: AI + Quiz */}
        <div className="space-y-6">
          {/* Interactive Quiz Widget */}
          <div className="glass-panel relative flex min-h-[250px] flex-col justify-center overflow-hidden rounded-3xl p-6">
            <div className="pointer-events-none absolute -mr-10 -mt-10 right-0 top-0 h-32 w-32 rounded-full bg-accent/10 blur-2xl" />

            {!quizStarted ? (
              <>
                <div className="mb-4 flex items-center gap-2">
                  <Award className="text-accent" size={20} />
                  <h3 className="font-bold text-text-main">Daily AI Quiz</h3>
                </div>
                <p className="mb-6 text-sm text-text-secondary">
                  Challenge yourself with 5 dynamic, AI-generated finance questions tailored to the
                  Indian market.
                </p>
                <button
                  type="button"
                  onClick={() => void startDailyQuiz()}
                  disabled={quizLoading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 font-bold text-primary-foreground shadow-lg shadow-accent/20 transition-colors hover:opacity-90 disabled:opacity-70"
                >
                  {quizLoading ? <Loader2 className="animate-spin" size={18} /> : 'Start Challenge'}
                </button>
              </>
            ) : showResults ? (
              <div className="animate-fade-in text-center">
                <Award className="mx-auto mb-2 text-warning" size={48} />
                <h3 className="mb-2 text-xl font-bold text-text-main">Quiz Complete!</h3>
                <p className="mb-4 text-text-secondary">
                  You scored{' '}
                  <span className="text-xl font-bold text-primary">
                    {score}/{quizQuestions.length}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={resetQuiz}
                  className="rounded-xl bg-surface-2 px-6 py-2 text-text-main transition-colors hover:bg-surface-3"
                >
                  Done
                </button>
              </div>
            ) : (
              <div className="animate-fade-in w-full">
                <div className="mb-4 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-text-muted">
                  <span>
                    Q {currentQuestion + 1}/{quizQuestions.length}
                  </span>
                  <span>Score: {score}</span>
                </div>
                <p className="mb-6 text-sm font-medium leading-relaxed text-text-main">
                  {quizQuestions[currentQuestion]?.question}
                </p>
                <div className="space-y-3">
                  {quizQuestions[currentQuestion]?.options.map((option, idx) => {
                    const correct = quizQuestions[currentQuestion].correct;
                    let optionClass =
                      'border-surface-3/60 bg-surface-2/50 text-text-secondary hover:bg-surface-2';
                    if (selectedAnswer !== null) {
                      if (idx === correct) {
                        optionClass = 'border-success/50 bg-success/20 text-success';
                      } else if (selectedAnswer === idx) {
                        optionClass = 'border-error/50 bg-error/20 text-error';
                      } else {
                        optionClass = 'border-surface-3/40 bg-surface-2/30 text-text-muted';
                      }
                    }
                    return (
                      <button
                        key={`${option}-${idx}`}
                        type="button"
                        onClick={() => handleAnswer(idx)}
                        disabled={selectedAnswer !== null}
                        className={`w-full rounded-xl border p-3 text-left text-sm font-medium transition-colors ${optionClass}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{option}</span>
                          {selectedAnswer !== null && idx === correct && (
                            <CheckCircle size={16} className="shrink-0 text-success" />
                          )}
                          {selectedAnswer === idx && idx !== correct && (
                            <XCircle size={16} className="shrink-0 text-error" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {selectedAnswer !== null && quizQuestions[currentQuestion]?.explanation && (
                  <p className="animate-fade-in mt-3 rounded-xl border border-surface-3 bg-surface-1 p-3 text-xs leading-relaxed text-text-secondary">
                    {quizQuestions[currentQuestion].explanation}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* AI Tutor */}
          <div className="glass-panel rounded-3xl border-primary/20 bg-gradient-to-b from-surface-1 to-surface-1/50 p-6">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/30 bg-primary/20 text-primary">
                <Brain size={20} />
              </div>
              <div>
                <h3 className="font-bold text-text-main">AI Tutor</h3>
                <p className="text-xs text-text-secondary">Ask anything, get simple answers.</p>
              </div>
            </div>

            <form onSubmit={handleAskAI} className="mb-6">
              <div className="relative">
                <input
                  type="text"
                  value={aiQuery}
                  onChange={(event) => setAiQuery(event.target.value)}
                  placeholder="e.g. What is a PE ratio?"
                  aria-label="Ask the AI tutor"
                  className="w-full rounded-xl border border-surface-3 bg-surface-0 px-4 py-3 pr-10 text-sm text-text-main outline-none transition-colors focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={loadingAi || !aiQuery.trim()}
                  aria-label="Ask tutor"
                  className="absolute right-2 top-2 rounded-lg bg-primary p-1.5 text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </form>

            {loadingAi && (
              <div className="flex items-center justify-center py-8">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            )}

            {!loadingAi && aiResponse && (
              <div className="custom-scrollbar animate-fade-in max-h-72 overflow-y-auto rounded-xl border border-surface-3 bg-surface-2/50 p-4">
                <div className="text-sm leading-relaxed text-text-secondary">
                  <MarkdownRenderer content={aiResponse} />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAiQuery('');
                    setAiResponse('');
                  }}
                  className="mt-4 flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                >
                  <RefreshCw size={12} /> Clear Chat
                </button>
              </div>
            )}

            {!loadingAi && !aiResponse && (
              <div className="py-8 text-center text-text-muted">
                <HelpCircle size={32} className="mx-auto mb-2 opacity-20" />
                <p className="text-sm">Try asking: "How does SIP work?"</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Course Full-Screen Page */}
      {selectedCourse && !selectedLesson && (
        <div className="animate-fade-in fixed inset-0 z-[9999] flex flex-col overflow-hidden bg-surface-0 text-text-main">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-surface-3 bg-surface-0/95 px-4 py-4 backdrop-blur-xl sm:px-6">
            <button
              type="button"
              onClick={() => setSelectedCourse(null)}
              className="group flex items-center gap-2 text-text-secondary transition-colors hover:text-text-main"
            >
              <div className="rounded-xl bg-surface-2 p-2 transition-colors group-hover:bg-surface-3">
                <X size={18} />
              </div>
              <span className="hidden text-sm font-semibold sm:inline">Back to Academy</span>
            </button>
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  selectedCourse.bg || 'bg-primary/10'
                }`}
              >
                {renderIcon(selectedCourse.icon, selectedCourse.color || 'text-primary')}
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-black leading-tight text-text-main">
                  {selectedCourse.title}
                </h1>
                <p className="text-[11px] text-text-muted">
                  {selectedCourse.lessons?.length || 0} lessons
                </p>
              </div>
            </div>
            {selectedCourse.isCompleted ? (
              <div className="flex shrink-0 items-center gap-2 rounded-xl border border-success/20 bg-success/10 px-3 py-2 text-sm font-bold text-success sm:px-4">
                <CheckCircle size={15} /> <span className="hidden sm:inline">Completed</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleMarkAsComplete()}
                disabled={markingComplete}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-opacity hover:opacity-90 disabled:opacity-50 sm:px-5"
              >
                {markingComplete ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <CheckCircle size={14} />
                )}
                <span className="hidden sm:inline">Mark Complete</span>
              </button>
            )}
          </div>

          <div className="custom-scrollbar flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl px-6 py-10">
              {selectedCourse.description && (
                <p className="mb-10 rounded-2xl border border-surface-3 bg-surface-1/60 px-5 py-4 text-base leading-relaxed text-text-secondary">
                  {selectedCourse.description}
                </p>
              )}
              <h2 className="mb-4 text-xs font-black uppercase tracking-[0.2em] text-text-muted">
                Course Lessons
              </h2>
              <div className="space-y-3">
                {selectedCourse.lessons?.map((lesson, idx) => (
                  <button
                    key={`${lesson.title}-${idx}`}
                    type="button"
                    onClick={() => handleLessonClick(lesson)}
                    className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-surface-3 bg-surface-1/40 p-5 text-left transition-colors hover:border-primary/40 hover:bg-surface-2/60"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-sm font-black text-text-secondary transition-colors group-hover:bg-primary/20 group-hover:text-primary">
                        {idx + 1}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-text-main transition-colors">
                          {lesson.title}
                        </p>
                        <p className="mt-0.5 text-xs text-text-muted">
                          {lesson.duration || '5 min'} read
                        </p>
                      </div>
                    </div>
                    <PlayCircle
                      size={22}
                      className="shrink-0 text-text-muted transition-colors group-hover:text-primary"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lesson Full-Screen Page */}
      {selectedLesson && (
        <LessonReader lesson={selectedLesson} onClose={() => setSelectedLesson(null)} />
      )}
    </div>
  );
};

export default Academy;
