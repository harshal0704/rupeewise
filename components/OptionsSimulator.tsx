import React, { useState, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, ComposedChart } from 'recharts';
import { TrendingUp, TrendingDown, Target, AlertTriangle, Info, Calculator, ArrowLeft, Zap } from 'lucide-react';

interface OptionPosition {
  type: 'call' | 'put';
  position: 'long' | 'short';
  strike: number;
  premium: number;
  quantity: number;
}

const OptionsSimulator: React.FC = () => {
  const [spotPrice, setSpotPrice] = useState(24500);
  const [positions, setPositions] = useState<OptionPosition[]>([]);
  const [newPosition, setNewPosition] = useState<OptionPosition>({
    type: 'call',
    position: 'long',
    strike: 24500,
    premium: 150,
    quantity: 1
  });

  const atmStrike = Math.round(spotPrice / 100) * 100;
  const strikes = useMemo(() => {
    const s: number[] = [];
    for (let i = -10; i <= 10; i++) {
      s.push(atmStrike + i * 100);
    }
    return s.sort((a, b) => a - b);
  }, [spotPrice]);

  const addPosition = () => {
    if (newPosition.strike > 0 && newPosition.premium > 0) {
      setPositions([...positions, { ...newPosition }]);
    }
  };

  const removePosition = (index: number) => {
    setPositions(positions.filter((_, i) => i !== index));
  };

  const payoffData = useMemo(() => {
    const minStrike = Math.min(...positions.map(p => p.strike));
    const maxStrike = Math.max(...positions.map(p => p.strike));
    const minPrice = Math.max(0, minStrike - 2000);
    const maxPrice = maxStrike + 2000;
    const step = (maxPrice - minPrice) / 100;

    const data = [];
    for (let price = minPrice; price <= maxPrice; price += step) {
      const point: any = { price: Math.round(price) };
      let totalPnL = 0;

      positions.forEach(pos => {
        let pnl = 0;
        if (pos.type === 'call') {
          const intrinsic = Math.max(0, price - pos.strike);
          if (pos.position === 'long') {
            pnl = (intrinsic - pos.premium) * pos.quantity * 25;
          } else {
            pnl = (pos.premium - intrinsic) * pos.quantity * 25;
          }
        } else {
          const intrinsic = Math.max(0, pos.strike - price);
          if (pos.position === 'long') {
            pnl = (intrinsic - pos.premium) * pos.quantity * 25;
          } else {
            pnl = (pos.premium - intrinsic) * pos.quantity * 25;
          }
        }
        totalPnL += pnl;
        point[`${pos.position}_${pos.type}_${pos.strike}`] = Math.round(pnl);
      });

      point.total = Math.round(totalPnL);
      data.push(point);
    }

    return data;
  }, [positions]);

  const stats = useMemo(() => {
    let maxProfit = Infinity;
    let maxLoss = -Infinity;
    let breakevenPoints: number[] = [];
    let premiumOutflows = 0;
    let premiumInflows = 0;

    positions.forEach(pos => {
      const contractPremium = pos.premium * pos.quantity * 25;
      if (pos.position === 'long') {
        premiumOutflows += contractPremium;
        maxLoss = Math.max(maxLoss, -contractPremium);
      } else {
        premiumInflows += contractPremium;
        maxProfit = Math.min(maxProfit, contractPremium);
      }
    });

    return {
      maxProfit: maxProfit === Infinity ? 'Unlimited' : `₹${maxProfit.toLocaleString('en-IN')}`,
      maxLoss: maxLoss === -Infinity ? 'Unlimited' : `₹${Math.abs(maxLoss).toLocaleString('en-IN')}`,
      netPremium: premiumInflows - premiumOutflows,
      breakeven: breakevenPoints
    };
  }, [positions]);

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      <header className="mb-6">
        <h1 className="text-3xl font-bold text-text-main flex items-center gap-3">
          <Zap className="text-secondary" /> Options Simulator
        </h1>
        <p className="text-text-secondary mt-2">Build option strategies and visualize payoff diagrams at expiration.</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Position Builder */}
        <div className="lg:col-span-1">
          <div className="glass-panel p-6 rounded-2xl">
            <h3 className="text-lg font-bold text-text-main mb-6 flex items-center gap-2">
              <Calculator size={20} className="text-primary" /> Position Builder
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Spot Price (Nifty)</label>
                <div className="relative">
                  <input
                    type="number"
                    value={spotPrice}
                    onChange={(e) => setSpotPrice(parseInt(e.target.value) || 0)}
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted">₹</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Type</label>
                  <div className="flex rounded-xl overflow-hidden border border-surface-3">
                    <button
                      onClick={() => setNewPosition({ ...newPosition, type: 'call' })}
                      className={`flex-1 py-2 text-sm font-medium transition-colors ${newPosition.type === 'call' ? 'bg-emerald-500 text-white' : 'bg-surface-2 text-text-muted'}`}
                    >
                      Call
                    </button>
                    <button
                      onClick={() => setNewPosition({ ...newPosition, type: 'put' })}
                      className={`flex-1 py-2 text-sm font-medium transition-colors ${newPosition.type === 'put' ? 'bg-red-500 text-white' : 'bg-surface-2 text-text-muted'}`}
                    >
                      Put
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Position</label>
                  <div className="flex rounded-xl overflow-hidden border border-surface-3">
                    <button
                      onClick={() => setNewPosition({ ...newPosition, position: 'long' })}
                      className={`flex-1 py-2 text-sm font-medium transition-colors ${newPosition.position === 'long' ? 'bg-blue-500 text-white' : 'bg-surface-2 text-text-muted'}`}
                    >
                      Long
                    </button>
                    <button
                      onClick={() => setNewPosition({ ...newPosition, position: 'short' })}
                      className={`flex-1 py-2 text-sm font-medium transition-colors ${newPosition.position === 'short' ? 'bg-orange-500 text-white' : 'bg-surface-2 text-text-muted'}`}
                    >
                      Short
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Strike Price</label>
                <select
                  value={newPosition.strike}
                  onChange={(e) => setNewPosition({ ...newPosition, strike: parseInt(e.target.value) })}
                  className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                >
                  {strikes.map(s => (
                    <option key={s} value={s}>
                      {s.toLocaleString()} {s === atmStrike ? '(ATM)' : s < atmStrike ? '(ITM)' : '(OTM)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Premium (₹)</label>
                  <input
                    type="number"
                    value={newPosition.premium}
                    onChange={(e) => setNewPosition({ ...newPosition, premium: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Qty (Lots)</label>
                  <input
                    type="number"
                    min="1"
                    value={newPosition.quantity}
                    onChange={(e) => setNewPosition({ ...newPosition, quantity: parseInt(e.target.value) || 1 })}
                    className="w-full bg-surface-2 border border-surface-3 rounded-xl px-4 py-3 text-text-main focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <div className="p-3 bg-surface-2 rounded-xl border border-surface-3">
                <div className="flex justify-between text-sm">
                  <span className="text-text-muted">Contract Value:</span>
                  <span className="text-text-main font-medium">₹{(newPosition.premium * newPosition.quantity * 25).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <button
                onClick={addPosition}
                className="w-full py-3 bg-primary hover:bg-primary/90 text-surface-0 rounded-xl font-bold transition-all"
              >
                Add Position
              </button>
            </div>
          </div>

          {/* Strategy Quick Add */}
          <div className="glass-panel p-6 rounded-2xl mt-6">
            <h3 className="text-sm font-bold text-text-main mb-4">Quick Strategies</h3>
            <div className="grid grid-cols-2 gap-2">
              {[
                { name: 'Long Call', action: () => setPositions([{ type: 'call', position: 'long', strike: atmStrike, premium: spotPrice * 0.02, quantity: 1 }]) },
                { name: 'Long Put', action: () => setPositions([{ type: 'put', position: 'long', strike: atmStrike, premium: spotPrice * 0.02, quantity: 1 }]) },
                { name: 'Covered Call', action: () => {} },
                { name: 'Straddle', action: () => setPositions([
                  { type: 'call', position: 'long', strike: atmStrike, premium: spotPrice * 0.02, quantity: 1 },
                  { type: 'put', position: 'long', strike: atmStrike, premium: spotPrice * 0.02, quantity: 1 }
                ]) },
                { name: 'Strangle', action: () => setPositions([
                  { type: 'call', position: 'long', strike: atmStrike + 100, premium: spotPrice * 0.015, quantity: 1 },
                  { type: 'put', position: 'long', strike: atmStrike - 100, premium: spotPrice * 0.015, quantity: 1 }
                ]) },
                { name: 'Bull Spread', action: () => setPositions([
                  { type: 'call', position: 'long', strike: atmStrike, premium: spotPrice * 0.02, quantity: 1 },
                  { type: 'call', position: 'short', strike: atmStrike + 200, premium: spotPrice * 0.01, quantity: 1 }
                ]) },
              ].map(strategy => (
                <button
                  key={strategy.name}
                  onClick={strategy.action}
                  className="p-2 bg-surface-2 hover:bg-surface-3 rounded-lg text-xs font-medium text-text-secondary hover:text-text-main transition-colors border border-surface-3"
                >
                  {strategy.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Chart Area */}
        <div className="lg:col-span-2 space-y-6">
          {/* Payoff Chart */}
          <div className="glass-panel p-6 rounded-2xl">
            <h3 className="text-lg font-bold text-text-main mb-4 flex items-center gap-2">
              <TrendingUp size={20} className="text-emerald-400" /> Payoff at Expiration
            </h3>
            {positions.length === 0 ? (
              <div className="h-[300px] flex items-center justify-center text-text-muted border-2 border-dashed border-surface-3 rounded-xl">
                <div className="text-center">
                  <Calculator size={48} className="mx-auto mb-3 opacity-30" />
                  <p>Add positions to see the payoff diagram</p>
                </div>
              </div>
            ) : (
              <div className="h-[350px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={payoffData} margin={{ top: 10, right: 30, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                    <XAxis 
                      dataKey="price" 
                      stroke="#64748b"
                      tick={{ fill: '#94a3b8', fontSize: 12 }}
                      tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`}
                    />
                    <YAxis 
                      stroke="#64748b"
                      tick={{ fill: '#94a3b8', fontSize: 12 }}
                      tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`}
                    />
                    <Tooltip 
                      formatter={(value: number) => [`₹${value.toLocaleString('en-IN')}`, 'P&L']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px' }}
                      labelFormatter={(label) => `Spot: ₹${label.toLocaleString()}`}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="total" 
                      name="Total P&L" 
                      stroke="#d4a853" 
                      strokeWidth={3}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="flex items-center gap-2 mt-4 text-xs text-text-muted">
              <Info size={14} />
              <span>Green zone = Profit | Red zone = Loss | Based on expiration payoff (25x multiplier)</span>
            </div>
          </div>

          {/* Position List & Stats */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Active Positions */}
            <div className="glass-panel p-6 rounded-2xl">
              <h3 className="text-lg font-bold text-text-main mb-4">Active Positions</h3>
              {positions.length === 0 ? (
                <p className="text-text-muted text-sm text-center py-8">No positions added</p>
              ) : (
                <div className="space-y-3">
                  {positions.map((pos, idx) => (
                    <div key={idx} className="p-3 bg-surface-2 rounded-xl border border-surface-3 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <span className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold ${pos.position === 'long' ? 'bg-blue-500/20 text-blue-400' : 'bg-orange-500/20 text-orange-400'}`}>
                          {pos.position === 'long' ? 'L' : 'S'}
                        </span>
                        <div>
                          <p className="font-bold text-text-main text-sm">
                            {pos.type.toUpperCase()} @ {pos.strike.toLocaleString()}
                          </p>
                          <p className="text-xs text-text-muted">
                            {pos.quantity} lot{pos.quantity > 1 ? 's' : ''} × ₹{pos.premium}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => removePosition(idx)}
                        className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Risk/Reward Stats */}
            <div className="glass-panel p-6 rounded-2xl">
              <h3 className="text-lg font-bold text-text-main mb-4">Risk/Reward Summary</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
                    <div className="flex items-center gap-2 mb-2">
                      <TrendingUp size={16} className="text-emerald-400" />
                      <span className="text-xs text-emerald-400 uppercase font-bold">Max Profit</span>
                    </div>
                    <p className="text-xl font-bold text-emerald-400">{stats.maxProfit}</p>
                  </div>
                  <div className="p-4 bg-red-500/10 rounded-xl border border-red-500/20">
                    <div className="flex items-center gap-2 mb-2">
                      <TrendingDown size={16} className="text-red-400" />
                      <span className="text-xs text-red-400 uppercase font-bold">Max Loss</span>
                    </div>
                    <p className="text-xl font-bold text-red-400">{stats.maxLoss}</p>
                  </div>
                </div>

                <div className="p-4 bg-surface-2 rounded-xl">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-text-muted">Net Premium</span>
                    <span className={`font-bold ${stats.netPremium >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {stats.netPremium >= 0 ? '+' : ''}₹{Math.abs(stats.netPremium).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-muted">
                    <AlertTriangle size={12} />
                    <span>{stats.netPremium >= 0 ? 'Credit received' : 'Debit paid'} to open position</span>
                  </div>
                </div>

                <div className="p-4 bg-amber-500/10 rounded-xl border border-amber-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Target size={16} className="text-amber-400" />
                    <span className="text-xs text-amber-400 uppercase font-bold">Risk:Reward</span>
                  </div>
                  <p className="text-lg font-bold text-text-main">
                    {stats.maxProfit === 'Unlimited' || stats.maxLoss === 'Unlimited' 
                      ? 'N/A' 
                      : `1:${Math.abs(parseInt(stats.maxProfit.replace(/[^0-9]/g, '')) / parseInt(stats.maxLoss.replace(/[^0-9]/g, ''))).toFixed(2)}`}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OptionsSimulator;