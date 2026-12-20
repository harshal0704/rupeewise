import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { Briefcase, TrendingUp, DollarSign, PieChart as PieIcon, Bot, RefreshCw, Calculator, Plus, X } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { analyzePortfolio } from '../services/geminiService';
import { finnhub } from '../services/finnhub';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const SECTOR_MAPPING: Record<string, string> = {
  'RELIANCE': 'Energy', 'TCS': 'IT', 'INFOSYS': 'IT', 'HDFCBANK': 'Banking',
  'ICICIBANK': 'Banking', 'SBIN': 'Banking', 'KOTAKBANK': 'Banking', 'AXISBANK': 'Banking',
  'LT': 'Infrastructure', 'SBILIFE': 'Insurance', 'HDFCLIFE': 'Insurance', 'TITAN': 'Consumer',
  'SUNPHARMA': 'Pharma', 'CIPLA': 'Pharma', 'DRREDDY': 'Pharma', 'LUPIN': 'Pharma',
  'BHARTIARTL': 'Telecom', 'AIRTEL': 'Telecom', 'ITC': 'FMCG', 'HUL': 'FMCG',
  'NESTLE': 'FMCG', 'MARUTI': 'Automobile', 'TATAMOTORS': 'Automobile', 'M&M': 'Automobile',
  'BAJFINANCE': 'Financial', 'BAJAJ-AUTO': 'Automobile', 'ADANIPORTS': 'Infrastructure',
  'NTPC': 'Power', 'POWERGRID': 'Power', 'ONGC': 'Energy', 'COALINDIA': 'Energy',
  'JSWSTEEL': 'Metals', 'TATASTEEL': 'Metals', 'HINDALCO': 'Metals', 'VEDANTA': 'Metals',
  'ASIANPAINT': 'Chemicals', 'BERGEPAINT': 'Chemicals', 'GRASIM': 'Textile', 'ULTRACEMCO': 'Cement',
  'ADANIENT': 'Conglomerate', 'ADANIGREEN': 'Energy', 'ADANIPOWER': 'Power',
  'BPCL': 'Energy', 'IOC': 'Energy', 'HINDPETRO': 'Energy', 'GAIL': 'Energy',
};

const Portfolio: React.FC = () => {
    const { user } = useAuth();
    const [holdings, setHoldings] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [aiAnalysis, setAiAnalysis] = useState('');
    const [analyzing, setAnalyzing] = useState(false);

    // Add Holding State
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [newHolding, setNewHolding] = useState({
        symbol: '',
        name: '',
        quantity: '',
        avg_price: '',
        type: 'Stock'
    });
    const [addLoading, setAddLoading] = useState(false);

    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [showDropdown, setShowDropdown] = useState(false);
    const searchRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (user) {
            fetchHoldings();
        }
    }, [user]);

    // Handle outside click for search dropdown
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
                setShowDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Debounced search logic for Add Asset
    useEffect(() => {
        const fetchResults = async () => {
            if (newHolding.symbol.length < 2) {
                setSearchResults([]);
                setShowDropdown(false);
                return;
            }
            setIsSearching(true);
            const results = await finnhub.searchSymbol(newHolding.symbol);
            setSearchResults(results.slice(0, 10)); // limit 10
            setIsSearching(false);
            setShowDropdown(true);
        };

        const timeoutId = setTimeout(fetchResults, 400);
        return () => clearTimeout(timeoutId);
    }, [newHolding.symbol]);

    const fetchHoldings = async () => {
        try {
            const { data, error } = await supabase
                .from('portfolio_holdings')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) throw error;

            if (data && data.length > 0) {
                // Get valid symbols for marketstack
                const symbols = data.filter(h => h.type === 'Stock' || h.type === 'Mutual Fund').map(h => h.symbol);

                // Fetch live prices
                const quotesPromises = symbols.map(async (sym) => {
                    const q = await finnhub.getQuote(sym);
                    return { symbol: sym, price: q ? q.c : 0 };
                });
                const quotes = await Promise.all(quotesPromises);

                const processed = data.map(h => {
                    const quote = quotes.find(q => q.symbol === h.symbol);
                    // If fetching failed (price 0) or didn't exist, use avg_price as fallback to avoid 0 value
                    const currentPrice = (quote && quote.price > 0) ? quote.price : h.avg_price;
                    return {
                        ...h,
                        currentPrice,
                        currentValue: h.quantity * currentPrice,
                        investedValue: h.quantity * h.avg_price,
                        color: getTypeColor(h.type)
                    };
                });
                setHoldings(processed);
            } else {
                setHoldings([]);
            }
        } catch (error) {
            console.error("Error fetching holdings:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleAddHolding = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setAddLoading(true);

        try {
            // Optional: Fetch name/details if not provided or to validate
            // For now, trust user input or simple validation

            const { error } = await supabase
                .from('portfolio_holdings')
                .insert([{
                    user_id: user.id,
                    symbol: newHolding.symbol.toUpperCase(),
                    name: newHolding.name || newHolding.symbol.toUpperCase(),
                    quantity: parseFloat(newHolding.quantity),
                    avg_price: parseFloat(newHolding.avg_price),
                    type: newHolding.type
                }]);

            if (error) throw error;

            await fetchHoldings();
            setIsAddModalOpen(false);
            setNewHolding({ symbol: '', name: '', quantity: '', avg_price: '', type: 'Stock' });
        } catch (error) {
            console.error("Error adding holding:", error);
            alert("Failed to add holding. Please check inputs.");
        } finally {
            setAddLoading(false);
        }
    };

    const getTypeColor = (type: string) => {
        switch (type) {
            case 'Stock': return '#6366f1';
            case 'Mutual Fund': return '#06b6d4';
            case 'Gold': return '#f59e0b';
            case 'Crypto': return '#d946ef';
            case 'Cash': return '#10b981';
            default: return '#94a3b8';
        }
    };

    const allocationData = useMemo(() => {
        const result: Record<string, number> = {};
        holdings.forEach(h => {
            result[h.type] = (result[h.type] || 0) + h.currentValue;
        });
        return Object.entries(result).map(([name, value]) => ({
            name,
            value,
            color: getTypeColor(name)
        }));
    }, [holdings]);

    const sectorData = useMemo(() => {
        const result: Record<string, number> = {};
        holdings.filter(h => h.type === 'Stock').forEach(h => {
            const sector = SECTOR_MAPPING[h.symbol] || 'Other';
            result[sector] = (result[sector] || 0) + h.currentValue;
        });
        const sectorColors: Record<string, string> = {
            'IT': '#6366f1', 'Banking': '#10b981', 'Energy': '#f59e0b', 'FMCG': '#ec4899',
            'Pharma': '#14b8a6', 'Automobile': '#ef4444', 'Infrastructure': '#8b5cf6',
            'Financial': '#f97316', 'Metals': '#64748b', 'Power': '#eab308',
            'Consumer': '#06b6d4', 'Insurance': '#84cc16', 'Telecom': '#a855f7',
            'Chemicals': '#0ea5e9', 'Textile': '#f43f5e', 'Cement': '#78716c',
            'Conglomerate': '#6b7280', 'Other': '#94a3b8'
        };
        return Object.entries(result)
            .sort((a, b) => b[1] - a[1])
            .map(([name, value]) => ({
                name,
                value,
                color: sectorColors[name] || '#94a3b8'
            }));
    }, [holdings]);

    const stockStats = useMemo(() => {
        const stocks = holdings.filter(h => h.type === 'Stock');
        const totalValue = stocks.reduce((sum, h) => sum + h.currentValue, 0);
        const totalCost = stocks.reduce((sum, h) => sum + h.investedValue, 0);
        return { count: stocks.length, value: totalValue, cost: totalCost };
    }, [holdings]);

    const totalCurrentValue = holdings.reduce((acc, curr) => acc + curr.currentValue, 0);
    const totalInvestedValue = holdings.reduce((acc, curr) => acc + curr.investedValue, 0);
    const totalReturn = totalCurrentValue - totalInvestedValue;
    const totalReturnPercent = totalInvestedValue > 0 ? (totalReturn / totalInvestedValue) * 100 : 0;

    const handleAiAnalyze = async () => {
        if (holdings.length === 0) return;
        setAnalyzing(true);
        try {
            const analysis = await analyzePortfolio(holdings);
            setAiAnalysis(analysis);
        } catch (error) {
            console.error("Analysis failed:", error);
        } finally {
            setAnalyzing(false);
        }
    };

    if (loading) return <div className="p-8 text-center text-zinc-400">Loading portfolio...</div>;

    return (
        <div className="space-y-8 animate-fade-in pb-20 relative">
            <header className="flex justify-between items-start">
                <div>
                    <h1 className="text-3xl font-bold text-white flex items-center gap-2">
                        <Briefcase className="text-primary" /> Portfolio Analysis
                    </h1>
                    <p className="text-zinc-400">Deep dive into your asset allocation and performance.</p>
                </div>
                <div className="flex gap-3">
                    <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="px-4 py-2 bg-zinc-800 text-white rounded-xl font-medium hover:bg-zinc-700 transition-all flex items-center gap-2"
                    >
                        <Plus size={18} /> Add Asset
                    </button>
                    <button
                        onClick={handleAiAnalyze}
                        disabled={analyzing || holdings.length === 0}
                        className="px-4 py-2 bg-gradient-to-r from-amber-600 to-yellow-600 text-white rounded-xl font-medium hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50"
                    >
                        {analyzing ? <RefreshCw className="animate-spin" size={18} /> : <Bot size={18} />}
                        AI Audit
                    </button>
                </div>
            </header>

            {aiAnalysis && (
                <div className="glass-panel p-6 rounded-3xl bg-amber-900/20 border-amber-500/30 animate-scale-in">
                    <h3 className="text-xl font-bold text-amber-300 mb-4 flex items-center gap-2">
                        <Bot size={24} /> AI Wealth Insights
                    </h3>
                    <div className="prose prose-invert max-w-none text-zinc-300">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiAnalysis}</ReactMarkdown>
                    </div>
                </div>
            )}

            {holdings.length === 0 ? (
                <div className="text-center py-20 bg-zinc-900/50 rounded-3xl border border-zinc-800 border-dashed">
                    <Briefcase size={48} className="text-zinc-600 mx-auto mb-4" />
                    <h3 className="text-xl font-bold text-white">Portfolio is Empty</h3>
                    <p className="text-zinc-400 mt-2">Add assets to differntiate your portfolio.</p>
                    <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="mt-6 px-6 py-2 bg-primary text-white rounded-xl hover:bg-primary-glow transition-all"
                    >
                        Add Your First Asset
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Main Allocation Chart */}
                    <div className="lg:col-span-2 glass-panel p-8 rounded-3xl">
                        <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                            <PieIcon size={20} className="text-secondary" /> Asset Allocation
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                            <div className="h-64 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={allocationData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={80}
                                            outerRadius={100}
                                            paddingAngle={5}
                                            dataKey="value"
                                            stroke="none"
                                        >
                                            {allocationData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.color} />
                                            ))}
                                        </Pie>
                                        <Tooltip
                                            formatter={(value: number) => `₹${value.toLocaleString()}`}
                                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#f8fafc' }}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="space-y-4">
                                {allocationData.map((asset) => (
                                    <div key={asset.name} className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/50 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className="w-4 h-4 rounded-full" style={{ backgroundColor: asset.color }}></div>
                                            <span className="text-zinc-300 font-medium">{asset.name}</span>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-white font-bold">₹{asset.value.toLocaleString()}</p>
                                            <p className="text-xs text-zinc-500">{((asset.value / totalCurrentValue) * 100).toFixed(1)}%</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Summary Cards */}
                    <div className="space-y-6">
                        <div className="glass-panel p-6 rounded-3xl bg-gradient-to-br from-amber-600 to-yellow-700 text-white">
                            <p className="text-amber-200 text-sm font-medium mb-1">Total Portfolio Value</p>
                            <h2 className="text-4xl font-bold mb-2">₹{totalCurrentValue.toLocaleString()}</h2>
                            <div className="flex items-center gap-2">
                                <span className={`text-sm font-bold ${totalReturn >= 0 ? 'text-green-300' : 'text-red-300'}`}>
                                    {totalReturn >= 0 ? '+' : ''}{totalReturnPercent.toFixed(2)}%
                                </span>
                                <span className="text-amber-200 text-xs">Total Return</span>
                            </div>
                        </div>

                        <div className="glass-panel p-6 rounded-3xl">
                            <h3 className="text-lg font-bold text-white mb-4">Holdings</h3>
                            <div className="space-y-3 max-h-[300px] overflow-y-auto custom-scrollbar">
                                {holdings.map((h, idx) => (
                                    <div key={idx} className="flex justify-between items-center p-3 hover:bg-zinc-800/50 rounded-xl transition-colors">
                                        <div>
                                            <h4 className="font-bold text-white">{h.symbol}</h4>
                                            <p className="text-xs text-zinc-400">{h.quantity} units @ ₹{h.avg_price}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-bold text-white">₹{h.currentValue?.toLocaleString()}</p>
                                            <p className={`text-xs ${h.currentValue >= h.investedValue ? 'text-green-400' : 'text-red-400'}`}>
                                                {((h.currentValue - h.investedValue) / h.investedValue * 100).toFixed(1)}%
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
</div>
                        </div>
                    </div>

                    {/* Sector Allocation - Stocks Only */}
                    {sectorData.length > 0 && (
                        <div className="glass-panel p-8 rounded-3xl">
                            <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                                <PieIcon size={20} className="text-primary" /> Sector Distribution
                                <span className="text-xs text-zinc-500 font-normal ml-2">({stockStats.count} stocks)</span>
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                                <div className="h-56 w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={sectorData}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={60}
                                                outerRadius={90}
                                                paddingAngle={3}
                                                dataKey="value"
                                                stroke="none"
                                            >
                                                {sectorData.map((entry, index) => (
                                                    <Cell key={`sector-${index}`} fill={entry.color} />
                                                ))}
                                            </Pie>
                                            <Tooltip
                                                formatter={(value: number) => [`₹${value.toLocaleString()}`, 'Value']}
                                                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#f8fafc' }}
                                            />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                                    {sectorData.map((sector) => (
                                        <div key={sector.name} className="flex items-center justify-between p-2 rounded-lg hover:bg-zinc-800/50 transition-colors">
                                            <div className="flex items-center gap-2">
                                                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: sector.color }}></div>
                                                <span className="text-zinc-300 text-sm font-medium">{sector.name}</span>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-white text-sm font-medium">₹{sector.value.toLocaleString()}</p>
                                                <p className="text-xs text-zinc-500">{((sector.value / stockStats.value) * 100).toFixed(1)}%</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Detailed Holdings Table */}
                    <div className="glass-panel p-6 rounded-3xl lg:col-span-2">
                        <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                            <DollarSign size={20} className="text-emerald-400" /> Detailed Holdings
                        </h3>
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr className="text-xs text-zinc-500 uppercase tracking-wider border-b border-zinc-800">
                                        <th className="text-left pb-4 px-2">Symbol</th>
                                        <th className="text-left pb-4 px-2">Type</th>
                                        <th className="text-right pb-4 px-2">Qty</th>
                                        <th className="text-right pb-4 px-2">Avg Price</th>
                                        <th className="text-right pb-4 px-2">Current</th>
                                        <th className="text-right pb-4 px-2">Invested</th>
                                        <th className="text-right pb-4 px-2">Value</th>
                                        <th className="text-right pb-4 px-2">P&L</th>
                                        <th className="text-right pb-4 px-2">Return %</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-800/50">
                                    {holdings.map((h, idx) => {
                                        const pnl = h.currentValue - h.investedValue;
                                        const returnPct = ((h.currentValue - h.investedValue) / h.investedValue) * 100;
                                        return (
                                            <tr key={idx} className="hover:bg-zinc-800/30 transition-colors">
                                                <td className="py-4 px-2">
                                                    <div>
                                                        <p className="font-bold text-white">{h.symbol}</p>
                                                        <p className="text-xs text-zinc-500">{SECTOR_MAPPING[h.symbol] || 'Other'}</p>
                                                    </div>
                                                </td>
                                                <td className="py-4 px-2">
                                                    <span className="px-2 py-1 rounded-md text-xs font-medium" style={{ backgroundColor: getTypeColor(h.type) + '20', color: getTypeColor(h.type) }}>
                                                        {h.type}
                                                    </span>
                                                </td>
                                                <td className="py-4 px-2 text-right text-zinc-300">{h.quantity}</td>
                                                <td className="py-4 px-2 text-right text-zinc-300">₹{h.avg_price.toLocaleString()}</td>
                                                <td className="py-4 px-2 text-right text-zinc-300">₹{h.currentPrice?.toLocaleString() || '-'}</td>
                                                <td className="py-4 px-2 text-right text-zinc-300">₹{h.investedValue?.toLocaleString()}</td>
                                                <td className="py-4 px-2 text-right font-bold text-white">₹{h.currentValue?.toLocaleString()}</td>
                                                <td className={`py-4 px-2 text-right font-medium ${pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                                    {pnl >= 0 ? '+' : ''}₹{Math.abs(pnl).toLocaleString()}
                                                </td>
                                                <td className={`py-4 px-2 text-right font-bold ${returnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                                    {returnPct >= 0 ? '+' : ''}{returnPct.toFixed(2)}%
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
            )}

            {/* Add Asset Modal */}
            {isAddModalOpen && (
                <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 backdrop-blur-sm p-4">
                    <div className="glass-panel w-full max-w-md rounded-3xl p-6 border border-zinc-700 animate-scale-in">
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-2xl font-bold text-white">Add Asset</h2>
                            <button onClick={() => setIsAddModalOpen(false)} className="text-zinc-400 hover:text-white">
                                <X size={24} />
                            </button>
                        </div>
                        <form onSubmit={handleAddHolding} className="space-y-4">
                            <div>
                                <label className="block text-sm text-zinc-400 mb-1">Asset Type</label>
                                <select
                                    value={newHolding.type}
                                    onChange={(e) => setNewHolding({ ...newHolding, type: e.target.value })}
                                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-white focus:border-primary outline-none"
                                >
                                    <option value="Stock">Stock</option>
                                    <option value="Mutual Fund">Mutual Fund</option>
                                    <option value="Gold">Gold</option>
                                    <option value="Crypto">Crypto</option>
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="relative" ref={searchRef}>
                                    <label className="block text-sm text-zinc-400 mb-1 flex justify-between">
                                        Symbol {isSearching && <span className="text-[10px] text-primary animate-pulse">Searching...</span>}
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. RELIANCE"
                                        value={newHolding.symbol}
                                        onChange={(e) => setNewHolding({ ...newHolding, symbol: e.target.value })}
                                        onFocus={() => { if (searchResults.length > 0) setShowDropdown(true) }}
                                        className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-white focus:border-primary outline-none relative z-10"
                                        required
                                        autoComplete="off"
                                    />
                                    {showDropdown && searchResults.length > 0 && (
                                        <div className="absolute top-[calc(100%+4px)] left-0 w-full bg-zinc-800 border border-zinc-700 rounded-xl shadow-2xl z-50 overflow-hidden">
                                            <div className="max-h-48 overflow-y-auto custom-scrollbar">
                                                {searchResults.map((res: any, idx: number) => (
                                                    <div
                                                        key={idx}
                                                        className="p-3 hover:bg-zinc-700 cursor-pointer border-b border-zinc-700/50 last:border-none flex justify-between items-center group transition-colors"
                                                        onClick={() => {
                                                            setNewHolding({ ...newHolding, symbol: res.symbol, name: res.description });
                                                            setShowDropdown(false);
                                                        }}
                                                    >
                                                        <div className="overflow-hidden">
                                                            <p className="font-bold text-white text-sm truncate">{res.symbol}</p>
                                                            <p className="text-xs text-zinc-400 truncate">{res.description}</p>
                                                        </div>
                                                        <div className="text-[10px] text-primary/50 font-bold px-2 py-1 bg-zinc-900 rounded">
                                                            {res.type}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-sm text-zinc-400 mb-1">Name (Optional)</label>
                                    <input
                                        type="text"
                                        placeholder="Reliance Ind."
                                        value={newHolding.name}
                                        onChange={(e) => setNewHolding({ ...newHolding, name: e.target.value })}
                                        className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-white focus:border-primary outline-none"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm text-zinc-400 mb-1">Quantity</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="0.00"
                                        value={newHolding.quantity}
                                        onChange={(e) => setNewHolding({ ...newHolding, quantity: e.target.value })}
                                        className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-white focus:border-primary outline-none"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-zinc-400 mb-1">Avg Price</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="₹0.00"
                                        value={newHolding.avg_price}
                                        onChange={(e) => setNewHolding({ ...newHolding, avg_price: e.target.value })}
                                        className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-white focus:border-primary outline-none"
                                        required
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={addLoading}
                                className="w-full py-3 bg-primary hover:bg-primary-glow text-white font-bold rounded-xl transition-all shadow-lg shadow-primary/25 mt-4 disabled:opacity-50"
                            >
                                {addLoading ? 'Adding...' : 'Add to Portfolio'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Portfolio;
