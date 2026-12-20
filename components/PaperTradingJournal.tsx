import React, { useState, useEffect, useMemo } from 'react';
import { BookOpen, Plus, TrendingUp, TrendingDown, Target, X, Edit2, Check, Trash2, Download, Filter, BarChart3 } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';

interface PaperTrade {
  id: string;
  symbol: string;
  entry_price: number;
  quantity: number;
  entry_date: string;
  exit_price?: number;
  exit_date?: string;
  stop_loss?: number;
  target_price?: number;
  position_type: 'long' | 'short';
  status: 'open' | 'closed' | 'cancelled';
  notes?: string;
  created_at: string;
}

const PaperTradingJournal: React.FC = () => {
  const { user } = useAuth();
  const { addNotification } = useNotifications();
  const [trades, setTrades] = useState<PaperTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTrade, setEditingTrade] = useState<PaperTrade | null>(null);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');

  const [newTrade, setNewTrade] = useState({
    symbol: '',
    entry_price: '',
    quantity: '',
    stop_loss: '',
    target_price: '',
    position_type: 'long' as 'long' | 'short',
    notes: ''
  });

  useEffect(() => {
    if (user) fetchTrades();
  }, [user]);

  const fetchTrades = async () => {
    try {
      const { data, error } = await supabase
        .from('paper_trades')
        .select('*')
        .order('entry_date', { ascending: false });

      if (error) throw error;
      setTrades(data || []);
    } catch (error) {
      console.error("Error fetching trades:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newTrade.symbol || !newTrade.entry_price || !newTrade.quantity) return;

    try {
      const { error } = await supabase.from('paper_trades').insert({
        user_id: user.id,
        symbol: newTrade.symbol.toUpperCase(),
        entry_price: parseFloat(newTrade.entry_price),
        quantity: parseFloat(newTrade.quantity),
        stop_loss: newTrade.stop_loss ? parseFloat(newTrade.stop_loss) : null,
        target_price: newTrade.target_price ? parseFloat(newTrade.target_price) : null,
        position_type: newTrade.position_type,
        notes: newTrade.notes,
        status: 'open'
      });

      if (error) throw error;
      addNotification("Trade Added", `${newTrade.symbol} position opened.`, "success");
      setShowAddModal(false);
      setNewTrade({ symbol: '', entry_price: '', quantity: '', stop_loss: '', target_price: '', position_type: 'long', notes: '' });
      fetchTrades();
    } catch (error) {
      console.error("Error adding trade:", error);
      addNotification("Error", "Failed to add trade.", "error");
    }
  };

  const handleCloseTrade = async (trade: PaperTrade, exitPrice: number) => {
    try {
      const { error } = await supabase
        .from('paper_trades')
        .update({
          exit_price: exitPrice,
          exit_date: new Date().toISOString(),
          status: 'closed',
          updated_at: new Date().toISOString()
        })
        .eq('id', trade.id);

      if (error) throw error;
      addNotification("Trade Closed", `${trade.symbol} position closed at ₹${exitPrice}.`, "success");
      fetchTrades();
    } catch (error) {
      console.error("Error closing trade:", error);
    }
  };

  const handleDeleteTrade = async (id: string) => {
    if (!confirm("Delete this trade?")) return;
    try {
      const { error } = await supabase.from('paper_trades').delete().eq('id', id);
      if (error) throw error;
      addNotification("Trade Deleted", "Trade removed from journal.", "info");
      fetchTrades();
    } catch (error) {
      console.error("Error deleting trade:", error);
    }
  };

  const stats = useMemo(() => {
    const closedTrades = trades.filter(t => t.status === 'closed');
    const openTrades = trades.filter(t => t.status === 'open');
    
    let totalPnL = 0;
    let wins = 0;
    let losses = 0;
    let totalWins = 0;
    let totalLosses = 0;

    closedTrades.forEach(t => {
      const pnl = t.position_type === 'long'
        ? (t.exit_price! - t.entry_price) * t.quantity
        : (t.entry_price - t.exit_price!) * t.quantity;
      
      totalPnL += pnl;
      if (pnl > 0) {
        wins++;
        totalWins += pnl;
      } else if (pnl < 0) {
        losses++;
        totalLosses += Math.abs(pnl);
      }
    });

    const totalTrades = closedTrades.length;
    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const avgWin = wins > 0 ? totalWins / wins : 0;
    const avgLoss = losses > 0 ? totalLosses / losses : 0;
    const avgReturn = totalTrades > 0 ? (totalPnL / (closedTrades.reduce((sum, t) => sum + t.entry_price * t.quantity, 0))) * 100 : 0;

    return {
      totalTrades: closedTrades.length,
      openPositions: openTrades.length,
      totalPnL,
      winRate,
      avgWin,
      avgLoss,
      avgReturn,
      profitFactor: avgLoss > 0 ? (avgWin * wins) / (avgLoss * losses) : 0
    };
  }, [trades]);

  const filteredTrades = trades.filter(t => filter === 'all' || t.status === filter);

  const pieData = useMemo(() => {
    const wins = trades.filter(t => t.status === 'closed' && ((t.exit_price! - t.entry_price) * t.quantity) > 0).length;
    const losses = trades.filter(t => t.status === 'closed' && ((t.exit_price! - t.entry_price) * t.quantity) < 0).length;
    const breakeven = trades.filter(t => t.status === 'closed' && ((t.exit_price! - t.entry_price) * t.quantity) === 0).length;
    return [
      { name: 'Wins', value: wins, color: '#10b981' },
      { name: 'Losses', value: losses, color: '#ef4444' },
      { name: 'Breakeven', value: breakeven, color: '#f59e0b' }
    ].filter(d => d.value > 0);
  }, [trades]);

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      <header className="mb-6">
        <h1 className="text-3xl font-bold text-text-main flex items-center gap-3">
          <BookOpen className="text-primary" /> Paper Trading Journal
        </h1>
        <p className="text-text-secondary mt-2">Practice trading without risk. Track your hypothetical trades and analyze performance.</p>
      </header>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
        <div className="glass-panel p-5 rounded-2xl">
          <div className="flex items-center gap-2 mb-2">
            <BarChart3 size={16} className="text-primary" />
            <span className="text-xs text-text-muted uppercase tracking-wider">Total Trades</span>
          </div>
          <div className="text-2xl font-bold text-text-main">{stats.totalTrades}</div>
          <div className="text-xs text-text-muted">{stats.openPositions} open</div>
        </div>

        <div className="glass-panel p-5 rounded-2xl">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp size={16} className="text-emerald-400" />
            <span className="text-xs text-text-muted uppercase tracking-wider">Total P&L</span>
          </div>
          <div className={`text-2xl font-bold ${stats.totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {stats.totalPnL >= 0 ? '+' : ''}₹{Math.abs(stats.totalPnL).toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-text-muted">Simulated profit/loss</div>
        </div>

        <div className="glass-panel p-5 rounded-2xl">
          <div className="flex items-center gap-2 mb-2">
            <Target size={16} className="text-secondary" />
            <span className="text-xs text-text-muted uppercase tracking-wider">Win Rate</span>
          </div>
          <div className="text-2xl font-bold text-text-main">{stats.winRate.toFixed(1)}%</div>
          <div className="text-xs text-text-muted">{stats.totalTrades > 0 ? `${Math.round(stats.winRate * stats.totalTrades / 100)} wins` : 'No closed trades'}</div>
        </div>

        <div className="glass-panel p-5 rounded-2xl">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp size={16} className="text-emerald-400" />
            <span className="text-xs text-text-muted uppercase tracking-wider">Avg Win</span>
          </div>
          <div className="text-2xl font-bold text-emerald-400">₹{stats.avgWin.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
        </div>

        <div className="glass-panel p-5 rounded-2xl">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown size={16} className="text-red-400" />
            <span className="text-xs text-text-muted uppercase tracking-wider">Avg Loss</span>
          </div>
          <div className="text-2xl font-bold text-red-400">₹{stats.avgLoss.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
        </div>
      </div>

      {/* Win/Loss Chart */}
      {pieData.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-panel p-6 rounded-2xl">
            <h3 className="text-lg font-bold text-text-main mb-4">Win/Loss Distribution</h3>
            <div className="h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--surface-3)', borderRadius: '12px' }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-panel p-6 rounded-2xl">
            <h3 className="text-lg font-bold text-text-main mb-4">Performance Metrics</h3>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-text-secondary text-sm">Average Return</span>
                <span className={`font-bold ${stats.avgReturn >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {stats.avgReturn >= 0 ? '+' : ''}{stats.avgReturn.toFixed(2)}%
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-secondary text-sm">Profit Factor</span>
                <span className="font-bold text-text-main">
                  {stats.profitFactor > 0 ? stats.profitFactor.toFixed(2) : '-'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-secondary text-sm">Expectancy per Trade</span>
                <span className={`font-bold ${(stats.avgWin - stats.avgLoss) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  ₹{Math.abs(stats.avgWin - stats.avgLoss).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trades Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-surface-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <h3 className="text-lg font-bold text-text-main">Trade History</h3>
          <div className="flex gap-3">
            <div className="flex bg-surface-2 rounded-xl p-1">
              {(['all', 'open', 'closed'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-4 py-2 text-sm font-medium rounded-lg transition-all ${filter === f ? 'bg-primary text-surface-0' : 'text-text-muted hover:text-text-main'}`}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-4 py-2 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold flex items-center gap-2 transition-all"
            >
              <Plus size={16} /> New Trade
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-surface-2/50">
              <tr className="text-xs text-text-muted uppercase tracking-wider">
                <th className="text-left p-4 font-medium">Symbol</th>
                <th className="text-left p-4 font-medium">Type</th>
                <th className="text-left p-4 font-medium">Entry</th>
                <th className="text-left p-4 font-medium">Qty</th>
                <th className="text-left p-4 font-medium">Exit</th>
                <th className="text-left p-4 font-medium">P&L</th>
                <th className="text-left p-4 font-medium">Status</th>
                <th className="text-left p-4 font-medium">Date</th>
                <th className="text-right p-4 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-3/50">
              {filteredTrades.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-text-muted">
                    <BookOpen size={32} className="mx-auto mb-3 opacity-30" />
                    <p>No trades yet. Start paper trading to track your hypothetical performance.</p>
                  </td>
                </tr>
              ) : (
                filteredTrades.map(trade => {
                  const pnl = trade.status === 'closed'
                    ? (trade.position_type === 'long'
                        ? (trade.exit_price! - trade.entry_price) * trade.quantity
                        : (trade.entry_price - trade.exit_price!) * trade.quantity)
                    : 0;
                  const pnlPercent = trade.status === 'closed'
                    ? ((trade.exit_price! - trade.entry_price) / trade.entry_price * 100) * (trade.position_type === 'short' ? -1 : 1)
                    : 0;

                  return (
                    <tr key={trade.id} className="hover:bg-surface-2/30 transition-colors">
                      <td className="p-4">
                        <span className="font-bold text-text-main">{trade.symbol}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-1 rounded-md text-xs font-medium ${trade.position_type === 'long' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                          {trade.position_type.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-4 text-text-main">₹{trade.entry_price.toLocaleString('en-IN')}</td>
                      <td className="p-4 text-text-main">{trade.quantity}</td>
                      <td className="p-4 text-text-main">
                        {trade.status === 'closed' ? `₹${trade.exit_price?.toLocaleString('en-IN')}` : '-'}
                      </td>
                      <td className="p-4">
                        {trade.status === 'closed' ? (
                          <span className={`font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {pnl >= 0 ? '+' : ''}₹{Math.abs(pnl).toLocaleString('en-IN')}
                            <span className="text-xs ml-1">({pnlPercent >= 0 ? '+' : ''}{pnlPercent.toFixed(1)}%)</span>
                          </span>
                        ) : (
                          <span className="text-text-muted text-sm">Open</span>
                        )}
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-1 rounded-md text-xs font-medium ${trade.status === 'open' ? 'bg-primary/20 text-primary' : trade.status === 'closed' ? 'bg-surface-3 text-text-muted' : 'bg-red-500/20 text-red-400'}`}>
                          {trade.status}
                        </span>
                      </td>
                      <td className="p-4 text-text-muted text-sm">
                        {new Date(trade.entry_date).toLocaleDateString()}
                      </td>
                      <td className="p-4">
                        <div className="flex justify-end gap-2">
                          {trade.status === 'open' && (
                            <button
                              onClick={() => {
                                const exitPrice = prompt(`Enter exit price for ${trade.symbol}:`);
                                if (exitPrice && !isNaN(parseFloat(exitPrice))) {
                                  handleCloseTrade(trade, parseFloat(exitPrice));
                                }
                              }}
                              className="p-2 text-emerald-400 hover:bg-emerald-500/20 rounded-lg transition-colors"
                              title="Close Trade"
                            >
                              <Check size={16} />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteTrade(trade.id)}
                            className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                            title="Delete Trade"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Trade Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-surface-0/90 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="glass-panel w-full max-w-md rounded-[2rem] p-8 border border-surface-3 animate-scale-in">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-text-main">New Paper Trade</h2>
              <button onClick={() => setShowAddModal(false)} className="p-2 hover:bg-surface-2 rounded-lg transition-colors">
                <X size={20} className="text-text-muted" />
              </button>
            </div>

            <form onSubmit={handleAddTrade} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Symbol</label>
                <input
                  type="text"
                  value={newTrade.symbol}
                  onChange={(e) => setNewTrade({ ...newTrade, symbol: e.target.value })}
                  placeholder="RELIANCE, TCS, NIFTY"
                  className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Entry Price (₹)</label>
                  <input
                    type="number"
                    value={newTrade.entry_price}
                    onChange={(e) => setNewTrade({ ...newTrade, entry_price: e.target.value })}
                    placeholder="0.00"
                    step="0.01"
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Quantity</label>
                  <input
                    type="number"
                    value={newTrade.quantity}
                    onChange={(e) => setNewTrade({ ...newTrade, quantity: e.target.value })}
                    placeholder="100"
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Stop Loss (₹)</label>
                  <input
                    type="number"
                    value={newTrade.stop_loss}
                    onChange={(e) => setNewTrade({ ...newTrade, stop_loss: e.target.value })}
                    placeholder="Optional"
                    step="0.01"
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Target (₹)</label>
                  <input
                    type="number"
                    value={newTrade.target_price}
                    onChange={(e) => setNewTrade({ ...newTrade, target_price: e.target.value })}
                    placeholder="Optional"
                    step="0.01"
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Position Type</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNewTrade({ ...newTrade, position_type: 'long' })}
                    className={`flex-1 py-3 rounded-xl font-medium transition-all ${newTrade.position_type === 'long' ? 'bg-emerald-500 text-white' : 'bg-surface-2 text-text-muted hover:text-text-main'}`}
                  >
                    Long
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTrade({ ...newTrade, position_type: 'short' })}
                    className={`flex-1 py-3 rounded-xl font-medium transition-all ${newTrade.position_type === 'short' ? 'bg-red-500 text-white' : 'bg-surface-2 text-text-muted hover:text-text-main'}`}
                  >
                    Short
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Notes</label>
                <textarea
                  value={newTrade.notes}
                  onChange={(e) => setNewTrade({ ...newTrade, notes: e.target.value })}
                  placeholder="Trade rationale, observations..."
                  rows={2}
                  className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold transition-all shadow-lg shadow-primary/20"
              >
                Add Trade
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaperTradingJournal;