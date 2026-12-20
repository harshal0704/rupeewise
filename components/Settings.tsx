import React, { useState } from 'react';
import { User, Settings as SettingsIcon, Database, Trash2, LogOut, Check, X, AlertTriangle, Download, RefreshCw, ChevronDown, Palette, Bell, Shield, Globe, HelpCircle, ChevronRight, Moon, Sun, Monitor } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../services/supabaseClient';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext';
import { useTheme } from '../context/ThemeContext';

type SettingsSection = 'appearance' | 'ai' | 'notifications' | 'market' | 'security' | 'data' | 'about';

const GROQ_MODELS = [
  { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B', description: 'Best for complex analysis', speed: 'Fast', context: '32K' },
  { id: 'llama-3.2-11b-vision-preview', name: 'Llama 3.2 Vision', description: 'Document & image parsing', speed: 'Fast', context: '32K' },
  { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B', description: 'Balanced performance', speed: 'Fast', context: '32K' },
];

const GEMINI_MODELS = [
  { id: 'gemini-2.0-flash-lite-preview-02-05', name: 'Gemini 2.0 Flash Lite', description: 'Fastest responses, daily tasks', speed: 'Fastest', context: '32K' },
  { id: 'gemini-2.0-flash-preview-02-05', name: 'Gemini 2.0 Flash', description: 'Standard tasks & chat', speed: 'Fast', context: '1M' },
  { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash', description: 'Long documents & context', speed: 'Fast', context: '1M' },
  { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro', description: 'Complex reasoning & analysis', speed: 'Medium', context: '2M' },
];

const Settings: React.FC = () => {
    const { user, profile, logout } = useAuth();
    const navigate = useNavigate();
    const { addNotification } = useNotifications();
    const { theme, setTheme, themes } = useTheme();

    const [activeSection, setActiveSection] = useState<SettingsSection>('appearance');
    const [loading, setLoading] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [geminiModel, setGeminiModel] = useState(() => localStorage.getItem('gemini_model') || 'gemini-2.0-flash-lite-preview-02-05');

    const [preferences, setPreferences] = useState({
        currency: 'INR',
        language: 'en',
        fontSize: 'medium',
        animations: true,
        priceAlerts: true,
        dailySummary: false,
        soundEffects: true,
        preferredExchange: 'NSE',
        refreshInterval: 30,
    });

    const settingsNav = [
        { id: 'appearance' as const, icon: Palette, label: 'Appearance', description: 'Theme, colors, display' },
        { id: 'ai' as const, icon: Database, label: 'AI Configuration', description: 'Model, provider, API keys' },
        { id: 'notifications' as const, icon: Bell, label: 'Notifications', description: 'Alerts, sounds, updates' },
        { id: 'market' as const, icon: Globe, label: 'Market Settings', description: 'Exchange, data preferences' },
        { id: 'security' as const, icon: Shield, label: 'Security', description: 'Privacy, data management' },
        { id: 'about' as const, icon: HelpCircle, label: 'About', description: 'Version, support, docs' },
    ];

    const handleExportData = async () => {
        if (!user) return;
        setLoading(true);
        try {
            const [txs, portfolio, watchlist] = await Promise.all([
                supabase.from('transactions').select('*').eq('user_id', user.id),
                supabase.from('portfolio_holdings').select('*').eq('user_id', user.id),
                supabase.from('watchlist').select('*').eq('user_id', user.id)
            ]);

            const data = {
                profile,
                transactions: txs.data,
                portfolio: portfolio.data,
                watchlist: watchlist.data,
                exported_at: new Date().toISOString()
            };

            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `rupeewise_data_${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            addNotification("Data Exported", "Your data has been successfully downloaded.", "success");
        } catch (error) {
            console.error("Export failed:", error);
            addNotification("Export Failed", "Could not export data.", "error");
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteAccount = async () => {
        if (!user) return;
        setLoading(true);
        try {
            await Promise.all([
                supabase.from('transactions').delete().eq('user_id', user.id),
                supabase.from('portfolio_holdings').delete().eq('user_id', user.id),
                supabase.from('watchlist').delete().eq('user_id', user.id),
                supabase.from('user_profiles').delete().eq('id', user.id)
            ]);

            addNotification("Account Deleted", "All your data has been permanently removed.", "warning");
            await logout();
            navigate('/login');
        } catch (error) {
            console.error("Delete failed:", error);
            addNotification("Delete Failed", "Could not delete account data. Please contact support.", "error");
        } finally {
            setLoading(false);
        }
    };

    const renderSection = () => {
        switch (activeSection) {
            case 'appearance':
                return (
                    <div className="space-y-8">
                        <div>
                            <h3 className="text-xl font-bold text-text-main mb-4">Color Themes</h3>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                                {themes.map((t) => (
                                    <button
                                        key={t.id}
                                        onClick={() => setTheme(t.id)}
                                        className={`p-4 rounded-2xl border transition-all duration-300 ${theme === t.id ? 'border-primary ring-2 ring-primary/30 bg-surface-2' : 'border-surface-3 hover:border-primary/40 bg-surface-1'}`}
                                    >
                                        <div className="flex w-full h-12 rounded-xl overflow-hidden shadow-inner border border-surface-3 mb-3">
                                            <div className="flex-1" style={{ backgroundColor: t.colors['--surface-0'] }}></div>
                                            <div className="flex-1" style={{ backgroundColor: t.colors['--surface-1'] }}></div>
                                            <div className="flex-1" style={{ backgroundColor: t.colors['--primary'] }}></div>
                                            <div className="flex-1" style={{ backgroundColor: t.colors['--secondary'] }}></div>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-sm font-semibold text-text-main">{t.name}</span>
                                            {theme === t.id && <Check size={16} className="text-primary" />}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-3">Base Currency</label>
                                <select
                                    value={preferences.currency}
                                    onChange={(e) => setPreferences({ ...preferences, currency: e.target.value })}
                                    className="w-full bg-surface-1 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary outline-none"
                                >
                                    <option value="INR">INR (₹) - Indian Rupee</option>
                                    <option value="USD">USD ($) - US Dollar</option>
                                    <option value="EUR">EUR (€) - Euro</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-3">Language</label>
                                <select
                                    value={preferences.language}
                                    onChange={(e) => setPreferences({ ...preferences, language: e.target.value })}
                                    className="w-full bg-surface-1 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary outline-none"
                                >
                                    <option value="en">English</option>
                                    <option value="hi">Hindi (हिन्दी)</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-text-secondary mb-3">Display Mode</label>
                            <div className="grid grid-cols-3 gap-3">
                                {[
                                    { id: 'dark', icon: Moon, label: 'Dark' },
                                    { id: 'light', icon: Sun, label: 'Light' },
                                    { id: 'system', icon: Monitor, label: 'System' },
                                ].map(mode => (
                                    <button
                                        key={mode.id}
                                        onClick={() => setTheme(mode.id === 'dark' ? 'obsidian' : mode.id === 'light' ? 'alabaster' : theme)}
                                        className={`p-4 rounded-xl border transition-all flex flex-col items-center gap-2 ${preferences.fontSize === mode.id ? 'border-primary bg-primary/10 text-primary' : 'border-surface-3 hover:border-primary/40'}`}
                                    >
                                        <mode.icon size={24} />
                                        <span className="text-sm font-medium">{mode.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center justify-between p-4 bg-surface-1 rounded-xl border border-surface-3">
                            <div>
                                <h4 className="font-semibold text-text-main">Animations</h4>
                                <p className="text-xs text-text-muted">Enable smooth transitions and effects</p>
                            </div>
                            <button
                                onClick={() => setPreferences({ ...preferences, animations: !preferences.animations })}
                                className={`w-12 h-7 rounded-full transition-colors relative ${preferences.animations ? 'bg-primary' : 'bg-surface-3'}`}
                            >
                                <div className={`w-5 h-5 rounded-full bg-white absolute top-1 transition-transform ${preferences.animations ? 'translate-x-6' : 'translate-x-1'}`} />
                            </button>
                        </div>
                    </div>
                );

            case 'ai':
                return (
                    <div className="space-y-8">
                        <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                            <h4 className="font-bold text-text-main mb-4 flex items-center gap-2">
                                <Database size={18} className="text-secondary" /> Execution Provider
                            </h4>
                            <div className="grid grid-cols-2 gap-4">
                                <button
                                    onClick={() => {
                                        localStorage.setItem('ai_provider', 'groq');
                                        if (geminiModel.includes('gemini')) setGeminiModel('llama-3.3-70b-versatile');
                                        window.dispatchEvent(new Event('storage'));
                                    }}
                                    className={`p-4 rounded-xl border transition-all text-left ${localStorage.getItem('ai_provider') === 'groq' ? 'border-primary bg-primary/10' : 'border-surface-3 hover:border-primary/40'}`}
                                >
                                    <div className="font-bold text-text-main mb-1">Groq Cloud</div>
                                    <div className="text-xs text-text-muted">Blazing fast Llama-3 models</div>
                                    <div className="mt-2 px-2 py-1 bg-emerald-500/20 text-emerald-400 text-xs rounded-md inline-block">Free Tier Available</div>
                                </button>
                                <button
                                    onClick={() => {
                                        localStorage.setItem('ai_provider', 'gemini');
                                        if (geminiModel.includes('llama')) setGeminiModel('gemini-2.0-flash-lite-preview-02-05');
                                        window.dispatchEvent(new Event('storage'));
                                    }}
                                    className={`p-4 rounded-xl border transition-all text-left ${localStorage.getItem('ai_provider') === 'gemini' ? 'border-secondary bg-secondary/10' : 'border-surface-3 hover:border-secondary/40'}`}
                                >
                                    <div className="font-bold text-text-main mb-1">Google Gemini</div>
                                    <div className="text-xs text-text-muted">Multimodal AI powerhouse</div>
                                    <div className="mt-2 px-2 py-1 bg-amber-500/20 text-amber-400 text-xs rounded-md inline-block">Requires API Key</div>
                                </button>
                            </div>
                        </div>

                        {localStorage.getItem('ai_provider') === 'gemini' && (
                            <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                                <h4 className="font-bold text-text-main mb-4">Google API Key</h4>
                                <div className="flex flex-col sm:flex-row gap-3">
                                    <input
                                        type="password"
                                        placeholder="Enter your API key..."
                                        defaultValue={localStorage.getItem('gemini_api_key') || ''}
                                        onChange={(e) => localStorage.setItem('gemini_api_key', e.target.value)}
                                        className="flex-1 bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary outline-none"
                                    />
                                    <button
                                        onClick={() => addNotification("Key Saved", "API key secured locally.", "success")}
                                        className="px-6 py-3 bg-secondary hover:bg-secondary/90 text-surface-0 rounded-xl font-bold transition-all"
                                    >
                                        Save
                                    </button>
                                </div>
                            </div>
                        )}

                        {localStorage.getItem('ai_provider') === 'groq' && (
                            <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                                <h4 className="font-bold text-text-main mb-4">Groq API Key</h4>
                                <div className="flex flex-col sm:flex-row gap-3">
                                    <input
                                        type="password"
                                        placeholder="gsk_..."
                                        defaultValue={localStorage.getItem('groq_api_key') || ''}
                                        onChange={(e) => localStorage.setItem('groq_api_key', e.target.value)}
                                        className="flex-1 bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary outline-none"
                                    />
                                    <button
                                        onClick={() => addNotification("Key Saved", "API key secured locally.", "success")}
                                        className="px-6 py-3 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold transition-all"
                                    >
                                        Save
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                            <h4 className="font-bold text-text-main mb-4">Model Selection</h4>
                            <div className="space-y-3">
                                {(localStorage.getItem('ai_provider') === 'groq' ? GROQ_MODELS : GEMINI_MODELS).map(model => (
                                    <button
                                        key={model.id}
                                        onClick={() => {
                                            setGeminiModel(model.id);
                                            localStorage.setItem('gemini_model', model.id);
                                        }}
                                        className={`w-full p-4 rounded-xl border transition-all text-left ${geminiModel === model.id ? 'border-primary bg-primary/10' : 'border-surface-3 hover:border-primary/40'}`}
                                    >
                                        <div className="flex justify-between items-start mb-2">
                                            <div className="font-bold text-text-main">{model.name}</div>
                                            {geminiModel === model.id && <Check size={18} className="text-primary" />}
                                        </div>
                                        <div className="text-sm text-text-secondary mb-2">{model.description}</div>
                                        <div className="flex gap-2">
                                            <span className={`px-2 py-1 rounded-md text-xs font-medium ${model.speed === 'Fastest' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-primary/20 text-primary'}`}>
                                                ⚡ {model.speed}
                                            </span>
                                            <span className="px-2 py-1 rounded-md text-xs bg-surface-3 text-text-muted">
                                                📄 {model.context}
                                            </span>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                );

            case 'notifications':
                return (
                    <div className="space-y-4">
                        {[
                            { key: 'priceAlerts', label: 'Price Alerts', desc: 'Get notified when prices hit your targets' },
                            { key: 'dailySummary', label: 'Daily Summary', desc: 'Receive daily portfolio summary via email' },
                            { key: 'soundEffects', label: 'Sound Effects', desc: 'Enable notification sounds' },
                        ].map(item => (
                            <div key={item.key} className="flex items-center justify-between p-4 bg-surface-1 rounded-xl border border-surface-3">
                                <div>
                                    <h4 className="font-semibold text-text-main">{item.label}</h4>
                                    <p className="text-xs text-text-muted">{item.desc}</p>
                                </div>
                                <button
                                    onClick={() => setPreferences({ ...preferences, [item.key]: !preferences[item.key as keyof typeof preferences] })}
                                    className={`w-12 h-7 rounded-full transition-colors relative ${preferences[item.key as keyof typeof preferences] ? 'bg-primary' : 'bg-surface-3'}`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-white absolute top-1 transition-transform ${preferences[item.key as keyof typeof preferences] ? 'translate-x-6' : 'translate-x-1'}`} />
                                </button>
                            </div>
                        ))}
                    </div>
                );

            case 'market':
                return (
                    <div className="space-y-6">
                        <div>
                            <label className="block text-sm font-medium text-text-secondary mb-3">Preferred Exchange</label>
                            <div className="grid grid-cols-2 gap-3">
                                {['NSE', 'BSE'].map(exchange => (
                                    <button
                                        key={exchange}
                                        onClick={() => setPreferences({ ...preferences, preferredExchange: exchange })}
                                        className={`p-4 rounded-xl border transition-all ${preferences.preferredExchange === exchange ? 'border-primary bg-primary/10' : 'border-surface-3 hover:border-primary/40'}`}
                                    >
                                        <div className="font-bold text-text-main">{exchange}</div>
                                        <div className="text-xs text-text-muted">{exchange === 'NSE' ? 'National Stock Exchange' : 'Bombay Stock Exchange'}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-text-secondary mb-3">Data Refresh Interval</label>
                            <select
                                value={preferences.refreshInterval}
                                onChange={(e) => setPreferences({ ...preferences, refreshInterval: parseInt(e.target.value) })}
                                className="w-full bg-surface-1 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary outline-none"
                            >
                                <option value={15}>15 seconds</option>
                                <option value={30}>30 seconds</option>
                                <option value={60}>1 minute</option>
                                <option value={300}>5 minutes</option>
                            </select>
                        </div>
                    </div>
                );

            case 'security':
                return (
                    <div className="space-y-6">
                        <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                            <h4 className="font-bold text-text-main mb-4">Data Export</h4>
                            <p className="text-sm text-text-secondary mb-4">Download all your data in JSON format for backup or transfer.</p>
                            <button
                                onClick={handleExportData}
                                disabled={loading}
                                className="px-6 py-3 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold transition-all flex items-center gap-2"
                            >
                                <Download size={18} /> Export All Data
                            </button>
                        </div>

                        <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                            <h4 className="font-bold text-text-main mb-4">Cache Management</h4>
                            <p className="text-sm text-text-secondary mb-4">Clear temporary data to free up storage.</p>
                            <button
                                onClick={() => {
                                    localStorage.clear();
                                    addNotification("Cache Cleared", "All temporary data removed.", "success");
                                }}
                                className="px-6 py-3 bg-surface-2 hover:bg-surface-3 text-text-main rounded-xl font-bold transition-all flex items-center gap-2"
                            >
                                <RefreshCw size={18} /> Clear Cache
                            </button>
                        </div>

                        <div className="p-6 bg-error/5 rounded-2xl border border-error/20">
                            <h4 className="font-bold text-error mb-4">Danger Zone</h4>
                            <p className="text-sm text-text-secondary mb-4">Permanently delete your account and all associated data. This action cannot be undone.</p>
                            <button
                                onClick={() => setShowDeleteConfirm(true)}
                                className="px-6 py-3 bg-error hover:bg-error/90 text-white rounded-xl font-bold transition-all flex items-center gap-2"
                            >
                                <Trash2 size={18} /> Delete Account
                            </button>
                        </div>
                    </div>
                );

            case 'about':
                return (
                    <div className="space-y-6">
                        <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3 text-center">
                            <div className="w-20 h-20 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                                <SettingsIcon size={40} className="text-primary" />
                            </div>
                            <h3 className="text-2xl font-black text-text-main mb-2">RupeeWise</h3>
                            <p className="text-text-muted mb-4">Version 2.0.0</p>
                            <div className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary rounded-full">
                                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                                <span className="text-sm font-bold">Cortex AI Active</span>
                            </div>
                        </div>

                        <div className="p-6 bg-surface-1 rounded-2xl border border-surface-3">
                            <h4 className="font-bold text-text-main mb-4">Quick Links</h4>
                            <div className="space-y-2">
                                {[
                                    { label: 'Documentation', href: '#' },
                                    { label: 'API Reference', href: '#' },
                                    { label: 'Community Forum', href: '#' },
                                    { label: 'Report an Issue', href: '#' },
                                ].map(link => (
                                    <a
                                        key={link.label}
                                        href={link.href}
                                        className="flex items-center justify-between p-3 rounded-xl hover:bg-surface-2 transition-colors text-text-secondary hover:text-text-main"
                                    >
                                        <span>{link.label}</span>
                                        <ChevronRight size={16} />
                                    </a>
                                ))}
                            </div>
                        </div>
                    </div>
                );

            default:
                return null;
        }
    };

    return (
        <div className="animate-fade-in pb-20">
            <header className="mb-8">
                <h1 className="text-4xl font-black text-text-main flex items-center gap-4">
                    <SettingsIcon className="text-primary" size={36} /> Settings
                </h1>
                <p className="text-text-secondary text-lg mt-2">Manage your account, preferences, and app configuration.</p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Sidebar Navigation */}
                <div className="lg:col-span-4 xl:col-span-3">
                    <div className="glass-panel p-4 rounded-[2rem] sticky top-6">
                        {/* Profile Summary */}
                        <div className="flex items-center gap-4 p-4 border-b border-surface-3 mb-4">
                            <img
                                src={profile?.avatar_url || user?.user_metadata?.avatar_url || `https://ui-avatars.com/api/?name=${user?.name || 'U'}&background=1e1f22&color=d4a853&size=80`}
                                alt="Avatar"
                                className="w-14 h-14 rounded-full border-2 border-surface-3 object-cover"
                            />
                            <div className="flex-1 min-w-0">
                                <p className="font-bold text-text-main truncate">{user?.name}</p>
                                <p className="text-sm text-text-muted truncate">{user?.email}</p>
                            </div>
                        </div>

                        {/* Navigation */}
                        <nav className="space-y-1">
                            {settingsNav.map(item => (
                                <button
                                    key={item.id}
                                    onClick={() => setActiveSection(item.id)}
                                    className={`w-full flex items-center gap-3 p-4 rounded-xl transition-all text-left ${activeSection === item.id ? 'bg-primary/10 text-primary font-bold' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'}`}
                                >
                                    <item.icon size={20} />
                                    <div className="flex-1">
                                        <div className="text-sm">{item.label}</div>
                                    </div>
                                    <ChevronRight size={16} className={`transition-transform ${activeSection === item.id ? 'rotate-90' : ''}`} />
                                </button>
                            ))}
                        </nav>

                        <div className="mt-4 pt-4 border-t border-surface-3">
                            <button
                                onClick={logout}
                                className="w-full flex items-center gap-3 p-4 rounded-xl text-error hover:bg-error/10 transition-all"
                            >
                                <LogOut size={20} />
                                <span className="text-sm font-medium">Sign Out</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Content Area */}
                <div className="lg:col-span-8 xl:col-span-9">
                    <div className="glass-panel p-8 rounded-[2rem]">
                        <h2 className="text-2xl font-bold text-text-main mb-6 capitalize">
                            {activeSection === 'ai' ? 'AI Configuration' : activeSection === 'about' ? 'About & Support' : activeSection}
                        </h2>
                        {renderSection()}
                    </div>
                </div>
            </div>

            {/* Delete Confirmation Modal */}
            {showDeleteConfirm && (
                <div className="fixed inset-0 bg-surface-0/90 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="glass-panel w-full max-w-md rounded-[2rem] p-8 border border-error/50 animate-scale-in">
                        <div className="text-center mb-6">
                            <div className="w-20 h-20 bg-error/10 rounded-full flex items-center justify-center mx-auto mb-4">
                                <Trash2 size={40} className="text-error" />
                            </div>
                            <h2 className="text-2xl font-bold text-text-main mb-2">Delete Account?</h2>
                            <p className="text-text-secondary">This will permanently delete all your data. This action cannot be undone.</p>
                        </div>
                        <div className="flex gap-4">
                            <button
                                onClick={() => setShowDeleteConfirm(false)}
                                className="flex-1 py-3 bg-surface-2 hover:bg-surface-3 text-text-main rounded-xl font-bold transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDeleteAccount}
                                disabled={loading}
                                className="flex-1 py-3 bg-error hover:bg-error/90 text-white rounded-xl font-bold transition-all"
                            >
                                {loading ? <RefreshCw className="animate-spin mx-auto" size={20} /> : 'Delete Forever'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Settings;