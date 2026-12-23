const DEFAULT_TITLE = 'RupeeWise — Premium Financial Intelligence for India';

const EXACT_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/welcome': 'Welcome',
  '/login': 'Sign in',
  '/auth/callback': 'Signing in',
  '/reset-password': 'Reset password',
  '/onboarding': 'Set up your cockpit',
  '/privacy': 'Privacy',
  '/terms': 'Terms of use',
  '/risk': 'Risk disclosure',
  '/expenses': 'Expense Book',
  '/invest': 'Invest Simulator',
  '/simulation-summary': 'Simulation Summary',
  '/stocks': 'Market Hub',
  '/learn': 'Academy',
  '/goals': 'Goals & Planning',
  '/watchlist': 'Market Pulse',
  '/portfolio': 'Portfolio',
  '/paper-trading': 'Paper Trading',
  '/options': 'Options Lab',
  '/alerts': 'Price Alerts',
  '/tax': 'Tax Advisor',
  '/coach': 'AI Coach',
  '/settings': 'Settings',
};

/** Resolve the browser tab title for a given pathname. */
export function getRouteTitle(pathname: string): string {
  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  if (normalized.startsWith('/stock/')) return 'Stock Details · RupeeWise';
  const title = EXACT_TITLES[normalized];
  return title ? `${title} · RupeeWise` : DEFAULT_TITLE;
}
