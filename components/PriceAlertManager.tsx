import React, { useState, useEffect, useMemo } from 'react';
import { Bell, Plus, Trash2, ToggleLeft, ToggleRight, AlertCircle, TrendingUp, TrendingDown, X, Search } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { finnhub } from '../services/finnhub';

interface PriceAlert {
  id: string;
  symbol: string;
  condition: 'above' | 'below' | 'percent_change';
  threshold: number;
  is_active: boolean;
  is_triggered: boolean;
  triggered_at?: string;
  created_at: string;
}

const PriceAlertManager: React.FC = () => {
  const { user } = useAuth();
  const { addNotification } = useNotifications();
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [newAlert, setNewAlert] = useState({
    symbol: '',
    condition: 'above' as 'above' | 'below' | 'percent_change',
    threshold: ''
  });

  useEffect(() => {
    if (user) fetchAlerts();
  }, [user]);

  useEffect(() => {
    const searchSymbols = async () => {
      if (searchQuery.length < 2) {
        setSearchResults([]);
        return;
      }
      setIsSearching(true);
      const results = await finnhub.searchSymbol(searchQuery);
      setSearchResults(results.slice(0, 8));
      setIsSearching(false);
    };

    const timeoutId = setTimeout(searchSymbols, 400);
    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  const fetchAlerts = async () => {
    try {
      const { data, error } = await supabase
        .from('price_alerts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setAlerts(data || []);
    } catch (error) {
      console.error("Error fetching alerts:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newAlert.symbol || !newAlert.threshold) return;

    try {
      const { error } = await supabase.from('price_alerts').insert({
        user_id: user.id,
        symbol: newAlert.symbol.toUpperCase(),
        condition: newAlert.condition,
        threshold: parseFloat(newAlert.threshold),
        is_active: true
      });

      if (error) throw error;
      addNotification("Alert Created", `Alert set for ${newAlert.symbol}`, "success");
      setShowAddModal(false);
      setNewAlert({ symbol: '', condition: 'above', threshold: '' });
      setSearchQuery('');
      fetchAlerts();
    } catch (error) {
      console.error("Error adding alert:", error);
      addNotification("Error", "Failed to create alert.", "error");
    }
  };

  const handleToggleAlert = async (alert: PriceAlert) => {
    try {
      const { error } = await supabase
        .from('price_alerts')
        .update({ is_active: !alert.is_active })
        .eq('id', alert.id);

      if (error) throw error;
      fetchAlerts();
    } catch (error) {
      console.error("Error toggling alert:", error);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    if (!confirm("Delete this alert?")) return;
    try {
      const { error } = await supabase.from('price_alerts').delete().eq('id', id);
      if (error) throw error;
      addNotification("Alert Deleted", "Price alert removed.", "info");
      fetchAlerts();
    } catch (error) {
      console.error("Error deleting alert:", error);
    }
  };

  const activeAlerts = alerts.filter(a => a.is_active && !a.is_triggered);
  const triggeredAlerts = alerts.filter(a => a.is_triggered);
  const inactiveAlerts = alerts.filter(a => !a.is_active && !a.is_triggered);

  const conditionLabels = {
    'above': 'Goes above',
    'below': 'Goes below',
    'percent_change': 'Changes by %'
  };

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text-main flex items-center gap-3">
            <Bell className="text-primary" /> Price Alerts
          </h1>
          <p className="text-text-secondary mt-2">Get notified when prices hit your targets.</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-5 py-3 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold flex items-center gap-2 transition-all shadow-lg shadow-primary/20"
        >
          <Plus size={18} /> New Alert
        </button>
      </header>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="glass-panel p-5 rounded-2xl text-center">
          <div className="text-3xl font-bold text-emerald-400">{activeAlerts.length}</div>
          <div className="text-sm text-text-muted mt-1">Active</div>
        </div>
        <div className="glass-panel p-5 rounded-2xl text-center">
          <div className="text-3xl font-bold text-amber-400">{triggeredAlerts.length}</div>
          <div className="text-sm text-text-muted mt-1">Triggered</div>
        </div>
        <div className="glass-panel p-5 rounded-2xl text-center">
          <div className="text-3xl font-bold text-text-muted">{inactiveAlerts.length}</div>
          <div className="text-sm text-text-muted mt-1">Paused</div>
        </div>
      </div>

      {/* Alerts List */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-surface-3">
          <h3 className="text-lg font-bold text-text-main">All Alerts</h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-text-muted">Loading alerts...</div>
        ) : alerts.length === 0 ? (
          <div className="p-12 text-center">
            <Bell size={48} className="mx-auto mb-4 text-text-muted opacity-30" />
            <h3 className="text-lg font-bold text-text-main mb-2">No Alerts Yet</h3>
            <p className="text-text-muted mb-6">Create alerts to get notified when prices change.</p>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-6 py-3 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold transition-all"
            >
              Create Your First Alert
            </button>
          </div>
        ) : (
          <div className="divide-y divide-surface-3/50">
            {alerts.map(alert => (
              <div key={alert.id} className={`p-5 flex items-center justify-between hover:bg-surface-2/30 transition-colors ${alert.is_triggered ? 'bg-emerald-500/5' : ''}`}>
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${alert.is_triggered ? 'bg-emerald-500/20' : 'bg-surface-2'}`}>
                    {alert.condition === 'above' ? (
                      <TrendingUp size={24} className={alert.is_triggered ? 'text-emerald-400' : 'text-primary'} />
                    ) : alert.condition === 'below' ? (
                      <TrendingDown size={24} className={alert.is_triggered ? 'text-emerald-400' : 'text-red-400'} />
                    ) : (
                      <AlertCircle size={24} className={alert.is_triggered ? 'text-emerald-400' : 'text-amber-400'} />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-text-main text-lg">{alert.symbol}</span>
                      {alert.is_triggered && (
                        <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-400 text-xs font-bold rounded-md">
                          TRIGGERED
                        </span>
                      )}
                    </div>
                    <p className="text-text-secondary text-sm">
                      {conditionLabels[alert.condition]} 
                      <span className="font-bold text-text-main ml-1">
                        {alert.condition === 'percent_change' ? `${alert.threshold}%` : `₹${alert.threshold.toLocaleString()}`}
                      </span>
                    </p>
                    {alert.triggered_at && (
                      <p className="text-xs text-emerald-400 mt-1">
                        Triggered {new Date(alert.triggered_at).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => handleToggleAlert(alert)}
                    className={`p-2 rounded-lg transition-colors ${alert.is_active ? 'text-primary hover:bg-primary/10' : 'text-text-muted hover:bg-surface-3'}`}
                    title={alert.is_active ? 'Pause Alert' : 'Resume Alert'}
                  >
                    {alert.is_active ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                  </button>
                  <button
                    onClick={() => handleDeleteAlert(alert.id)}
                    className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                    title="Delete Alert"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Alert Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-surface-0/90 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="glass-panel w-full max-w-md rounded-[2rem] p-8 border border-surface-3 animate-scale-in">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-text-main">Create Price Alert</h2>
              <button onClick={() => setShowAddModal(false)} className="p-2 hover:bg-surface-2 rounded-lg transition-colors">
                <X size={20} className="text-text-muted" />
              </button>
            </div>

            <form onSubmit={handleAddAlert} className="space-y-5">
              <div className="relative">
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Symbol {isSearching && <span className="text-primary animate-pulse">Searching...</span>}
                </label>
                <div className="relative">
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setNewAlert({ ...newAlert, symbol: e.target.value });
                    }}
                    placeholder="RELIANCE, TCS, NIFTY"
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl pl-11 pr-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                    required
                  />
                </div>
                {searchResults.length > 0 && (
                  <div className="absolute top-full left-0 w-full mt-2 bg-surface-1 border border-surface-3 rounded-xl shadow-2xl z-50 overflow-hidden">
                    {searchResults.map((res: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3 hover:bg-surface-2 cursor-pointer border-b border-surface-3/50 last:border-none transition-colors"
                        onClick={() => {
                          setNewAlert({ ...newAlert, symbol: res.symbol });
                          setSearchQuery(res.symbol);
                          setSearchResults([]);
                        }}
                      >
                        <p className="font-bold text-text-main text-sm">{res.symbol}</p>
                        <p className="text-xs text-text-muted truncate">{res.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Condition</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['above', 'below', 'percent_change'] as const).map(cond => (
                    <button
                      key={cond}
                      type="button"
                      onClick={() => setNewAlert({ ...newAlert, condition: cond })}
                      className={`py-3 rounded-xl text-sm font-medium transition-all ${newAlert.condition === cond ? 'bg-primary text-surface-0' : 'bg-surface-2 text-text-muted hover:text-text-main border border-surface-3'}`}
                    >
                      {cond === 'above' ? <TrendingUp size={16} className="mx-auto mb-1" /> : cond === 'below' ? <TrendingDown size={16} className="mx-auto mb-1" /> : <AlertCircle size={16} className="mx-auto mb-1" />}
                      {cond === 'above' ? 'Above' : cond === 'below' ? 'Below' : '% Change'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  {newAlert.condition === 'percent_change' ? 'Percentage (%)' : 'Price (₹)'}
                </label>
                <input
                  type="number"
                  value={newAlert.threshold}
                  onChange={(e) => setNewAlert({ ...newAlert, threshold: e.target.value })}
                  placeholder={newAlert.condition === 'percent_change' ? '5' : '2500'}
                  step={newAlert.condition === 'percent_change' ? '0.5' : '1'}
                  className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                  required
                />
                <p className="text-xs text-text-muted mt-2">
                  {newAlert.condition === 'percent_change' 
                    ? 'Alert when price changes by this percentage' 
                    : `Alert when ${newAlert.symbol || 'stock'} goes ${newAlert.condition} this price`}
                </p>
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold transition-all shadow-lg shadow-primary/20"
              >
                Create Alert
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PriceAlertManager;