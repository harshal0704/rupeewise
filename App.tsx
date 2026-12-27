import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { getRouteTitle } from './lib/routeMeta';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { NotificationProvider } from './context/NotificationContext';
import { DialogProvider } from './context/DialogContext';
import { resolveRouteGuard } from './lib/routeGuards';
import { useTheme } from './context/ThemeContext';
import { initNativeBridge, syncNativeChrome } from './lib/native';
import OfflineBanner from './components/ui/OfflineBanner';
import PwaUpdatePrompt from './components/ui/PwaUpdatePrompt';
import ErrorBoundary from './components/ui/ErrorBoundary';
import BiometricLockGate from './components/ui/BiometricLockGate';

const Layout = lazy(() => import('./components/Layout'));
const Dashboard = lazy(() => import('./components/Dashboard'));
const ExpenseBook = lazy(() => import('./components/ExpenseBook'));
const TaxSimplifier = lazy(() => import('./components/TaxSimplifier'));
const AICoach = lazy(() => import('./components/AICoach'));
const SimulationSandbox = lazy(() => import('./components/SimulationSandbox'));
const SimulationSummary = lazy(() => import('./components/SimulationSummary'));
const MarketHub = lazy(() => import('./components/MarketHub'));
const Academy = lazy(() => import('./components/Academy'));
const GoalPlanner = lazy(() => import('./components/GoalPlanner'));
const Watchlist = lazy(() => import('./components/Watchlist'));
const StockDetails = lazy(() => import('./components/StockDetails'));
const Portfolio = lazy(() => import('./components/Portfolio'));
const Login = lazy(() => import('./components/Login'));
const AuthCallback = lazy(() => import('./components/AuthCallback'));
const ResetPassword = lazy(() => import('./components/ResetPassword'));
const Onboarding = lazy(() => import('./components/Onboarding'));
const Settings = lazy(() => import('./components/Settings'));
const LandingPage = lazy(() => import('./components/LandingPage'));
const PrivacyStrategy = lazy(() => import('./components/legal/PrivacyStrategy'));
const TermsOfUse = lazy(() => import('./components/legal/TermsOfUse'));
const RiskDisclosure = lazy(() => import('./components/legal/RiskDisclosure'));
const PaperTradingJournal = lazy(() => import('./components/PaperTradingJournal'));
const OptionsSimulator = lazy(() => import('./components/OptionsSimulator'));
const PriceAlertManager = lazy(() => import('./components/PriceAlertManager'));

function FullScreenLoader({ label = 'Loading RupeeWise…' }: { label?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-surface-0 text-text-main">
      <div className="relative mb-6">
        <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full animate-pulse" />
        <img src="/logo.png" alt="RupeeWise" className="w-16 h-16 object-contain relative z-10" />
      </div>
      <p className="text-sm text-text-muted">{label}</p>
      <div className="mt-4 w-40 h-1 bg-surface-2 rounded-full overflow-hidden">
        <div className="h-full w-1/2 bg-primary rounded-full animate-pulse" />
      </div>
    </div>
  );
}

function GuardLoading() {
  return <FullScreenLoader label="Preparing your cockpit…" />;
}

function PageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-8">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-surface-3 border-t-primary" />
    </div>
  );
}

function withSuspense(node: React.ReactNode, fallback: React.ReactNode = <FullScreenLoader />) {
  return <Suspense fallback={fallback}>{node}</Suspense>;
}

function useGuardInput() {
  const { user, profile, loading } = useAuth();
  return {
    loading,
    user: user ? { id: user.id } : null,
    profile: profile
      ? { onboardingCompleted: Boolean(profile.onboardingCompleted) }
      : null,
  };
}

const ProtectedRoute = () => {
  const input = useGuardInput();
  const result = resolveRouteGuard({ variant: 'protected', ...input });
  if (result.type === 'loading') return <GuardLoading />;
  if (result.type === 'redirect') return <Navigate to={result.to} replace />;
  return <Outlet />;
};

const AuthRequired = ({ children }: { children: React.ReactNode }) => {
  const input = useGuardInput();
  const result = resolveRouteGuard({ variant: 'auth-required', ...input });
  if (result.type === 'loading') return <GuardLoading />;
  if (result.type === 'redirect') return <Navigate to={result.to} replace />;
  return <>{children}</>;
};

const PublicRoute = ({ children }: { children: React.ReactNode }) => {
  const input = useGuardInput();
  const result = resolveRouteGuard({ variant: 'public', ...input });
  if (result.type === 'loading') return <GuardLoading />;
  if (result.type === 'redirect') return <Navigate to={result.to} replace />;
  return <>{children}</>;
};

const RouteTitle = () => {
  const location = useLocation();
  useEffect(() => {
    document.title = getRouteTitle(location.pathname);
  }, [location.pathname]);
  return null;
};

const NativeBridge = () => {
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const { resolvedIsLight } = useTheme();

  useEffect(() => {
    void syncNativeChrome(resolvedIsLight);
  }, [resolvedIsLight]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    const host = typeof window !== 'undefined' ? window.location.host : '';
    void initNativeBridge({
      isLight: () => resolvedIsLight,
      allowedHosts: [host],
      onDeepLink: (path) => {
        navigate(path);
        window.setTimeout(() => {
          void refreshSession();
        }, 150);
      },
    }).then((fn) => {
      if (cancelled) fn();
      else cleanup = fn;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  return null;
};

const ProtectedBiometricShell = () => {
  const [lockEnabled, setLockEnabled] = useState(
    () => typeof window !== 'undefined' && window.localStorage.getItem('rw:biometric-lock') === '1'
  );
  useEffect(() => {
    const sync = () => {
      setLockEnabled(window.localStorage.getItem('rw:biometric-lock') === '1');
    };
    window.addEventListener('rw:biometric-lock-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('rw:biometric-lock-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return <BiometricLockGate enabled={lockEnabled}>{withSuspense(<Layout />)}</BiometricLockGate>;
};

const AppRoutes = () => {
  return (
    <Routes>
      {/* Public */}
      <Route
        path="/welcome"
        element={withSuspense(
          <PublicRoute>
            <LandingPage />
          </PublicRoute>
        )}
      />
      <Route path="/login" element={withSuspense(<Login />)} />
      <Route path="/auth/callback" element={withSuspense(<AuthCallback />)} />
      <Route path="/reset-password" element={withSuspense(<ResetPassword />)} />
      <Route
        path="/privacy"
        element={withSuspense(
          <PublicRoute>
            <PrivacyStrategy />
          </PublicRoute>,
          <PageLoader />
        )}
      />
      <Route
        path="/terms"
        element={withSuspense(
          <PublicRoute>
            <TermsOfUse />
          </PublicRoute>,
          <PageLoader />
        )}
      />
      <Route
        path="/risk"
        element={withSuspense(
          <PublicRoute>
            <RiskDisclosure />
          </PublicRoute>,
          <PageLoader />
        )}
      />

      {/* Auth only, no onboarding required */}
      <Route
        path="/onboarding"
        element={withSuspense(
          <AuthRequired>
            <Onboarding />
          </AuthRequired>
        )}
      />

      {/* Protected app shell */}
      <Route element={<ProtectedRoute />}>
        <Route element={<ProtectedBiometricShell />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/expenses" element={<ExpenseBook />} />
          <Route path="/invest" element={<SimulationSandbox />} />
          <Route path="/simulation-summary" element={<SimulationSummary />} />
          <Route path="/stocks" element={<MarketHub />} />
          <Route path="/learn" element={<Academy />} />
          <Route path="/goals" element={<GoalPlanner />} />
          <Route path="/watchlist" element={<Watchlist />} />
          <Route path="/stock/:symbol" element={<StockDetails />} />
          <Route path="/portfolio" element={<Portfolio />} />
          <Route path="/paper-trading" element={<PaperTradingJournal />} />
          <Route path="/options" element={<OptionsSimulator />} />
          <Route path="/alerts" element={<PriceAlertManager />} />
          <Route path="/tax" element={<TaxSimplifier />} />
          <Route path="/coach" element={<AICoach />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/welcome" replace />} />
    </Routes>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <ThemeProvider>
        <DialogProvider>
          <NotificationProvider>
            <Router>
              <RouteTitle />
              <NativeBridge />
              <OfflineBanner />
              <ErrorBoundary>
                <AppRoutes />
              </ErrorBoundary>
              <PwaUpdatePrompt />
            </Router>
          </NotificationProvider>
        </DialogProvider>
      </ThemeProvider>
    </AuthProvider>
  );
};

export default App;
