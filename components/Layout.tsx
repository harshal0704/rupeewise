import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  Bot,
  Briefcase,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Home,
  LayoutDashboard,
  LineChart,
  LogOut,
  MessageSquareText,
  Moon,
  MoreHorizontal,
  Search,
  Settings,
  Smartphone,
  Sun,
  Target,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useTheme } from '../context/ThemeContext';
import { MarketStatusPill } from './ui/MarketStatusPill';
import CommandPalette from './ui/CommandPalette';
import { Sheet } from './ui/Sheet';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Logo } from './Logo';
import { triggerHaptic } from '../lib/native';
import { formatDateIST, timeAgoIST } from '../lib/format';
import { useFocusTrap } from '../lib/useFocusTrap';

interface NavItem {
  path: string;
  icon: React.ElementType;
  label: string;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Overview',
    items: [{ path: '/', icon: LayoutDashboard, label: 'Dashboard' }],
  },
  {
    label: 'Money',
    items: [
      { path: '/expenses', icon: Smartphone, label: 'Expense Book' },
      { path: '/goals', icon: Target, label: 'Goals & Planning' },
      { path: '/tax', icon: FileText, label: 'Tax Advisor' },
    ],
  },
  {
    label: 'Markets',
    items: [
      { path: '/stocks', icon: LineChart, label: 'Market Hub' },
      { path: '/watchlist', icon: Activity, label: 'Market Pulse' },
      { path: '/portfolio', icon: Briefcase, label: 'Portfolio' },
      { path: '/invest', icon: TrendingUp, label: 'Invest Simulator' },
      { path: '/paper-trading', icon: BookOpen, label: 'Paper Trading' },
      { path: '/options', icon: Zap, label: 'Options Sim' },
      { path: '/alerts', icon: BellRing, label: 'Price Alerts' },
    ],
  },
  {
    label: 'Learn & Plan',
    items: [
      { path: '/learn', icon: GraduationCap, label: 'Academy' },
      { path: '/coach', icon: MessageSquareText, label: 'AI Coach' },
      { path: '/settings', icon: Settings, label: 'Settings' },
    ],
  },
];

const DOCK_NAV: NavItem[] = [
  { path: '/', icon: Home, label: 'Home' },
  { path: '/stocks', icon: LineChart, label: 'Markets' },
  { path: '/goals', icon: Target, label: 'Goals' },
  { path: '/coach', icon: Bot, label: 'Coach' },
];

function isActivePath(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/';
  if (path === '/stocks') {
    return pathname === '/stocks' || pathname.startsWith('/stock/');
  }
  if (path === '/invest') {
    return (
      pathname === '/invest' ||
      pathname.startsWith('/invest/') ||
      pathname === '/simulation-summary'
    );
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}

const SidebarLink: React.FC<{
  to: string;
  icon: React.ElementType;
  label: string;
  active: boolean;
  collapsed?: boolean;
  onClick?: () => void;
}> = ({ to, icon: Icon, label, active, collapsed = false, onClick }) => (
  <Link
    to={to}
    onClick={onClick}
    title={collapsed ? label : undefined}
    aria-current={active ? 'page' : undefined}
    className={`group relative mx-3 flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-[color,background-color,border-color,box-shadow] duration-200 ${
      collapsed ? 'justify-center px-2' : ''
    } ${
      active
        ? 'border-primary/25 bg-gradient-to-r from-primary/20 via-primary/10 to-transparent font-bold text-primary shadow-[0_8px_24px_-12px_var(--primary-glow)]'
        : 'border-transparent text-text-secondary hover:border-surface-3/70 hover:bg-surface-2/70 hover:text-text-main'
    }`}
  >
    {active && (
      <span className="absolute -left-3 top-1/2 h-7 w-[4px] -translate-y-1/2 rounded-r-full bg-primary shadow-[0_0_14px_var(--primary-glow)]" />
    )}
    <Icon
      size={19}
      className={`shrink-0 transition-[transform,color] duration-200 ${
        active
          ? 'scale-105 text-primary drop-shadow-[0_0_8px_var(--primary-glow)]'
          : 'text-text-muted group-hover:scale-105 group-hover:text-text-main'
      }`}
    />
    {!collapsed && <span className="truncate text-[13.5px] tracking-tight">{label}</span>}
  </Link>
);

const SectionLabel: React.FC<{ label: string; collapsed?: boolean }> = ({ label, collapsed }) => {
  if (collapsed) return <div className="mx-5 my-3 border-t border-surface-3/50" />;
  return (
    <div className="px-7 pb-2 pt-5">
      <span className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-text-muted opacity-75">
        {label}
        <span className="h-px flex-1 bg-gradient-to-r from-surface-3 to-transparent" />
      </span>
    </div>
  );
};

const Avatar: React.FC<{
  avatarUrl?: unknown;
  name: string;
  initials: string;
  className?: string;
}> = ({ avatarUrl, name, initials, className = 'h-10 w-10' }) => (
  <>
    {avatarUrl ? (
      <img
        src={String(avatarUrl)}
        alt={name}
        className={`${className} shrink-0 rounded-full border-2 border-surface-3 object-cover`}
      />
    ) : (
      <span
        className={`${className} flex shrink-0 items-center justify-center rounded-full border-2 border-primary/25 bg-primary/10 text-xs font-bold text-primary`}
      >
        {initials || 'R'}
      </span>
    )}
  </>
);

const iconButtonClass = (active = false) =>
  `relative flex h-10 w-10 items-center justify-center rounded-xl border transition-[color,background-color,border-color,box-shadow] duration-200 ${
    active
      ? 'border-primary/40 bg-primary/10 text-primary shadow-[0_0_18px_-6px_var(--primary-glow)]'
      : 'border-transparent text-text-secondary hover:border-surface-3 hover:bg-surface-2 hover:text-text-main'
  }`;

const Layout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('rupeewise_sidebar_collapsed') === '1';
  });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileNotificationsOpen, setMobileNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const closeMobileNotifications = useCallback(() => setMobileNotificationsOpen(false), []);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuCloseRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(sidebarOpen, mobileMenuRef, {
    initialFocusRef: mobileMenuCloseRef,
    onEscape: () => setSidebarOpen(false),
  });

  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, logout, privacyMode, togglePrivacyMode } = useAuth();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    clearAll,
  } = useNotifications();
  const { resolvedIsLight, displayMode, setDisplayMode } = useTheme();

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  useEffect(() => {
    setSidebarOpen(false);
    setNotificationsOpen(false);
    setMobileNotificationsOpen(false);
    setProfileMenuOpen(false);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        setNotificationsOpen(false);
        setMobileNotificationsOpen(false);
        setProfileMenuOpen(false);
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen]);

  useEffect(() => {
    if (!notificationsOpen && !profileMenuOpen) return;
    const closeMenus = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-shell-menu]')) return;
      setNotificationsOpen(false);
      setProfileMenuOpen(false);
    };
    window.addEventListener('mousedown', closeMenus);
    return () => window.removeEventListener('mousedown', closeMenus);
  }, [notificationsOpen, profileMenuOpen]);

  const displayName = profile?.fullName || user?.name || user?.email?.split('@')[0] || 'Friend';
  const initials = String(displayName)
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem('rupeewise_sidebar_collapsed', next ? '1' : '0');
      return next;
    });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/welcome', { replace: true });
  };

  const handleNav = () => {
    void triggerHaptic('light');
  };

  const toggleDisplayMode = () => {
    setDisplayMode(resolvedIsLight ? 'dark' : 'light');
  };

  const renderSidebarContent = (compact: boolean) => (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={`relative flex shrink-0 items-center border-b border-surface-3/50 py-5 ${
          compact ? 'justify-center px-3' : 'gap-3 px-5'
        }`}
      >
        <Link
          to="/"
          onClick={handleNav}
          title="RupeeWise home"
          className="flex min-w-0 items-center gap-3"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
            <Logo size={compact ? 26 : 28} />
          </span>
          {!compact && (
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[17px] font-black leading-tight tracking-tight text-text-main">
                Rupee<span className="text-primary">Wise</span>
              </span>
              <span className="text-[9px] font-bold uppercase tracking-[0.22em] text-text-muted">
                Cortex AI
              </span>
            </span>
          )}
        </Link>
        {!compact && (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-transparent text-text-muted transition-colors hover:border-surface-3 hover:bg-surface-2 hover:text-text-main"
          >
            <ChevronsLeft size={17} />
          </button>
        )}
      </div>

      <nav
        aria-label="Primary"
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-clip py-1"
      >
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} className="mb-1">
            <SectionLabel label={section.label} collapsed={compact} />
            <div className="space-y-1">
              {section.items.map((item) => (
                <SidebarLink
                  key={item.path}
                  to={item.path}
                  icon={item.icon}
                  label={item.label}
                  active={isActivePath(location.pathname, item.path)}
                  collapsed={compact}
                  onClick={handleNav}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-surface-3/50 bg-surface-1/40 p-3">
        {compact ? (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-surface-3/70 bg-surface-2/50 text-text-muted transition-colors hover:border-primary/30 hover:text-primary"
            >
              <ChevronsRight size={17} />
            </button>
            <Link to="/settings" title={displayName} className="relative">
              <Avatar
                avatarUrl={profile?.avatarUrl}
                name={String(displayName)}
                initials={initials}
                className="h-10 w-10"
              />
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface-1 bg-success shadow-[0_0_8px_var(--success)]" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-error/10 hover:text-error"
            >
              <LogOut size={16} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-2xl border border-surface-3/60 bg-surface-2/40 p-2">
            <Link
              to="/settings"
              onClick={handleNav}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 transition-colors hover:bg-surface-2"
            >
              <span className="relative shrink-0">
                <Avatar
                  avatarUrl={profile?.avatarUrl}
                  name={String(displayName)}
                  initials={initials}
                  className="h-10 w-10"
                />
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface-1 bg-success shadow-[0_0_8px_var(--success)]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-text-main">
                  {displayName}
                </span>
                <span className="block truncate text-[11px] font-medium text-text-muted">
                  {user?.email}
                </span>
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-xl p-2 text-text-muted transition-colors hover:bg-error/10 hover:text-error"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const notificationList = (
    <div className="space-y-2">
      {notifications.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center text-text-muted">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-surface-3 bg-surface-2 text-primary/60 shadow-inner">
            <Bell size={22} />
          </div>
          <p className="text-sm font-bold text-text-secondary">All caught up!</p>
          <p className="mt-1 text-xs">No new notifications</p>
        </div>
      ) : (
        notifications.map((notification) => (
          <div
            key={notification.id}
            className={`rounded-2xl border p-3.5 transition-colors ${
              notification.read
                ? 'border-surface-3/70 bg-surface-1/60 hover:bg-surface-2/60'
                : 'border-primary/25 bg-primary/[0.06]'
            }`}
          >
            <button
              type="button"
              onClick={() => markAsRead(notification.id)}
              className="w-full text-left"
            >
              <div className="flex items-start gap-2.5">
                <span
                  className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                    notification.read
                      ? 'bg-surface-4'
                      : 'bg-primary shadow-[0_0_8px_var(--primary-glow)]'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-bold leading-snug text-text-main">
                      {notification.title}
                    </p>
                    <span className="shrink-0 text-[10px] font-medium text-text-muted">
                      {timeAgoIST(notification.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                    {notification.message}
                  </p>
                </div>
              </div>
            </button>
            {notification.actionUrl && (
              <Link
                to={notification.actionUrl}
                onClick={() => {
                  markAsRead(notification.id);
                  setNotificationsOpen(false);
                }}
                className="ml-5 mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary transition-opacity hover:opacity-80"
              >
                Open <ArrowRight size={12} />
              </Link>
            )}
          </div>
        ))
      )}
    </div>
  );

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-surface-0 font-sans text-text-main transition-colors duration-300">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to content
      </a>
      {/* Ambient background blobs */}
      <div className="pointer-events-none fixed left-[-10%] top-[-10%] h-[500px] w-[500px] rounded-full bg-primary/10 blur-[150px]" />
      <div className="pointer-events-none fixed bottom-[-10%] right-[-10%] h-[400px] w-[400px] rounded-full bg-secondary/10 blur-[120px]" />

      {/* Desktop floating glass sidebar */}
      <aside
        className={`glass-panel shell-panel fixed left-0 top-0 z-30 m-4 hidden h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-[2rem] border-surface-3 transition-[width] duration-300 ease-out md:flex ${
          collapsed ? 'w-[88px]' : 'w-[272px]'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile full-screen menu */}
      {sidebarOpen && (
        <div
          ref={mobileMenuRef}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-[90] flex flex-col bg-surface-0/95 backdrop-blur-2xl animate-fade-in md:hidden"
        >
          <div className="flex items-center justify-between px-5 pb-4 pt-[max(env(safe-area-inset-top),16px)]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
                <Logo size={24} />
              </span>
              <div className="flex flex-col leading-none">
                <span className="text-base font-black tracking-tight">
                  Rupee<span className="text-primary">Wise</span>
                </span>
                <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.2em] text-text-muted">
                  Cortex AI
                </span>
              </div>
            </div>
            <button
              ref={mobileMenuCloseRef}
              type="button"
              aria-label="Close menu"
              onClick={() => setSidebarOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-surface-3 bg-surface-2/70 text-text-secondary transition-colors hover:text-text-main"
            >
              <X size={18} />
            </button>
          </div>

          <div className="custom-scrollbar overscroll-contain flex-1 overflow-y-auto pb-10">
            <Link
              to="/settings"
              onClick={() => {
                handleNav();
                setSidebarOpen(false);
              }}
              className="mx-4 flex items-center gap-3 rounded-2xl border border-surface-3/70 bg-surface-1/70 p-3"
            >
              <Avatar
                avatarUrl={profile?.avatarUrl}
                name={String(displayName)}
                initials={initials}
                className="h-11 w-11"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-text-main">{displayName}</p>
                <p className="truncate text-[11px] text-text-muted">{user?.email}</p>
              </div>
              <Settings size={17} className="shrink-0 text-text-muted" />
            </Link>

            <div>
              <nav aria-label="Primary" className="mt-2">
                {NAV_SECTIONS.map((section) => (
                  <div key={section.label} className="mb-1">
                    <SectionLabel label={section.label} />
                    <div className="space-y-1">
                      {section.items.map((item) => (
                        <SidebarLink
                          key={item.path}
                          to={item.path}
                          icon={item.icon}
                          label={item.label}
                          active={isActivePath(location.pathname, item.path)}
                          onClick={() => {
                            handleNav();
                            setSidebarOpen(false);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </nav>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mx-5 mt-5 flex w-[calc(100%-2.5rem)] items-center justify-center gap-3 rounded-2xl border border-error/25 bg-error/5 px-4 py-3.5 text-sm font-bold text-error shadow-lg shadow-error/5 transition-colors hover:bg-error/10"
            >
              <LogOut size={18} /> Sign out
            </button>
          </div>
        </div>
      )}

      {/* Mobile glass header */}
      <header className="glass-panel shell-panel fixed inset-x-0 top-0 z-40 flex items-center justify-between rounded-none border-x-0 border-t-0 border-b border-surface-3 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] md:hidden">
        <Link to="/" onClick={handleNav} className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
            <Logo size={24} />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-black tracking-tight">
              Rupee<span className="text-primary">Wise</span>
            </span>
            <span className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.2em] text-text-muted">
              Cortex AI
            </span>
          </span>
        </Link>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            <Search size={18} />
          </button>
          <button
            type="button"
            onClick={togglePrivacyMode}
            aria-label={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
            aria-pressed={privacyMode}
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
              privacyMode
                ? 'bg-primary/10 text-primary'
                : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            {privacyMode ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
          <button
            type="button"
            onClick={toggleDisplayMode}
            aria-label="Toggle light or dark mode"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            {resolvedIsLight ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button
            type="button"
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
            onClick={() => setMobileNotificationsOpen(true)}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface-0 bg-error" />
            )}
          </button>
        </div>
      </header>

      {/* Main column */}
      <main
        id="main-content"
        tabIndex={-1}
        className={`min-h-screen flex-1 p-4 pb-32 pt-[calc(5.25rem+env(safe-area-inset-top))] transition-[margin] duration-300 ease-out focus:outline-none md:px-6 md:pb-10 md:pt-4 ${
          collapsed ? 'md:ml-[104px]' : 'md:ml-[288px]'
        }`}
      >
        {/* Desktop floating topbar */}
        <header className="glass-panel shell-panel sticky top-4 z-20 mb-6 hidden items-center justify-between gap-4 rounded-[1.25rem] border-surface-3 px-4 py-3 md:flex">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open search and command palette"
            className="group flex w-full max-w-md items-center gap-3 rounded-xl border border-surface-3/80 bg-surface-1/70 px-4 py-2.5 text-left text-sm text-text-muted shadow-inner transition-colors hover:border-primary/40 hover:bg-surface-2/60 hover:text-text-secondary"
          >
            <Search
              size={17}
              className="shrink-0 text-text-muted transition-colors group-hover:text-primary"
            />
            <span className="flex-1 truncate">Search features, stocks, mutual funds…</span>
            <kbd className="hidden shrink-0 items-center gap-0.5 rounded-lg border border-surface-3 bg-surface-2 px-2 py-1 text-[10px] font-bold tracking-wider text-text-muted shadow-sm lg:inline-flex">
              {isMac ? '⌘K' : 'Ctrl K'}
            </kbd>
          </button>

          <div className="flex shrink-0 items-center gap-3">
            <MarketStatusPill className="hidden xl:inline-flex" />
            <span className="hidden text-xs font-medium text-text-muted 2xl:block">
              {formatDateIST(new Date(), { time: false })}
            </span>

            <div className="flex items-center gap-1 rounded-2xl border border-surface-3/70 bg-surface-1/60 p-1 shadow-inner">
              <button
                type="button"
                onClick={togglePrivacyMode}
                aria-label={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
                aria-pressed={privacyMode}
                title={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
                className={iconButtonClass(privacyMode)}
              >
                {privacyMode ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              <button
                type="button"
                onClick={toggleDisplayMode}
                aria-label="Toggle light or dark mode"
                title={`Display mode: ${displayMode}`}
                className={iconButtonClass()}
              >
                {resolvedIsLight ? <Moon size={18} /> : <Sun size={18} />}
              </button>

              <div className="relative" data-shell-menu>
                <button
                  type="button"
                  aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                  aria-expanded={notificationsOpen}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setNotificationsOpen((open) => !open);
                    setProfileMenuOpen(false);
                  }}
                  className={iconButtonClass(notificationsOpen)}
                >
                  <Bell size={18} className={unreadCount > 0 ? 'text-text-main' : ''} />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-surface-1 bg-error px-0.5 text-[9px] font-black leading-none text-white shadow-[0_0_8px_var(--error)]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notificationsOpen && (
                  <div
                    role="dialog"
                    aria-label="Notifications"
                    className="glass-panel absolute right-0 top-12 z-50 w-[340px] origin-top-right overflow-hidden rounded-2xl border-surface-3 bg-surface-1 shadow-[0_24px_70px_-18px_rgba(0,0,0,0.65)] animate-scale-in"
                  >
                    <div className="flex items-center justify-between border-b border-surface-3/70 bg-surface-2/40 px-4 py-3.5 backdrop-blur-md">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-text-main">
                        <Bell size={15} className="text-primary" /> Notifications
                        {unreadCount > 0 && (
                          <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-black text-primary">
                            {unreadCount}
                          </span>
                        )}
                      </h3>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => markAllAsRead()}
                          disabled={unreadCount === 0}
                          className="text-[10px] font-bold uppercase tracking-wider text-primary transition-opacity hover:opacity-80 disabled:opacity-40"
                        >
                          Mark read
                        </button>
                        <button
                          type="button"
                          onClick={() => clearAll()}
                          disabled={notifications.length === 0}
                          className="text-[10px] font-bold uppercase tracking-wider text-text-muted transition-colors hover:text-error disabled:opacity-40"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="custom-scrollbar max-h-[360px] overflow-y-auto p-3">
                      {notificationList}
                    </div>
                  </div>
                )}
              </div>

              <span className="mx-0.5 h-6 w-px bg-surface-3" />

              <div className="relative" data-shell-menu>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((open) => !open);
                    setNotificationsOpen(false);
                  }}
                  aria-label="Open profile menu"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  className={`flex h-10 items-center gap-1.5 rounded-xl border px-1.5 pr-2 transition-colors ${
                    profileMenuOpen
                      ? 'border-primary/40 bg-primary/10'
                      : 'border-transparent hover:border-surface-3 hover:bg-surface-2'
                  }`}
                >
                  <Avatar
                    avatarUrl={profile?.avatarUrl}
                    name={String(displayName)}
                    initials={initials}
                    className="h-8 w-8"
                  />
                  <ChevronDown
                    size={14}
                    className={`text-text-muted transition-transform ${
                      profileMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {profileMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Profile menu"
                    className="glass-panel absolute right-0 top-12 z-50 w-64 origin-top-right rounded-2xl border-surface-3 bg-surface-1 p-2 shadow-[0_24px_70px_-18px_rgba(0,0,0,0.65)] animate-scale-in"
                  >
                    <div className="flex items-center gap-3 px-2.5 py-2.5">
                      <Avatar
                        avatarUrl={profile?.avatarUrl}
                        name={String(displayName)}
                        initials={initials}
                        className="h-10 w-10"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-text-main">{displayName}</p>
                        <p className="truncate text-[11px] text-text-muted">{user?.email}</p>
                      </div>
                    </div>
                    <div className="my-1 border-t border-surface-3/70" />
                    <Link
                      to="/settings"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
                    >
                      <Settings size={16} className="text-text-muted" /> Settings & preferences
                    </Link>
                    <Link
                      to="/tax"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
                    >
                      <FileText size={16} className="text-text-muted" /> Tax Advisor
                    </Link>
                    <Link
                      to="/learn"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
                    >
                      <GraduationCap size={16} className="text-text-muted" /> Academy
                    </Link>
                    <div className="my-1 border-t border-surface-3/70" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-error transition-colors hover:bg-error/10"
                    >
                      <LogOut size={16} /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-7xl animate-fade-in-up">
          <ErrorBoundary resetKey={location.pathname} compact>
            <Suspense
              fallback={
                <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-8">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-surface-3 border-t-primary" />
                  <p className="text-xs font-medium text-text-muted">Loading…</p>
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      {/* Mobile bottom dock */}
      <nav aria-label="Primary navigation" className="bottom-dock md:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-1">
          {DOCK_NAV.map((item) => {
            const active = isActivePath(location.pathname, item.path);
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={handleNav}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-2 py-2 transition-[color,background-color,box-shadow] duration-200 ${
                  active
                    ? 'bg-primary/10 text-primary shadow-[inset_0_1px_0_var(--glass-highlight)]'
                    : 'text-text-secondary hover:bg-surface-2/70 hover:text-text-main'
                }`}
              >
                <Icon
                  size={20}
                  className={
                    active ? 'scale-105 drop-shadow-[0_0_8px_var(--primary-glow)]' : ''
                  }
                />
                <span className="text-[10px] font-bold tracking-wide">{item.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-2 py-2 transition-[color,background-color] duration-200 ${
              sidebarOpen
                ? 'bg-primary/10 text-primary'
                : 'text-text-secondary hover:bg-surface-2/70 hover:text-text-main'
            }`}
          >
            {sidebarOpen ? <X size={20} /> : <MoreHorizontal size={20} />}
            <span className="text-[10px] font-bold tracking-wide">Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile notifications sheet */}
      <Sheet
        open={mobileNotificationsOpen}
        onClose={closeMobileNotifications}
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}
        size="md"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => markAllAsRead()}
              disabled={unreadCount === 0}
              className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-2.5 text-sm font-semibold text-text-main transition-colors hover:bg-surface-3 disabled:opacity-40"
            >
              Mark all read
            </button>
            <button
              type="button"
              onClick={() => clearAll()}
              disabled={notifications.length === 0}
              className="flex-1 rounded-xl border border-surface-3 px-4 py-2.5 text-sm font-semibold text-error transition-colors hover:bg-error/10 disabled:opacity-40"
            >
              Clear all
            </button>
          </div>
        }
      >
        {notificationList}
      </Sheet>

      <CommandPalette open={paletteOpen} onClose={closePalette} />
    </div>
  );
};

export default Layout;
