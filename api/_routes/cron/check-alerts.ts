import { requireCronAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import { getMutualFund, getQuotes } from '../../_lib/marketProviders';
import { withHandler } from '../../_lib/http';
import { asNumber } from '../../_lib/rest';

type Row = Record<string, unknown>;

export default withHandler(async (req, _res) => {
  requireCronAuth(req);
  const sql = getDb();
  const alerts = await sql`
    select id, user_id, symbol, exchange, condition, threshold, last_checked_price
    from public.price_alerts
    where is_active = true
      and is_triggered = false
  ` as Row[];

  if (alerts.length === 0) {
    return { checked: 0, triggered: 0, notificationsCreated: 0, unavailable: 0, checkedAt: new Date().toISOString() };
  }

  const stockAlerts = alerts.filter((a) => String(a.exchange).toUpperCase() !== 'AMFI');
  const symbols = [...new Set(stockAlerts.map((a) => {
    const symbol = String(a.symbol).trim();
    if (/\.(NS|BO|US)$/i.test(symbol)) return symbol;
    return String(a.exchange).toUpperCase() === 'NSE' ? `${symbol}.NS` : symbol;
  }))];

  let quotes: Awaited<ReturnType<typeof getQuotes>> = [];
  if (symbols.length > 0) {
    try {
      quotes = await getQuotes(symbols, {});
    } catch {
      quotes = [];
    }
  }
  const quoteBySymbol = new Map(quotes.map((q) => [q.symbol, q]));

  let triggered = 0;
  let notificationsCreated = 0;
  let unavailable = 0;

  for (const alert of alerts) {
    let price: number | null = null;
    let percentChange: number | null = null;

    if (String(alert.exchange).toUpperCase() === 'AMFI') {
      try {
        const fund = await getMutualFund(String(alert.symbol), {});
        if (typeof fund.nav === 'number') price = fund.nav;
      } catch {
        price = null;
      }
    } else {
      const rawSymbol = String(alert.symbol);
      const normalizedNs = rawSymbol.includes('.') ? rawSymbol : `${rawSymbol}.NS`;
      const normalizedBo = rawSymbol.includes('.') ? rawSymbol : `${rawSymbol}.BO`;
      const quote = quoteBySymbol.get(rawSymbol) ??
        quoteBySymbol.get(normalizedNs) ??
        quoteBySymbol.get(normalizedBo) ??
        quoteBySymbol.get(rawSymbol.replace(/\.NS$|\.BO$/i, ''));
      if (typeof quote?.price === 'number') {
        price = quote.price;
        percentChange = typeof quote.changePercent === 'number' ? quote.changePercent : null;
      }
    }

    if (price === null) {
      unavailable += 1;
      continue;
    }

    const threshold = asNumber(alert.threshold);
    const condition = String(alert.condition);
    let shouldTrigger = false;
    if (condition === 'above') shouldTrigger = price > threshold;
    else if (condition === 'below') shouldTrigger = price < threshold;
    else if (condition === 'crosses') {
      const prev = typeof alert.last_checked_price === 'number' || (alert.last_checked_price !== null && alert.last_checked_price !== undefined)
        ? asNumber(alert.last_checked_price)
        : null;
      shouldTrigger = prev !== null && ((prev < threshold && price >= threshold) || (prev > threshold && price <= threshold));
    } else if (condition === 'percent_change') {
      shouldTrigger = percentChange !== null && Math.abs(percentChange) >= threshold;
    }

    if (shouldTrigger) {
      const updated = (await sql`
        update public.price_alerts
        set is_triggered = true,
            triggered_at = now(),
            notification_sent = true,
            last_checked_price = ${price},
            updated_at = now()
        where id = ${String(alert.id)}
          and user_id = ${String(alert.user_id)}
          and is_active = true
          and is_triggered = false
        returning id
      `) as Row[];

      // Only emit a notification if this invocation won the atomic state transition.
      if (updated.length === 0) continue;

      const formattedPrice = price.toLocaleString('en-IN', { maximumFractionDigits: 2 });
      const title = `Price alert triggered: ${alert.symbol}`;
      const message =
        condition === 'percent_change' && percentChange !== null
          ? `${alert.symbol} moved ${percentChange >= 0 ? '+' : ''}${percentChange.toFixed(2)}% (₹${formattedPrice})`
          : condition === 'crosses'
            ? `${alert.symbol} crossed ${threshold.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (now ₹${formattedPrice})`
            : `${alert.symbol} is ${condition === 'above' ? 'above' : 'below'} ₹${formattedPrice}`;
      await sql`
        insert into public.notifications (user_id, title, message, type, action_url)
        values (
          ${String(alert.user_id)},
          ${title},
          ${message},
          ${'price_alert'},
          ${`/stock/${encodeURIComponent(String(alert.symbol))}`}
        )
      `;
      triggered += 1;
      notificationsCreated += 1;
    } else {
      await sql`
        update public.price_alerts
        set last_checked_price = ${price}, updated_at = now()
        where id = ${String(alert.id)}
          and user_id = ${String(alert.user_id)}
          and is_active = true
      `;
    }
  }

  return {
    checked: alerts.length,
    triggered,
    notificationsCreated,
    unavailable,
    checkedAt: new Date().toISOString(),
  };
});
