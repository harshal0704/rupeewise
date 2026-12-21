import React, { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  BellRing,
  BookOpen,
  Bot,
  Briefcase,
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
  Menu,
  MessageSquareText,
  Moon,
  MoreHorizontal,
  Search,
  Settings,
  Smartphone,
  Sun,
  Target,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useTheme } from '../context/ThemeContext';
import { MarketStatusPill } from './ui/MarketStatusPill';
import CommandPalette from './ui/CommandPalette';
import { Sheet } from './ui/Sheet';
import { Logo } from './Logo';
import { triggerHaptic } from '../lib/native';
import { formatDateIST, timeAgoIST } from '../lib/format';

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
    className={`relative mx-3 flex items-center gap-3 rounded-2xl border px-4 py-3 transition-all duration-300 group ${
      collapsed ? 'justify-center px-2' : ''
    } ${
      active
        ? 'border-primary/25 bg-gradient-to-r from-primary/15 to-primary/5 font-bold text-primary shadow-[0_4px_15px_var(--primary-glow)]'
        : 'border-transparent text-text-secondary hover:border-surface-3 hover:bg-surface-2 hover:text-text-main'
    }`}
  >
    {active && (
      <span className="absolute -left-3 top-1/2 h-8 w-[5px] -translate-y-1/2 rounded-r-full bg-primary shadow-[0_0_15px_var(--primary-glow)]" />
    )}
    <Icon
      size={20}
      className={`shrink-0 transition-all duration-300 ${
        active
          ? 'scale-110 text-primary drop-shadow-[0_0_8px_var(--primary-glow)]'
          : 'text-text-muted group-hover:scale-110 group-hover:text-text-main'
      }`}
    />
    {!collapsed && <span className="truncate text-sm tracking-tight">{label}</span>}
  </Link>
);

const SectionLabel: React.FC<{ label: string; collapsed?: boolean }> = ({ label, collapsed }) => {
  if (collapsed) return <div className="mx-4 my-4 border-t border-surface-3/50" />;
  return (
    <div className="px-7 pb-2 pt-6">
      <span className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-text-muted opacity-70">
        {label}
        <span className="h-px flex-1 bg-gradient-to-r from-surface-3 to-transparent" />
      </span>
    </div>
  );
};

const Layout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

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

  useEffect(() => {
    setSidebarOpen(false);
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const displayName = profile?.fullName || user?.name || user?.email?.split('@')[0] || 'Friend';
  const initials = String(displayName)
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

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
      <div className={`relative flex shrink-0 items-center px-8 py-7 ${compact ? 'justify-center px-4' : 'gap-4'}`}>
        {!compact && (
          <span className="absolute bottom-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-surface-3 to-transparent" />
        )}
        <Logo size={compact ? 34 : 38} />
        {!compact && (
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-lg font-black tracking-tighter text-text-main">
              Rupee<span className="text-primary">Wise</span>
            </span>
            <span className="-mt-1 text-[9px] font-bold uppercase tracking-[0.2em] text-text-muted">
              Cortex AI
            </span>
          </div>
        )}
      </div>

      <nav className="custom-scrollbar min-h-0 flex-1 overflow-y-auto py-2">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} className="mb-2">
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

      <div className="shrink-0 p-4">
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden w-full items-center justify-center gap-2 rounded-xl border border-surface-3 bg-surface-1 p-2 text-text-muted transition-colors hover:border-primary/30 hover:text-text-main md:flex"
        >
          {collapsed ? <ChevronsRight size={19} /> : <ChevronsLeft size={19} />}
          {!collapsed && <span className="text-xs font-semibold">Collapse</span>}
        </button>
      </div>

      <div className="shrink-0 rounded-b-[2.25rem] border-t border-surface-2 bg-surface-1/50 p-4">
        <div className={`flex items-center rounded-2xl p-2 ${compact ? 'justify-center' : 'gap-3'}`}>
          <div className="relative shrink-0">
            {profile?.avatarUrl ? (
              <img
                src={String(profile.avatarUrl)}
                alt={String(displayName)}
                className="h-10 w-10 rounded-full border-2 border-surface-3 object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-surface-3 bg-surface-2 text-xs font-bold text-primary">
                {initials || 'R'}
              </div>
            )}
            <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface-1 bg-success shadow-[0_0_8px_var(--success)]" />
          </div>
          {!compact && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-text-main">{displayName}</p>
                <p className="truncate text-[11px] font-medium text-text-secondary">
                  {user?.email?.split('@')[0]}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg p-2 text-text-muted transition-colors hover:bg-error/10 hover:text-error"
              >
                <LogOut size={16} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  const notificationList = (
    <div className="space-y-2">
      {notifications.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center text-text-muted">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-surface-3 bg-surface-2 shadow-inner">
            <Bell size={24} className="opacity-40" />
          </div>
          <p className="text-sm font-bold text-text-secondary">All caught up!</p>
          <p className="mt-1 text-xs">No new notifications</p>
        </div>
      ) : (
        notifications.map((notification) => (
          <div
            key={notification.id}
            className={`rounded-2xl border p-4 transition-colors ${
              notification.read
                ? 'border-surface-3 bg-surface-1'
                : 'border-primary/30 bg-primary/5'
            }`}
          >
            <button
              type="button"
              onClick={() => markAsRead(notification.id)}
              className="w-full text-left"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-text-main">{notification.title}</p>
                <span className="shrink-0 rounded-md border border-surface-3 bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                  {timeAgoIST(notification.timestamp)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {notification.message}
              </p>
            </button>
            {notification.actionUrl && (
              <Link
                to={notification.actionUrl}
                onClick={() => {
                  markAsRead(notification.id);
                  setNotificationsOpen(false);
                }}
                className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
              >
                Open →
              </Link>
            )}
          </div>
        ))
      )}
    </div>
  );

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-surface-0 font-sans text-text-main transition-colors duration-300">
      {/* Ambient background blobs */}
      <div className="pointer-events-none fixed left-[-10%] top-[-10%] h-[500px] w-[500px] rounded-full bg-primary/10 blur-[150px]" />
      <div className="pointer-events-none fixed bottom-[-10%] right-[-10%] h-[400px] w-[400px] rounded-full bg-secondary/10 blur-[120px]" />

      {/* Desktop floating glass sidebar */}
      <aside
        className={`glass-panel fixed left-0 top-0 z-20 m-4 hidden h-[calc(100vh-2rem)] flex-col rounded-[2.5rem] border-surface-3 shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] transition-all duration-300 md:flex ${
          collapsed ? 'w-[96px]' : 'w-[276px]'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile full-screen menu */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-[90] flex flex-col bg-surface-0/95 pb-28 pt-20 backdrop-blur-2xl animate-fade-in md:hidden">
          <div className="flex items-center justify-between px-5 pb-3">
            <span className="text-sm font-black uppercase tracking-widest text-text-muted">Menu</span>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setSidebarOpen(false)}
              className="rounded-xl border border-surface-3 bg-surface-2 p-2 text-text-secondary"
            >
              <X size={18} />
            </button>
          </div>
          <div className="custom-scrollbar flex-1 overflow-y-auto py-2">
            {NAV_SECTIONS.map((section) => (
              <div key={section.label} className="mb-2">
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
            <button
              type="button"
              onClick={handleLogout}
              className="mx-5 mt-6 flex w-[calc(100%-2.5rem)] items-center justify-center gap-3 rounded-2xl border border-error/30 bg-surface-1 px-4 py-3.5 font-bold text-error shadow-lg shadow-error/10 transition-colors hover:bg-error/10"
            >
              <LogOut size={18} /> Sign out
            </button>
          </div>
        </div>
      )}

      {/* Mobile glass header */}
      <header className="glass-panel fixed inset-x-0 top-0 z-30 flex items-center justify-between rounded-none border-b border-surface-3 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] shadow-lg md:hidden">
        <div className="flex items-center gap-2">
          <Logo size={28} />
          <span className="text-base font-black tracking-tight">
            Rupee<span className="text-primary">Wise</span>
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={togglePrivacyMode}
            aria-label={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
            aria-pressed={privacyMode}
            className={`rounded-xl p-2.5 transition-colors ${
              privacyMode ? 'bg-primary/10 text-primary' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            {privacyMode ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
          <button
            type="button"
            onClick={toggleDisplayMode}
            aria-label="Toggle light or dark mode"
            className="rounded-xl p-2.5 text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            {resolvedIsLight ? <Moon size={20} /> : <Sun size={20} />}
          </button>
          <button
            type="button"
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
            onClick={() => setNotificationsOpen(true)}
            className="relative rounded-xl p-2.5 text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="absolute right-2 top-2 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface-0 bg-error" />
            )}
          </button>
          <Link
            to="/settings"
            aria-label="Settings"
            className="rounded-xl p-2.5 text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            <Settings size={20} />
          </Link>
        </div>
      </header>

      {/* Main column */}
      <main
        className={`min-h-screen flex-1 p-4 pb-28 pt-[5.5rem] transition-[margin] duration-300 md:p-6 md:pb-8 md:pt-6 ${
          collapsed ? 'md:ml-[112px]' : 'md:ml-[292px]'
        }`}
      >
        {/* Desktop floating topbar */}
        <header className="glass-panel sticky top-4 z-10 mb-8 hidden items-center justify-between gap-4 rounded-[1.5rem] border-surface-3 px-6 py-4 shadow-xl backdrop-blur-2xl md:flex">
          <div className="group relative flex w-full max-w-md items-center rounded-xl border border-surface-3 bg-surface-1/80 px-4 py-3 text-text-secondary shadow-inner transition-all focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20">
            <Search size={18} className="mr-3 shrink-0 transition-colors group-focus-within:text-primary" />
            <input
              type="text"
              readOnly
              placeholder="Search features, stocks..."
              aria-label="Search features and stocks"
              className="w-full cursor-pointer border-none bg-transparent text-sm text-text-main outline-none placeholder:text-text-muted"
              onClick={() => setPaletteOpen(true)}
            />
            <kbd className="ml-2 hidden shrink-0 items-center gap-1 rounded-md border border-surface-3 bg-surface-2 px-2.5 py-1 text-[10px] font-bold tracking-widest text-text-muted shadow-sm lg:inline-flex">
              ⌘K
            </kbd>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <MarketStatusPill className="hidden xl:inline-flex" />
            <div className="hidden text-xs font-medium text-text-muted 2xl:block">
              {formatDateIST(new Date(), { time: false })}
            </div>
            <button
              type="button"
              onClick={togglePrivacyMode}
              aria-label={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
              aria-pressed={privacyMode}
              title={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
              className={`rounded-xl border p-3 transition-all ${
                privacyMode
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-transparent bg-surface-1 text-text-secondary shadow-sm hover:border-surface-3 hover:text-text-main'
              }`}
            >
              {privacyMode ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
            <button
              type="button"
              onClick={toggleDisplayMode}
              aria-label="Toggle light or dark mode"
              title={`Display mode: ${displayMode}`}
              className="rounded-xl border border-transparent bg-surface-1 p-3 text-text-secondary shadow-sm transition-all hover:border-surface-3 hover:text-text-main"
            >
              {resolvedIsLight ? <Moon size={20} /> : <Sun size={20} />}
            </button>

            <div className="relative">
              <button
                type="button"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((open) => !open);
                  setProfileMenuOpen(false);
                }}
                className="relative rounded-xl border border-transparent bg-surface-1 p-3 text-text-secondary shadow-sm transition-all hover:border-surface-3 hover:text-text-main"
              >
                <Bell size={20} className={unreadCount > 0 ? 'text-text-main' : ''} />
                {unreadCount > 0 && (
                  <span className="absolute right-2.5 top-2.5 h-3 w-3 animate-pulse rounded-full border-2 border-surface-1 bg-error shadow-[0_0_8px_var(--error)]" />
                )}
              </button>

              {notificationsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotificationsOpen(false)}
                    role="presentation"
                  />
                  <div className="glass-panel absolute right-0 top-16 z-40 w-80 origin-top-right overflow-hidden rounded-3xl border-surface-3 bg-surface-1 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] animate-scale-in">
                    <div className="flex items-center justify-between border-b border-surface-3 bg-surface-2/50 p-4 backdrop-blur-md">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-text-main">
                        <Bell size={16} className="text-primary" /> Notifications
                      </h3>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => markAllAsRead()}
                          disabled={unreadCount === 0}
                          className="text-[10px] font-bold uppercase tracking-wider text-primary disabled:opacity-40"
                        >
                          Mark Read
                        </button>
                        <button
                          type="button"
                          onClick={() => clearAll()}
                          disabled={notifications.length === 0}
                          className="text-[10px] font-bold uppercase tracking-wider text-text-muted hover:text-error disabled:opacity-40"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="custom-scrollbar max-h-[350px] overflow-y-auto p-3">
                      {notificationList}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((open) => !open);
                  setNotificationsOpen(false);
                }}
                aria-label="Open profile menu"
                aria-expanded={profileMenuOpen}
                className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-primary/25 bg-primary/10 text-xs font-bold text-primary shadow-sm transition-all hover:border-primary/50"
              >
                {profile?.avatarUrl ? (
                  <img
                    src={String(profile.avatarUrl)}
                    alt={String(displayName)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials || 'R'
                )}
              </button>
              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileMenuOpen(false)}
                    role="presentation"
                  />
                  <div className="glass-panel absolute right-0 z-40 mt-3 w-60 rounded-2xl border-surface-3 bg-surface-1 p-2 shadow-xl">
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-semibold text-text-main">{displayName}</p>
                      <p className="truncate text-xs text-text-muted">{user?.email}</p>
                    </div>
                    <div className="my-1 border-t border-surface-3" />
                    <Link
                      to="/settings"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-text-secondary hover:bg-surface-2 hover:text-text-main"
                    >
                      <Settings size={16} /> Settings & preferences
                    </Link>
                    <Link
                      to="/tax"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-text-secondary hover:bg-surface-2 hover:text-text-main"
                    >
                      <FileText size={16} /> Tax Advisor
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-error hover:bg-error/10"
                    >
                      <LogOut size={16} /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-7xl animate-fade-in-up">
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center p-8">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-surface-3 border-t-primary" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </div>
      </main>

      {/* Mobile bottom dock */}
      <nav
        aria-label="Primary navigation"
        className="bottom-dock border-t border-surface-3 bg-surface-1/90 shadow-[0_-10px_40px_rgba(0,0,0,0.5)] backdrop-blur-3xl md:hidden"
      >
        <div className="mx-auto flex max-w-lg items-center justify-around py-1">
          {DOCK_NAV.map((item) => {
            const active = isActivePath(location.pathname, item.path);
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={handleNav}
                className={`relative flex flex-col items-center gap-1 rounded-2xl px-4 py-2 transition-all duration-300 ${
                  active ? 'text-primary' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
                }`}
              >
                {active && (
                  <span className="absolute top-0 h-1 w-8 rounded-full bg-primary shadow-[0_0_8px_var(--primary-glow)] animate-scale-in" />
                )}
                <Icon size={22} className={active ? 'scale-110' : ''} />
                <span className="text-[10px] font-bold tracking-wide">{item.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            className={`flex flex-col items-center gap-1 rounded-2xl px-4 py-2 transition-all duration-300 ${
              sidebarOpen ? 'text-primary' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            {sidebarOpen ? <X size={22} className="scale-110" /> : <MoreHorizontal size={22} />}
            <span className="text-[10px] font-bold tracking-wide">Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile notifications sheet */}
      <Sheet
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}
        size="md"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => markAllAsRead()}
              disabled={unreadCount === 0}
              className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-2.5 text-sm font-semibold text-text-main disabled:opacity-40"
            >
              Mark all read
            </button>
            <button
              type="button"
              onClick={() => clearAll()}
              disabled={notifications.length === 0}
              className="flex-1 rounded-xl border border-surface-3 px-4 py-2.5 text-sm font-semibold text-error disabled:opacity-40"
            >
              Clear all
            </button>
          </div>
        }
      >
        {notificationList}
      </Sheet>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};

export default Layout;
