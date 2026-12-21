import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  FileText,
  LayoutDashboard,
  LineChart,
  PiggyBank,
  Search,
  Settings,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { formatINR } from '../../lib/format';
import { registerBackHandler } from '../../lib/native';

interface RouteEntry {
  label: string;
  path: string;
  keywords: string;
  icon: React.ReactNode;
}

const ROUTES: RouteEntry[] = [
  { label: 'Home', path: '/', keywords: 'dashboard net worth safe to spend', icon: <LayoutDashboard size={16} /> },
  { label: 'Money Hub', path: '/expenses', keywords: 'expenses transactions budgets recurring splits', icon: <Wallet size={16} /> },
  { label: 'Goals & Planning', path: '/goals', keywords: 'goals pots fire emi loans ctc', icon: <Target size={16} /> },
  { label: 'Tax Advisor', path: '/tax', keywords: 'tax itr hra ltcg harvesting', icon: <FileText size={16} /> },
  { label: 'Invest Hub', path: '/stocks', keywords: 'markets stocks mutual funds news screener', icon: <LineChart size={16} /> },
  { label: 'Portfolio', path: '/portfolio', keywords: 'holdings investments xirr', icon: <TrendingUp size={16} /> },
  { label: 'Watchlist', path: '/watchlist', keywords: 'watchlist alerts', icon: <PiggyBank size={16} /> },
  { label: 'Simulator', path: '/invest', keywords: 'backtest monte carlo simulation', icon: <TrendingUp size={16} /> },
  { label: 'AI Coach', path: '/coach', keywords: 'ai chat coach assistant', icon: <Bot size={16} /> },
  { label: 'Academy', path: '/learn', keywords: 'learn courses quiz', icon: <Target size={16} /> },
  { label: 'Settings', path: '/settings', keywords: 'settings preferences theme export delete', icon: <Settings size={16} /> },
];

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const unregister = registerBackHandler(() => {
      onClose();
      return true;
    });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      unregister();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res: any = await api.market.search(q);
        if (!cancelled) setResults(Array.isArray(res?.results) ? res.results.slice(0, 8) : []);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, open]);

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ROUTES;
    return ROUTES.filter(
      (route) =>
        route.label.toLowerCase().includes(q) || route.keywords.includes(q)
    );
  }, [query]);

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-start justify-center p-4 pt-[10vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-3xl border border-surface-3 bg-surface-1 shadow-2xl overflow-hidden animate-fade-in-down">
        <div className="flex items-center gap-3 border-b border-surface-3 px-4 py-3">
          <Search size={18} className="text-text-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages, NSE/BSE stocks, mutual funds…"
            className="flex-1 bg-transparent text-sm text-text-main placeholder:text-text-dim outline-none"
          />
          <button
            type="button"
            aria-label="Close command palette"
            onClick={onClose}
            className="text-text-muted hover:text-text-main"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {filteredRoutes.length > 0 && (
            <div className="mb-2">
              <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Pages
              </p>
              {filteredRoutes.map((route) => (
                <button
                  key={route.path + route.label}
                  type="button"
                  onClick={() => go(route.path)}
                  className="w-full rounded-xl px-3 py-2.5 flex items-center gap-3 text-left text-sm text-text-main hover:bg-surface-2"
                >
                  <span className="text-primary">{route.icon}</span>
                  {route.label}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <p className="px-3 py-3 text-xs text-text-muted">Searching markets…</p>
          )}

          {!loading && results.length > 0 && (
            <div>
              <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Markets & Mutual Funds
              </p>
              {results.map((item, index) => {
                const symbol = item.symbol ?? item.schemeCode ?? '';
                const isFund = item.assetType === 'mf' || item.type === 'mf' || item.schemeCode;
                const path = isFund
                  ? `/stocks?mf=${encodeURIComponent(String(symbol))}`
                  : `/stock/${encodeURIComponent(String(item.yahooSymbol ?? symbol))}`;
                return (
                  <button
                    key={`${symbol}-${index}`}
                    type="button"
                    onClick={() => go(path)}
                    className="w-full rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-main truncate">
                        {item.symbol ?? item.schemeCode}
                      </p>
                      <p className="text-xs text-text-muted truncate">{item.name ?? item.schemeName}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] uppercase rounded-full bg-surface-2 px-2 py-0.5 text-text-muted">
                        {item.exchange ?? (isFund ? 'AMFI' : 'NSE')}
                      </span>
                      {typeof item.price === 'number' && (
                        <p className="mt-1 text-xs text-text-secondary">
                          {formatINR(item.price, {
                            currency: item.currency === 'USD' ? 'USD' : 'INR',
                          })}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {!loading && query.trim().length >= 2 && results.length === 0 && filteredRoutes.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-text-muted">
              No matches for “{query.trim()}”.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
