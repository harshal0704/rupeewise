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
import { DEFAULT_COURSES, type CourseLesson, type CourseModule } from './academy/defaultCourses';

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
