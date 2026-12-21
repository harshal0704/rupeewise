import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { parseBody, requireMethod, withHandler } from '../_lib/http';
import { mapPreferenceView } from '../_lib/rowMappers';
import { asBoolean, asNumber, asString } from '../_lib/rest';
import { preferencesInputSchema } from '../../lib/validators';

type Row = Record<string, any>;

function defaultPreferenceRow(userId: string): Row {
  return {
    user_id: userId,
    theme: 'obsidian',
    display_mode: 'dark',
    currency: 'INR',
    language: 'en',
    preferred_exchange: 'NSE',
    refresh_interval_sec: 60,
    price_alerts_enabled: true,
    daily_summary_enabled: false,
    privacy_mode: false,
    animations_enabled: true,
    haptics_enabled: true,
  };
}

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'PUT');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  const rows = (await sql`
    select * from public.user_preferences where user_id = ${userId} limit 1
  `) as Row[];
  const existing = rows[0] ?? null;

  if (method === 'GET') {
    return {
      preferences: mapPreferenceView((existing ?? defaultPreferenceRow(userId)) as any),
    };
  }

  const input = await parseBody(req, preferencesInputSchema);
  const base = existing ?? defaultPreferenceRow(userId);

  const merged = {
    theme: input.theme ?? asString(base.theme) ?? 'obsidian',
    display_mode: input.displayMode ?? asString(base.display_mode) ?? 'dark',
    currency: input.currency ?? asString(base.currency) ?? 'INR',
    language: input.language ?? asString(base.language) ?? 'en',
    preferred_exchange:
      input.preferredExchange ?? asString(base.preferred_exchange) ?? 'NSE',
    refresh_interval_sec:
      input.refreshIntervalSec !== undefined
        ? input.refreshIntervalSec
        : asNumber(base.refresh_interval_sec, 60),
    price_alerts_enabled:
      input.priceAlertsEnabled !== undefined
        ? input.priceAlertsEnabled
        : asBoolean(base.price_alerts_enabled, true),
    daily_summary_enabled:
      input.dailySummaryEnabled !== undefined
        ? input.dailySummaryEnabled
        : asBoolean(base.daily_summary_enabled),
    privacy_mode:
      input.privacyMode !== undefined
        ? input.privacyMode
        : asBoolean(base.privacy_mode),
    animations_enabled:
      input.animationsEnabled !== undefined
        ? input.animationsEnabled
        : asBoolean(base.animations_enabled, true),
    haptics_enabled:
      input.hapticsEnabled !== undefined
        ? input.hapticsEnabled
        : asBoolean(base.haptics_enabled, true),
  };

  const saved = (await sql`
    insert into public.user_preferences (
      user_id, theme, display_mode, currency, language, preferred_exchange,
      refresh_interval_sec, price_alerts_enabled, daily_summary_enabled,
      privacy_mode, animations_enabled, haptics_enabled, updated_at
    )
    values (
      ${userId}, ${merged.theme}, ${merged.display_mode}, ${merged.currency},
      ${merged.language}, ${merged.preferred_exchange},
      ${merged.refresh_interval_sec}, ${merged.price_alerts_enabled},
      ${merged.daily_summary_enabled}, ${merged.privacy_mode},
      ${merged.animations_enabled}, ${merged.haptics_enabled}, now()
    )
    on conflict (user_id) do update set
      theme = excluded.theme,
      display_mode = excluded.display_mode,
      currency = excluded.currency,
      language = excluded.language,
      preferred_exchange = excluded.preferred_exchange,
      refresh_interval_sec = excluded.refresh_interval_sec,
      price_alerts_enabled = excluded.price_alerts_enabled,
      daily_summary_enabled = excluded.daily_summary_enabled,
      privacy_mode = excluded.privacy_mode,
      animations_enabled = excluded.animations_enabled,
      haptics_enabled = excluded.haptics_enabled,
      updated_at = now()
    returning *
  `) as Row[];

  return {
    preferences: mapPreferenceView((saved[0] ?? { user_id: userId, ...merged }) as any),
  };
});
