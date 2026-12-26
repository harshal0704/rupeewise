import { redactPiiForAi } from './aiGuardrails';
import { sanitizeLogString } from './logger';

export interface TelemetryEvent {
  level: 'error' | 'warn' | 'info';
  event: string;
  requestId?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  errorName?: string;
  message?: string;
  meta?: Record<string, string | number | boolean | null>;
}

function scrub(text: string | undefined): string | undefined {
  if (!text) return undefined;
  return redactPiiForAi(sanitizeLogString(text)).slice(0, 1000);
}

/**
 * Lightweight zero-dependency PII-scrubbed telemetry reporter.
 * No-op (stdout JSON handled by logger.ts) unless SENTRY_DSN or OTLP_ENDPOINT is set.
 * Adds < 3 kB to api/index.js instead of ~120 kB for vendor SDKs.
 */
export async function reportTelemetry(input: TelemetryEvent): Promise<boolean> {
  const otlpUrl = process.env.OTLP_ENDPOINT?.trim();
  const sentryDsn = process.env.SENTRY_DSN?.trim();
  if (!otlpUrl && !sentryDsn) return false;

  const payload = {
    ts: new Date().toISOString(),
    service: 'rupeewise-api',
    level: input.level,
    event: input.event,
    requestId: input.requestId,
    path: input.path,
    status: input.status,
    durationMs: input.durationMs,
    errorName: input.errorName,
    message: scrub(input.message),
    meta: input.meta,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    if (otlpUrl) {
      await fetch(otlpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      return true;
    }
    if (sentryDsn) {
      const parsed = new URL(sentryDsn);
      const projectId = parsed.pathname.replace(/^\/+/, '');
      const envelopeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`;
      await fetch(envelopeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.username}`,
        },
        body: JSON.stringify({
          event_id: (input.requestId ?? '').replace(/-/g, '').slice(0, 32).padEnd(32, '0'),
          timestamp: payload.ts,
          level: input.level,
          logger: 'rupeewise-api',
          message: payload.message ?? payload.event,
          tags: {
            path: input.path ?? 'unknown',
            status: String(input.status ?? 0),
          },
          extra: payload.meta,
        }),
        signal: controller.signal,
      });
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
