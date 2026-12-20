import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../services/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { cloudinaryService } from '../services/cloudinaryService';
import { Check, ChevronRight, ChevronLeft, Target, Briefcase, GraduationCap, Upload, User, Camera, Plus, X, Sparkles, Trophy, Rocket, TrendingUp, Shield, Palette, Key, ExternalLink } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const STEPS = [
    { label: 'Photo', icon: <Camera size={16} /> },
    { label: 'About', icon: <User size={16} /> },
    { label: 'Goals', icon: <Target size={16} /> },
    { label: 'Focus', icon: <Briefcase size={16} /> },
    { label: 'Level', icon: <Rocket size={16} /> },
    { label: 'Theme', icon: <Palette size={16} /> },
    { label: 'AI Setup', icon: <Sparkles size={16} /> },
];

const Onboarding: React.FC = () => {
    const { user, refreshProfile } = useAuth();
    const { theme, setTheme, themes } = useTheme();
    const navigate = useNavigate();
    const [step, setStep] = useState(0);
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [formData, setFormData] = useState({
        investmentGoal: '',
        experienceLevel: '',
        jobTitle: '',
        dream: '',
        goals: [] as string[],
        avatarUrl: ''
    });
    const [customGoal, setCustomGoal] = useState('');

    // React state for AI provider selection — fixes the localStorage reactivity bug
    const [selectedProvider, setSelectedProvider] = useState<'groq' | 'gemini'>(
        () => (localStorage.getItem('ai_provider') as 'groq' | 'gemini') || 'groq'
    );
    const [groqKey, setGroqKey] = useState(() => localStorage.getItem('groq_api_key') || '');
    const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
    const [alphaKey, setAlphaKey] = useState(() => localStorage.getItem('alphavantage_api_key') || '');

    const selectProvider = (provider: 'groq' | 'gemini') => {
        setSelectedProvider(provider);
        localStorage.setItem('ai_provider', provider);
    };

    const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setLoading(true);
            const url = await cloudinaryService.uploadImage(e.target.files[0]);
            if (url) {
                setFormData(prev => ({ ...prev, avatarUrl: url }));
            }
            setLoading(false);
        }
    };

    const addGoal = () => {
        if (customGoal && !formData.goals.includes(customGoal)) {
            setFormData(prev => ({ ...prev, goals: [...prev.goals, customGoal] }));
            setCustomGoal('');
        }
    };

    const removeGoal = (g: string) => {
        setFormData(prev => ({ ...prev, goals: prev.goals.filter(item => item !== g) }));
    };

    const togglePresetGoal = (goal: string) => {
        if (formData.goals.includes(goal)) {
            removeGoal(goal);
        } else {
            setFormData(prev => ({ ...prev, goals: [...prev.goals, goal] }));
        }
    };

    const goals = [
        { id: 'wealth', label: 'Wealth Creation', icon: <Target className="text-emerald-400" size={22} />, desc: 'Build long-term wealth through compounding.', iconObj: <TrendingUp size={24} className="text-emerald-400" /> },
        { id: 'retirement', label: 'Retirement Planning', icon: <Briefcase className="text-amber-400" size={22} />, desc: 'Secure a financially independent retirement.', iconObj: <Briefcase size={24} className="text-amber-400" /> },
        { id: 'tax', label: 'Tax Saving', icon: <Check className="text-yellow-400" size={22} />, desc: 'Optimize tax liabilities efficiently.', iconObj: <Shield size={24} className="text-yellow-400" /> },
    ];

    const experience = [
        { id: 'beginner', label: 'Beginner', desc: 'I am new to investing.', iconObj: <GraduationCap size={24} className="text-amber-500" />, accent: 'border-amber-500/30 bg-amber-500/5' },
        { id: 'intermediate', label: 'Intermediate', desc: 'I have some experience with stocks/MFs.', iconObj: <TrendingUp size={24} className="text-zinc-400" />, accent: 'border-zinc-400/30 bg-zinc-400/5' },
        { id: 'pro', label: 'Pro', desc: 'I actively trade and understand markets.', iconObj: <Trophy size={24} className="text-yellow-500" />, accent: 'border-yellow-500/30 bg-yellow-500/5' },
    ];

    const presetGoals = [
        { label: 'Buy a Home', value: 'Buy a Home' },
        { label: 'Buy a Car', value: 'Buy a Car' },
        { label: 'Travel Fund', value: 'Travel Fund' },
        { label: 'Emergency Fund', value: 'Emergency Fund' },
        { label: 'Education', value: 'Education' },
        { label: 'Wedding', value: 'Wedding' },
    ];

    const handleSubmit = async () => {
        setLoading(true);
        try {
            // Save API keys to localStorage
            if (groqKey) localStorage.setItem('groq_api_key', groqKey);
            if (geminiKey) localStorage.setItem('gemini_api_key', geminiKey);
            if (alphaKey) localStorage.setItem('alphavantage_api_key', alphaKey);

            // Removing manual session refresh as supabase-js auto-refreshes tokens before request.
            // If the upsert fails due to auth, it will throw a proper PostgrestError.
            const { error } = await supabase
                .from('profiles')
                .upsert({
                    id: user.id,
                    investment_goal: formData.investmentGoal,
                    experience_level: formData.experienceLevel,
                    job_title: formData.jobTitle,
                    dream: formData.dream,
                    goals: formData.goals,
                    avatar_url: formData.avatarUrl,
                    onboarding_completed: true,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'id' })
                .select();

            if (error) throw error;

            setSubmitted(true);
            await refreshProfile();
            setTimeout(() => navigate('/'), 1500);
        } catch (error) {
            console.error("Onboarding Error:", error);
            setLoading(false);
        }
    };

    const canProceed = () => {
        if (step === 3) return !!formData.investmentGoal;
        if (step === 4) return !!formData.experienceLevel;
        if (step === 5) return !!theme;
        if (step === 6) {
            if (selectedProvider === 'gemini') return !!geminiKey;
            return true;
        }
        return true;
    };

    return (
        <div className="min-h-screen flex items-center justify-center p-3 sm:p-4 relative overflow-hidden" style={{ background: 'var(--surface-0)' }}>
            {/* Background */}
            <div className="absolute top-[-10%] right-[-10%] w-[300px] sm:w-[500px] h-[300px] sm:h-[500px] bg-primary/15 rounded-full blur-[120px] animate-float pointer-events-none" />
            <div className="absolute bottom-[-10%] left-[-10%] w-[250px] sm:w-[400px] h-[250px] sm:h-[400px] bg-accent/10 rounded-full blur-[100px] animate-float-delayed pointer-events-none" />

            <div className="max-w-2xl w-full relative z-10">
                {/* Header */}
                <div className="text-center mb-5 sm:mb-8 animate-fade-in-down">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold mb-3 sm:mb-4">
                        <Sparkles size={12} /> Setting Up Your Account
                    </div>
                    <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white mb-1 sm:mb-2">Welcome to RupeeWise</h1>
                    <p className="text-zinc-400 text-sm">Let's personalize your financial journey.</p>
                </div>

                {/* ═══ Progress Bar with Labels — horizontally scrollable on mobile ═══ */}
                <div className="overflow-x-auto pb-2 mb-5 sm:mb-8 animate-fade-in -mx-3 px-3 sm:mx-0 sm:px-0">
                    <div className="flex items-center justify-center gap-1 min-w-[480px] sm:min-w-0 max-w-lg mx-auto">
                        {STEPS.map((s, i) => (
                            <React.Fragment key={i}>
                                <div className="flex flex-col items-center gap-1.5">
                                    <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-500 ${step > i
                                        ? 'bg-primary text-white shadow-lg shadow-primary/30'
                                        : step === i
                                            ? 'bg-primary/20 text-primary border-2 border-primary shadow-lg shadow-primary/20'
                                            : 'bg-zinc-800 text-zinc-500'
                                        }`}>
                                        {step > i ? <Check size={14} /> : s.icon}
                                    </div>
                                    <span className={`text-[9px] sm:text-[10px] font-semibold transition-colors whitespace-nowrap ${step >= i ? 'text-white' : 'text-zinc-600'}`}>
                                        {s.label}
                                    </span>
                                </div>
                                {i < STEPS.length - 1 && (
                                    <div className={`flex-1 h-0.5 rounded-full mx-1 transition-all duration-500 mt-[-18px] min-w-[20px] ${step > i ? 'bg-primary' : 'bg-zinc-800'}`} />
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                </div>

                {/* ═══ Card ═══ */}
                <div className="glass-panel p-5 sm:p-8 rounded-2xl sm:rounded-3xl animate-scale-in">

                    {/* ─── SUCCESS STATE ─── */}
                    {submitted && (
                        <div className="text-center py-10 sm:py-12 animate-scale-in">
                            <div className="flex justify-center mb-6">
                                <div className="w-20 h-20 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(34,197,94,0.3)]">
                                    <Check size={40} />
                                </div>
                            </div>
                            <h2 className="text-2xl font-extrabold text-white mb-2">You're All Set!</h2>
                            <p className="text-zinc-400">Redirecting to your dashboard...</p>
                            <div className="mt-8 flex justify-center space-x-2">
                                <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                        </div>
                    )}

                    {/* ─── STEP 0: Photo ─── */}
                    {!submitted && step === 0 && (
                        <div className="space-y-6 sm:space-y-8 text-center animate-fade-in-up">
                            <div>
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">Let's see that smile</h2>
                                <p className="text-zinc-400 text-sm">Upload a profile photo to personalize your experience.</p>
                            </div>

                            <div className="relative w-28 h-28 sm:w-32 sm:h-32 mx-auto group cursor-pointer">
                                <div className={`w-full h-full rounded-full overflow-hidden border-4 transition-all bg-surface-1 flex items-center justify-center ${formData.avatarUrl ? 'border-primary/50' : 'border-zinc-700 border-dashed group-hover:border-primary/50'
                                    }`}>
                                    {formData.avatarUrl ? (
                                        <img src={formData.avatarUrl} alt="Profile" className="w-full h-full object-cover" />
                                    ) : (
                                        <User size={48} className="text-zinc-600 group-hover:text-zinc-400 transition-colors" />
                                    )}
                                </div>
                                <label className="absolute bottom-0 right-0 p-2.5 bg-gradient-to-br from-primary to-secondary text-white rounded-full cursor-pointer hover:scale-110 transition-transform shadow-lg shadow-primary/30">
                                    <Camera size={18} />
                                    <input type="file" className="hidden" accept="image/*" onChange={handlePhotoUpload} />
                                </label>
                                {loading && (
                                    <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center">
                                        <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    </div>
                                )}
                                {formData.avatarUrl && !loading && (
                                    <div className="absolute -top-1 -right-1 w-7 h-7 bg-green-500 rounded-full flex items-center justify-center border-2 border-surface-0 animate-scale-in">
                                        <Check size={14} className="text-white" />
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ─── STEP 1: About You ─── */}
                    {!submitted && step === 1 && (
                        <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
                            <div className="text-center">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">Tell us about yourself</h2>
                                <p className="text-zinc-400 text-sm">This helps us personalize your experience.</p>
                            </div>
                            <div className="space-y-4 sm:space-y-5">
                                <div>
                                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider block mb-2">Job Title / Profession</label>
                                    <input
                                        type="text"
                                        value={formData.jobTitle}
                                        onChange={(e) => setFormData({ ...formData, jobTitle: e.target.value })}
                                        className="neumorph-input !pl-4"
                                        placeholder="e.g. Software Engineer, Designer, Founder"
                                    />
                                </div>
                                <div>
                                    <div className="flex justify-between items-center mb-2">
                                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">My Big Dream</label>
                                        <span className="text-xs text-zinc-600">{formData.dream.length}/200</span>
                                    </div>
                                    <textarea
                                        value={formData.dream}
                                        onChange={(e) => setFormData({ ...formData, dream: e.target.value.slice(0, 200) })}
                                        className="neumorph-input !pl-4 h-24 resize-none pt-4"
                                        placeholder="Buy a beach house in Goa, retire by 45, travel the world..."
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ─── STEP 2: Specific Goals ─── */}
                    {!submitted && step === 2 && (
                        <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
                            <div className="text-center">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">What are your goals?</h2>
                                <p className="text-zinc-400 text-sm">Pick presets or add custom goals.</p>
                            </div>

                            <div className="flex flex-wrap gap-2 justify-center">
                                {presetGoals.map((pg) => (
                                    <button
                                        key={pg.value}
                                        onClick={() => togglePresetGoal(pg.value)}
                                        className={`px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${formData.goals.includes(pg.value)
                                            ? 'bg-primary/20 text-primary border border-primary/30 shadow-sm shadow-primary/10'
                                            : 'bg-surface-2 text-zinc-400 border border-transparent hover:border-zinc-600 hover:text-white'
                                            }`}
                                    >
                                        {pg.label}
                                    </button>
                                ))}
                            </div>

                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={customGoal}
                                    onChange={(e) => setCustomGoal(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && addGoal()}
                                    className="neumorph-input !pl-4 flex-1"
                                    placeholder="Add a custom goal..."
                                />
                                <button onClick={addGoal} className="p-3 bg-surface-2 text-zinc-400 rounded-xl hover:bg-primary hover:text-white transition-all">
                                    <Plus size={20} />
                                </button>
                            </div>

                            {formData.goals.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                    {formData.goals.map((g, i) => (
                                        <span key={i} className="px-3 py-1.5 bg-primary/15 text-primary border border-primary/20 rounded-lg text-sm font-semibold flex items-center gap-2 animate-scale-in">
                                            {g}
                                            <button onClick={() => removeGoal(g)} className="hover:text-white transition-colors"><X size={14} /></button>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ─── STEP 3: Primary Goal ─── */}
                    {!submitted && step === 3 && (
                        <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
                            <div className="text-center">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">What's your primary focus?</h2>
                            </div>
                            <div className="grid gap-3 sm:gap-4">
                                {goals.map((goal) => (
                                    <button
                                        key={goal.id}
                                        onClick={() => setFormData({ ...formData, investmentGoal: goal.id })}
                                        className={`p-4 sm:p-5 rounded-2xl border flex items-center gap-3 sm:gap-4 transition-all text-left group ${formData.investmentGoal === goal.id
                                            ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                                            : 'border-zinc-800 bg-surface-1 hover:border-zinc-600'
                                            }`}
                                    >
                                        <div className="shrink-0">{goal.iconObj}</div>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-bold text-white text-sm sm:text-base">{goal.label}</h3>
                                            <p className="text-xs sm:text-sm text-zinc-400 mt-0.5 truncate">{goal.desc}</p>
                                        </div>
                                        <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${formData.investmentGoal === goal.id
                                            ? 'border-primary bg-primary'
                                            : 'border-zinc-600'
                                            }`}>
                                            {formData.investmentGoal === goal.id && <Check size={14} className="text-white animate-scale-in" />}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ─── STEP 4: Experience ─── */}
                    {!submitted && step === 4 && (
                        <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
                            <div className="text-center">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">What's your experience level?</h2>
                            </div>
                            <div className="grid gap-3 sm:gap-4">
                                {experience.map((exp) => (
                                    <button
                                        key={exp.id}
                                        onClick={() => setFormData({ ...formData, experienceLevel: exp.id })}
                                        className={`p-4 sm:p-5 rounded-2xl border text-left transition-all ${formData.experienceLevel === exp.id
                                            ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                                            : `${exp.accent} hover:border-zinc-500`
                                            }`}
                                    >
                                        <div className="flex items-center gap-3 sm:gap-4">
                                            <div className="shrink-0">{exp.iconObj}</div>
                                            <div className="flex-1 min-w-0">
                                                <h3 className="font-bold text-white text-base sm:text-lg">{exp.label}</h3>
                                                <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">{exp.desc}</p>
                                            </div>
                                            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${formData.experienceLevel === exp.id
                                                ? 'border-primary bg-primary'
                                                : 'border-zinc-600'
                                                }`}>
                                                {formData.experienceLevel === exp.id && <Check size={14} className="text-white animate-scale-in" />}
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ─── STEP 5: Theme ─── */}
                    {!submitted && step === 5 && (
                        <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
                            <div className="text-center">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">Choose your vibe</h2>
                                <p className="text-zinc-400 text-sm">Select a theme for your dashboard. You can change this later.</p>
                            </div>
                            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                                {themes.map((t) => (
                                    <button
                                        key={t.id}
                                        onClick={() => setTheme(t.id)}
                                        className={`p-3 sm:p-4 rounded-2xl border text-left transition-all ${theme === t.id
                                            ? 'border-primary shadow-lg shadow-primary/20 scale-105 my-1'
                                            : 'border-zinc-800 bg-surface-1 hover:border-zinc-600'
                                            }`}
                                        style={{
                                            backgroundColor: t.id === theme ? t.colors['--surface-1'] : undefined,
                                            color: t.id === theme ? t.colors['--text-main'] : undefined
                                        }}
                                    >
                                        <div className="flex justify-between items-center mb-2">
                                            <h3 className="font-bold text-sm sm:text-base">{t.name}</h3>
                                            {theme === t.id && <Check size={16} className={t.isLight ? 'text-primary' : 'text-white'} />}
                                        </div>
                                        <div className="flex gap-1.5 sm:gap-2">
                                            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full shadow-sm" style={{ backgroundColor: t.colors['--surface-0'] }}></div>
                                            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full shadow-sm" style={{ backgroundColor: t.colors['--primary'] }}></div>
                                            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full shadow-sm" style={{ backgroundColor: t.colors['--accent'] }}></div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ─── STEP 6: AI Setup (FIXED with React state) ─── */}
                    {!submitted && step === 6 && (
                        <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
                            <div className="text-center">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-2">Connect Your AI Brain</h2>
                                <p className="text-zinc-400 text-sm">RupeeWise uses AI for coaching, tax advice, and simulations.</p>
                            </div>

                            {/* Info Banner */}
                            <div className="p-3 sm:p-4 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-200 text-xs sm:text-sm leading-relaxed flex items-start gap-3">
                                <Key size={18} className="shrink-0 mt-0.5 text-blue-400" />
                                <div>
                                    <strong>How to get a free API key:</strong> Visit the provider's console below, sign in with Google, and copy your API key. It's free and takes 30 seconds.
                                </div>
                            </div>

                            <div className="grid gap-3 sm:gap-4">
                                {/* Groq Option */}
                                <div
                                    onClick={() => selectProvider('groq')}
                                    className={`p-4 sm:p-5 rounded-2xl border text-left transition-all relative overflow-hidden cursor-pointer ${selectedProvider === 'groq'
                                        ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                                        : 'border-zinc-800 bg-surface-1 hover:border-zinc-500'
                                        }`}
                                >
                                    {selectedProvider === 'groq' && (
                                        <div className="absolute top-0 right-0 w-16 h-16 bg-primary/20 blur-xl rounded-full" />
                                    )}
                                    <div className="flex items-center justify-between mb-2 relative z-10">
                                        <h3 className="font-bold text-white text-base sm:text-lg">Groq (Recommended)</h3>
                                        <div className="px-2 py-0.5 bg-emerald-500/20 text-emerald-400 text-[10px] sm:text-xs font-bold rounded-md">Free & Fast</div>
                                    </div>
                                    <p className="text-xs sm:text-sm text-zinc-400 relative z-10">Blazing fast inference. Get your free key from the Groq Console.</p>

                                    {selectedProvider === 'groq' && (
                                        <div className="w-full relative z-10 mt-3 space-y-3" onClick={(e) => e.stopPropagation()}>
                                            <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 bg-emerald-500/20 text-emerald-400 rounded-lg text-xs sm:text-sm font-bold hover:bg-emerald-500/30 transition-colors">
                                                <ExternalLink size={14} /> Open Groq Console
                                            </a>
                                            <input
                                                type="text"
                                                placeholder="Paste your Groq API Key (optional)"
                                                value={groqKey}
                                                onChange={(e) => {
                                                    setGroqKey(e.target.value);
                                                    localStorage.setItem('groq_api_key', e.target.value);
                                                }}
                                                className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white text-sm focus:border-primary outline-none placeholder-zinc-500"
                                            />
                                            <p className="text-[10px] sm:text-xs text-zinc-500">If left empty, the app will use the default Groq key.</p>
                                        </div>
                                    )}
                                </div>

                                {/* Gemini Option */}
                                <div
                                    onClick={() => selectProvider('gemini')}
                                    className={`p-4 sm:p-5 rounded-2xl border text-left transition-all relative overflow-hidden cursor-pointer ${selectedProvider === 'gemini'
                                        ? 'border-blue-500 bg-blue-500/10 shadow-lg shadow-blue-500/10'
                                        : 'border-zinc-800 bg-surface-1 hover:border-zinc-500'
                                        }`}
                                >
                                    <div className="flex items-center justify-between relative z-10 w-full mb-2">
                                        <h3 className="font-bold text-white text-base sm:text-lg">Google Gemini</h3>
                                        <div className="px-2 py-0.5 bg-zinc-800 text-zinc-300 text-[10px] sm:text-xs font-bold rounded-md">Bring Your Key</div>
                                    </div>
                                    <p className="text-xs sm:text-sm text-zinc-400 relative z-10">Use Google's powerful Gemini models. Free API key from AI Studio.</p>

                                    {selectedProvider === 'gemini' && (
                                        <div className="w-full relative z-10 mt-3 space-y-3 animate-fade-in" onClick={(e) => e.stopPropagation()}>
                                            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 bg-blue-500/20 text-blue-400 rounded-lg text-xs sm:text-sm font-bold hover:bg-blue-500/30 transition-colors">
                                                <ExternalLink size={14} /> Open Google AI Studio
                                            </a>
                                            <input
                                                type="text"
                                                placeholder="Paste your Gemini API Key"
                                                value={geminiKey}
                                                onChange={(e) => {
                                                    setGeminiKey(e.target.value);
                                                    localStorage.setItem('gemini_api_key', e.target.value);
                                                }}
                                                className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white text-sm focus:border-blue-500 outline-none placeholder-zinc-500"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Market Data Section */}
                            <div className="p-4 sm:p-5 rounded-2xl border border-zinc-800 bg-surface-1 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="font-bold text-white text-sm sm:text-lg">📊 Indian Stock Data</h3>
                                    <div className="px-2 py-0.5 bg-orange-500/20 text-orange-400 text-[10px] font-bold rounded-md">Optional</div>
                                </div>
                                <p className="text-xs sm:text-sm text-zinc-400">For Indian BSE stocks in the simulator, add a free Alpha Vantage key.</p>
                                <a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 bg-orange-500/20 text-orange-400 rounded-lg text-xs sm:text-sm font-bold hover:bg-orange-500/30 transition-colors">
                                    <ExternalLink size={14} /> Get Free Key
                                </a>
                                <input
                                    type="text"
                                    placeholder="Paste Alpha Vantage API Key"
                                    value={alphaKey}
                                    onChange={(e) => {
                                        setAlphaKey(e.target.value);
                                        localStorage.setItem('alphavantage_api_key', e.target.value);
                                    }}
                                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white text-sm focus:border-orange-500 outline-none placeholder-zinc-500"
                                />
                            </div>
                        </div>
                    )}

                    {/* ═══ Navigation Buttons ═══ */}
                    {!submitted && (
                        <div className="flex gap-3 mt-6 sm:mt-8">
                            {step > 0 && (
                                <button
                                    onClick={() => setStep(step - 1)}
                                    className="px-4 sm:px-5 py-3 sm:py-3.5 bg-surface-2 text-white font-semibold rounded-xl hover:bg-surface-3 transition-all flex items-center gap-2 text-sm"
                                >
                                    <ChevronLeft size={18} /> Back
                                </button>
                            )}
                            {step < 6 ? (
                                <button
                                    onClick={() => setStep(step + 1)}
                                    disabled={!canProceed()}
                                    className="flex-1 py-3 sm:py-3.5 bg-gradient-to-r from-primary to-secondary text-white font-bold rounded-xl hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 shadow-lg shadow-primary/20 text-sm sm:text-base"
                                >
                                    {step === 0 ? (formData.avatarUrl ? 'Looking Good!' : 'Skip for Now') : 'Continue'} <ChevronRight size={18} />
                                </button>
                            ) : (
                                <button
                                    onClick={handleSubmit}
                                    disabled={!canProceed() || loading}
                                    className="flex-1 py-3 sm:py-3.5 bg-gradient-to-r from-primary to-secondary text-white font-bold rounded-xl hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 shadow-lg shadow-primary/20 text-sm sm:text-base"
                                >
                                    {loading ? (
                                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                        <>Launch My Dashboard <Rocket size={18} /></>
                                    )}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Onboarding;
