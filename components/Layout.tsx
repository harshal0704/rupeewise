import React, { useEffect, useState } from 'react';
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
    items: [{ path: '/', icon: LayoutDashboard, label: 'Home' }],
  },
  {
    label: 'Money',
    items: [
      { path: '/expenses', icon: Wallet, label: 'Money Hub' },
      { path: '/goals', icon: Target, label: 'Goals & Planning' },
      { path: '/tax', icon: FileText, label: 'Tax Advisor' },
    ],
  },
  {
    label: 'Invest',
    items: [
      { path: '/stocks', icon: LineChart, label: 'Invest Hub' },
      { path: '/portfolio', icon: Briefcase, label: 'Portfolio' },
      { path: '/watchlist', icon: Activity, label: 'Watchlist' },
      { path: '/invest', icon: TrendingUp, label: 'Simulator' },
      { path: '/paper-trading', icon: BookOpen, label: 'Paper Trading' },
      { path: '/options', icon: Zap, label: 'Options Lab' },
      { path: '/alerts', icon: BellRing, label: 'Price Alerts' },
    ],
  },
  {
    label: 'Coach & Learn',
    items: [
      { path: '/coach', icon: MessageSquareText, label: 'AI Coach' },
      { path: '/learn', icon: GraduationCap, label: 'Academy' },
      { path: '/settings', icon: Settings, label: 'Settings' },
    ],
  },
];

const BOTTOM_NAV: NavItem[] = [
  { path: '/', icon: Home, label: 'Home' },
  { path: '/expenses', icon: Smartphone, label: 'Money' },
  { path: '/stocks', icon: LineChart, label: 'Invest' },
  { path: '/goals', icon: Target, label: 'Goals' },
  { path: '/coach', icon: Bot, label: 'Coach' },
];

function isActivePath(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/';
  if (path === '/stocks') {
    return (
      pathname === '/stocks' ||
      pathname.startsWith('/stock/') ||
      pathname === '/portfolio' ||
      pathname === '/watchlist'
    );
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}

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

  const sidebarWidth = collapsed ? 'md:ml-[88px]' : 'md:ml-[268px]';

  const renderSidebarContent = (compact: boolean) => (
    <div className="flex h-full flex-col">
      <div className={`flex items-center gap-2.5 px-4 py-5 ${compact ? 'justify-center' : ''}`}>
        <Logo size={32} />
        {!compact && (
          <span className="text-lg font-black tracking-tight text-text-main">
            Rupee<span className="text-primary">Wise</span>
          </span>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-4">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            {!compact && (
              <p className="px-3 pb-1.5 pt-2 text-[10px] font-bold uppercase tracking-[0.18em] text-text-muted">
                {section.label}
              </p>
            )}
            <div className="space-y-1">
              {section.items.map((item) => {
                const active = isActivePath(location.pathname, item.path);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={handleNav}
                    title={compact ? item.label : undefined}
                    className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition-colors ${
                      compact ? 'justify-center' : ''
                    } ${
                      active
                        ? 'bg-primary/10 text-primary font-semibold'
                        : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
                    }`}
                  >
                    <Icon size={18} className="shrink-0" />
                    {!compact && <span>{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-surface-3 p-3">
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className={`hidden md:flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-text-muted hover:bg-surface-2 hover:text-text-main ${
            compact ? 'justify-center' : ''
          }`}
        >
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          {!collapsed && 'Collapse sidebar'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface-0 text-text-main">
      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex fixed inset-y-0 left-0 z-40 flex-col border-r border-surface-3 bg-surface-1 transition-[width] duration-200 ${
          collapsed ? 'w-[88px]' : 'w-[268px]'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="md:hidden fixed inset-0 z-[100] flex">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
            role="presentation"
          />
          <aside className="relative z-10 h-full w-[280px] border-r border-surface-3 bg-surface-1 animate-fade-in">
            <div className="flex items-center justify-between px-4 pt-4">
              <span className="text-sm font-bold text-text-main">Menu</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setSidebarOpen(false)}
                className="rounded-xl p-2 text-text-muted hover:bg-surface-2"
              >
                <X size={18} />
              </button>
            </div>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className={`${sidebarWidth} transition-[margin] duration-200 min-h-screen flex flex-col`}>
        <header className="sticky top-0 z-30 border-b border-surface-3 bg-surface-0/85 backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-7xl items-center gap-2 px-4 py-3 sm:px-6">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden rounded-xl border border-surface-3 p-2 text-text-secondary"
            >
              <Menu size={18} />
            </button>

            <div className="md:hidden flex items-center gap-2">
              <Logo size={26} />
              <span className="font-black tracking-tight">
                Rupee<span className="text-primary">Wise</span>
              </span>
            </div>

            <div className="hidden md:block text-sm text-text-muted">
              {formatDateIST(new Date(), { time: false })}
            </div>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <MarketStatusPill className="hidden lg:inline-flex" />
              <MarketStatusPill className="lg:hidden" compact />

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open command palette"
                className="flex items-center gap-2 rounded-xl border border-surface-3 bg-surface-1 px-2.5 py-2 text-text-muted hover:text-text-main"
              >
                <Search size={16} />
                <span className="hidden sm:inline text-xs">⌘K</span>
              </button>

              <button
                type="button"
                onClick={togglePrivacyMode}
                aria-label={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
                aria-pressed={privacyMode}
                className={`rounded-xl border p-2 transition-colors ${
                  privacyMode
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-surface-3 bg-surface-1 text-text-muted hover:text-text-main'
                }`}
              >
                {privacyMode ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>

              <button
                type="button"
                onClick={toggleDisplayMode}
                aria-label="Toggle light or dark mode"
                className="hidden sm:inline-flex rounded-xl border border-surface-3 bg-surface-1 p-2 text-text-muted hover:text-text-main transition-colors"
                title={`Display mode: ${displayMode}`}
              >
                {resolvedIsLight ? <Moon size={16} /> : <Sun size={16} />}
              </button>

              <button
                type="button"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                onClick={() => setNotificationsOpen(true)}
                className="relative rounded-xl border border-surface-3 bg-surface-1 p-2 text-text-muted hover:text-text-main"
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-error px-1 text-center text-[10px] font-bold leading-[18px] text-surface-0">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((open) => !open)}
                  aria-label="Open profile menu"
                  aria-expanded={profileMenuOpen}
                  className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-primary/15 text-xs font-bold text-primary border border-primary/30"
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
                    <div className="absolute right-0 z-40 mt-2 w-56 rounded-2xl border border-surface-3 bg-surface-1 p-2 shadow-xl">
                      <div className="px-3 py-2">
                        <p className="text-sm font-semibold text-text-main truncate">{displayName}</p>
                        <p className="text-xs text-text-muted truncate">{user?.email}</p>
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
                        className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-error hover:bg-error/10"
                      >
                        <LogOut size={16} /> Sign out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full mx-auto max-w-7xl px-4 sm:px-6 py-5 pb-safe-nav md:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-surface-3 bg-surface-1/95 backdrop-blur-xl bottom-dock"
      >
        <div className="grid grid-cols-5 h-[4.25rem]">
          {BOTTOM_NAV.map((item) => {
            const active = isActivePath(location.pathname, item.path);
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={handleNav}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  active ? 'text-primary' : 'text-text-muted'
                }`}
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Notifications sheet */}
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
        {notifications.length === 0 ? (
          <div className="py-8 text-center">
            <Bell size={28} className="mx-auto text-text-dim" />
            <p className="mt-3 text-sm font-semibold text-text-main">No notifications yet</p>
            <p className="mt-1 text-xs text-text-muted">
              Price alert triggers and tax reminders will appear here.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {notifications.map((notification) => (
              <li key={notification.id}>
                <div
                  className={`w-full rounded-2xl border px-4 py-3 text-left transition-colors ${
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
                      <p className="text-sm font-semibold text-text-main">{notification.title}</p>
                      <span className="shrink-0 text-[10px] text-text-muted">
                        {timeAgoIST(notification.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-secondary leading-relaxed">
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
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};

export default Layout;
