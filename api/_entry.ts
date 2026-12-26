import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyCors, getRequestId, sendJson, type ApiRequest, type ApiResponse } from './_lib/http';

import health from './_routes/health';
import bootstrap from './_routes/bootstrap';
import profile from './_routes/profile';
import preferences from './_routes/preferences';
import sampleData from './_routes/sample-data';
import accountIndex from './_routes/account/index';
import accountExport from './_routes/account/export';
import accounts from './_routes/accounts';
import loans from './_routes/loans';
import transactions from './_routes/transactions';
import splits from './_routes/splits';
import budgets from './_routes/budgets';
import recurring from './_routes/recurring';
import goals from './_routes/goals';
import healthScore from './_routes/health-score';
import challenges from './_routes/challenges';
import portfolio from './_routes/portfolio';
import portfolioQuant from './_routes/portfolio/quant';
import watchlist from './_routes/watchlist';
import paperTrades from './_routes/paper-trades';
import alerts from './_routes/alerts';
import strategies from './_routes/strategies';
import taxRecords from './_routes/tax/records';
import taxHarvest from './_routes/tax/harvest';
import taxItr from './_routes/tax/itr';
import taxInvoices from './_routes/tax/invoices';
import courses from './_routes/courses';
import chat from './_routes/chat';
import notifications from './_routes/notifications';
import news from './_routes/news';
import marketIndices from './_routes/market/indices';
import marketQuote from './_routes/market/quote';
import marketHistory from './_routes/market/history';
import marketActions from './_routes/market/actions';
import marketSearch from './_routes/market/search';
import mfSearch from './_routes/mf/search';
import mfDetail from './_routes/mf/[code]';
import authProxy from './_routes/auth/proxy';
import aiChat from './_routes/ai/chat';
import aiBrief from './_routes/ai/brief';
import aiCategorize from './_routes/ai/categorize';
import aiParseDocument from './_routes/ai/parse-document';
import aiScreener from './_routes/ai/screener';
import aiCourse from './_routes/ai/course';
import aiQuiz from './_routes/ai/quiz';
import uploadsSign from './_routes/uploads/sign';
import uploadsRead from './_routes/uploads/read';
import uploadsAvatar from './_routes/uploads/avatar';
import cronCheckAlerts from './_routes/cron/check-alerts';
import cronSnapshotPortfolio from './_routes/cron/snapshot-portfolio';

type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void> | void;

const ROUTES: Record<string, Handler> = {
  '/api/health': health,
  '/api/bootstrap': bootstrap,
  '/api/profile': profile,
  '/api/preferences': preferences,
  '/api/sample-data': sampleData,
  '/api/account': accountIndex,
  '/api/account/export': accountExport,
  '/api/accounts': accounts,
  '/api/loans': loans,
  '/api/transactions': transactions,
  '/api/splits': splits,
  '/api/budgets': budgets,
  '/api/recurring': recurring,
  '/api/goals': goals,
  '/api/health-score': healthScore,
  '/api/challenges': challenges,
  '/api/portfolio': portfolio,
  '/api/portfolio/quant': portfolioQuant,
  '/api/watchlist': watchlist,
  '/api/paper-trades': paperTrades,
  '/api/alerts': alerts,
  '/api/strategies': strategies,
  '/api/tax/records': taxRecords,
  '/api/tax/harvest': taxHarvest,
  '/api/tax/itr': taxItr,
  '/api/tax/invoices': taxInvoices,
  '/api/courses': courses,
  '/api/chat': chat,
  '/api/notifications': notifications,
  '/api/news': news,
  '/api/market/indices': marketIndices,
  '/api/market/quote': marketQuote,
  '/api/market/history': marketHistory,
  '/api/market/actions': marketActions,
  '/api/market/search': marketSearch,
  '/api/mf/search': mfSearch,
  '/api/ai/chat': aiChat,
  '/api/ai/brief': aiBrief,
  '/api/ai/categorize': aiCategorize,
  '/api/ai/parse-document': aiParseDocument,
  '/api/ai/screener': aiScreener,
  '/api/ai/course': aiCourse,
  '/api/ai/quiz': aiQuiz,
  '/api/uploads/sign': uploadsSign,
  '/api/uploads/read': uploadsRead,
  '/api/uploads/avatar': uploadsAvatar,
  '/api/cron/check-alerts': cronCheckAlerts,
  '/api/cron/snapshot-portfolio': cronSnapshotPortfolio,
};

function resolvePathname(req: IncomingMessage & ApiRequest): { pathname: string; restoredUrl: string } {
  const rawUrl = req.url ?? '/api/index';
  const parsed = new URL(rawUrl, 'https://localhost');
  const rewrittenPath = parsed.searchParams.get('__rw_path');
  if (rewrittenPath && parsed.pathname === '/api/index') {
    parsed.searchParams.delete('__rw_path');
    const clean = `/api/${rewrittenPath.replace(/^\/+/, '').replace(/\/+$/, '')}`;
    const qs = parsed.searchParams.toString();
    return { pathname: clean, restoredUrl: qs ? `${clean}?${qs}` : clean };
  }
  const clean = parsed.pathname.replace(/\/+$/, '') || '/';
  return { pathname: clean, restoredUrl: rawUrl };
}

export default async function handler(
  req: IncomingMessage & ApiRequest,
  res: ServerResponse & ApiResponse
): Promise<void> {
  const requestId = getRequestId(req, res);
  if (applyCors(req, res)) return;

  const { pathname, restoredUrl } = resolvePathname(req);
  if (pathname !== req.url) {
    req.url = restoredUrl;
  }

  const exact = ROUTES[pathname];
  if (exact) {
    await exact(req, res);
    return;
  }

  // Same-origin reverse proxy for Neon Auth: /api/auth/*
  if (pathname.startsWith('/api/auth/')) {
    await authProxy(req, res);
    return;
  }

  // Dynamic route: /api/mf/:code
  if (pathname.startsWith('/api/mf/')) {
    await mfDetail(req, res);
    return;
  }

  sendJson(res, 404, {
    error: `API route not found: ${pathname}`,
    message: `API route not found: ${pathname}`,
    code: 'NOT_FOUND',
    requestId,
  });
}
