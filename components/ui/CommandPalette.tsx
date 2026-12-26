import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BellRing,
  BookOpen,
  Bot,
  Briefcase,
  CornerDownLeft,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LineChart,
  Search,
  Settings,
  Smartphone,
  Target,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../../services/api';
import type { SearchResultItem } from '../../lib/uiTypes';
import { formatINR } from '../../lib/format';
import { registerBackHandler } from '../../lib/native';

interface RouteEntry {
  label: string;
  path: string;
  keywords: string;
  icon: React.ReactNode;
}

const ROUTES: RouteEntry[] = [
  {
    label: 'Dashboard',
    path: '/',
    keywords: 'home dashboard net worth safe to spend pulse',
    icon: <LayoutDashboard size={16} />,
  },
  {
    label: 'Expense Book',
    path: '/expenses',
    keywords: 'money hub expenses transactions budgets recurring splits upi',
    icon: <Wallet size={16} />,
  },
  {
    label: 'Goals & Planning',
    path: '/goals',
    keywords: 'goals pots fire emi loans ctc planning',
    icon: <Target size={16} />,
  },
  {
    label: 'Tax Advisor',
    path: '/tax',
    keywords: 'tax itr hra ltcg harvesting regime',
    icon: <FileText size={16} />,
  },
  {
    label: 'Market Hub',
    path: '/stocks',
    keywords: 'markets stocks mutual funds news screener invest',
    icon: <LineChart size={16} />,
  },
  {
    label: 'Market Pulse',
    path: '/watchlist',
    keywords: 'watchlist pulse alerts quotes sparklines',
    icon: <Activity size={16} />,
  },
  {
    label: 'Portfolio',
    path: '/portfolio',
    keywords: 'holdings investments xirr tradebook',
    icon: <Briefcase size={16} />,
  },
  {
    label: 'Invest Simulator',
    path: '/invest',
    keywords: 'simulator backtest monte carlo sip simulation',
    icon: <TrendingUp size={16} />,
  },
  {
    label: 'Paper Trading',
    path: '/paper-trading',
    keywords: 'paper trading journal trades pnl expectancy',
    icon: <BookOpen size={16} />,
  },
  {
    label: 'Options Lab',
    path: '/options',
    keywords: 'options payoff straddle call put simulator',
    icon: <Zap size={16} />,
  },
  {
    label: 'Price Alerts',
    path: '/alerts',
    keywords: 'alerts price notifications triggers',
    icon: <BellRing size={16} />,
  },
  {
    label: 'Academy',
    path: '/learn',
    keywords: 'learn courses quiz tutor academy curriculum',
    icon: <GraduationCap size={16} />,
  },
  {
    label: 'AI Coach',
    path: '/coach',
    keywords: 'ai chat coach assistant advisor',
    icon: <Bot size={16} />,
  },
  {
    label: 'Settings',
    path: '/settings',
    keywords: 'settings preferences theme export delete profile',
    icon: <Settings size={16} />,
  },
];

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const unregister = registerBackHandler(() => {
      onClose();
      return true;
    });
    return () => {
      window.clearTimeout(timer);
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
        const res = await api.market.search(q);
        const list = (res as { results?: SearchResultItem[] }).results;
        if (!cancelled) setResults(Array.isArray(list) ? list.slice(0, 8) : []);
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
      (route) => route.label.toLowerCase().includes(q) || route.keywords.includes(q)
    );
  }, [query]);

  const marketItems = useMemo(
    () =>
      results.map((item, index) => {
        const symbol = item.symbol ?? item.schemeCode ?? '';
        const isFund = item.assetType === 'mf' || item.type === 'mf' || item.schemeCode;
        const path = isFund
          ? `/stocks?mf=${encodeURIComponent(String(symbol))}`
          : `/stock/${encodeURIComponent(String(item.yahooSymbol ?? symbol))}`;
        return { item, symbol, isFund, path, key: `${symbol}-${index}` };
      }),
    [results]
  );

  const totalItems = filteredRoutes.length + marketItems.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [query, results.length]);

  useEffect(() => {
    if (activeIndex > totalItems - 1) {
      setActiveIndex(totalItems > 0 ? totalItems - 1 : 0);
    }
  }, [activeIndex, totalItems]);

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown') {
        if (!totalItems) return;
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % totalItems);
        return;
      }
      if (event.key === 'ArrowUp') {
        if (!totalItems) return;
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + totalItems) % totalItems);
        return;
      }
      if (event.key === 'Enter' && totalItems > 0) {
        const route = filteredRoutes[activeIndex];
        if (route) {
          event.preventDefault();
          go(route.path);
          return;
        }
        const market = marketItems[activeIndex - filteredRoutes.length];
        if (market) {
          event.preventDefault();
          go(market.path);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, totalItems, activeIndex, filteredRoutes, marketItems]);

  useEffect(() => {
    if (!open) return;
    const active = document.querySelector('[data-cmd-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open, results]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center bg-black/65 p-4 pt-[9vh] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="glass-panel w-full max-w-2xl overflow-hidden rounded-[1.5rem] border-surface-3 bg-surface-1 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.75)] animate-fade-in-down">
        <div className="flex items-center gap-3 border-b border-surface-3/70 px-4 py-3.5">
          <Search size={18} className="shrink-0 text-primary" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages, NSE/BSE stocks, mutual funds…"
            aria-label="Search pages and markets"
            className="flex-1 border-none bg-transparent text-sm text-text-main outline-none placeholder:text-text-muted"
          />
          {loading && (
            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-surface-3 border-t-primary" />
          )}
          <button
            type="button"
            aria-label="Close command palette"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            <X size={17} />
          </button>
        </div>

        <div className="custom-scrollbar max-h-[58vh] overflow-y-auto p-2">
          {filteredRoutes.length > 0 && (
            <div className="mb-2">
              <p className="px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-text-muted">
                Pages
              </p>
              {filteredRoutes.map((route, index) => {
                const active = activeIndex === index;
                return (
                  <button
                    key={route.path + route.label}
                    type="button"
                    data-cmd-active={active}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => go(route.path)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? 'border-primary/25 bg-primary/10 text-text-main'
                        : 'border-transparent text-text-secondary hover:bg-surface-2 hover:text-text-main'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        active
                          ? 'border-primary/30 bg-primary/15 text-primary'
                          : 'border-surface-3/70 bg-surface-2 text-text-muted'
                      }`}
                    >
                      {route.icon}
                    </span>
                    <span className="flex-1 truncate font-medium">{route.label}</span>
                    {active && <CornerDownLeft size={13} className="shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          )}

          {!loading && marketItems.length > 0 && (
            <div>
              <p className="px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-text-muted">
                Markets & Mutual Funds
              </p>
              {marketItems.map(({ item, symbol, isFund, path, key }, index) => {
                const itemIndex = filteredRoutes.length + index;
                const active = activeIndex === itemIndex;
                return (
                  <button
                    key={key}
                    type="button"
                    data-cmd-active={active}
                    onMouseEnter={() => setActiveIndex(itemIndex)}
                    onClick={() => go(path)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-primary/25 bg-primary/10'
                        : 'border-transparent hover:bg-surface-2'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-text-main">
                        {item.symbol ?? item.schemeCode}
                      </p>
                      <p className="truncate text-xs text-text-muted">
                        {item.name ?? item.schemeName}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="rounded-full border border-surface-3/70 bg-surface-2 px-2 py-0.5 text-[10px] uppercase text-text-muted">
                        {item.exchange ?? (isFund ? 'AMFI' : 'NSE')}
                      </span>
                      {typeof item.price === 'number' && (
                        <p className="mt-1 text-xs tabular-nums text-text-secondary">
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

          {!loading && totalItems === 0 && (
            <div className="flex flex-col items-center px-3 py-10 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-surface-3 bg-surface-2 text-text-muted">
                <Search size={19} />
              </div>
              <p className="text-sm font-semibold text-text-secondary">
                No matches for “{query.trim()}”
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Try a page name, stock symbol or mutual fund.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-surface-3/70 bg-surface-2/30 px-4 py-2.5 text-[10px] font-medium text-text-muted">
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border border-surface-3 bg-surface-2 px-1.5 py-0.5 font-mono text-[10px]">
              ↑↓
            </kbd>
            Navigate
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border border-surface-3 bg-surface-2 px-1.5 py-0.5 font-mono text-[10px]">
              ↵
            </kbd>
            Open
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border border-surface-3 bg-surface-2 px-1.5 py-0.5 font-mono text-[10px]">
              esc
            </kbd>
            Close
          </span>
          <span className="ml-auto hidden text-text-muted sm:inline">
            {filteredRoutes.length} pages · live market search
          </span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
