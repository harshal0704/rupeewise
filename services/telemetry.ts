/**
 * Minimal browser telemetry bridge (no-op unless VITE_TELEMETRY_ENABLED=true).
 * Strips query strings & masks Indian PII before reporting to same-origin endpoint.
 */

const PII_MASK_RE =
  /\b[A-Z]{5}\d{4}[A-Z]\b|\b\d{4}[\s-]\d{4}[\s-]\d{4}\b|\b[6-9]\d{9}\b/g;

export interface ClientTelemetryError {
  message: string;
  route?: string;
  component?: string;
}

export function scrubClientMessage(message: string): string {
  return message.replace(PII_MASK_RE, '[REDACTED]').slice(0, 500);
}

export function reportClientError(err: ClientTelemetryError): void {
  const enabled =
    typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_TELEMETRY_ENABLED === 'true';
  if (!enabled || typeof fetch === 'undefined') return;
  const safePath = (err.route ?? (typeof window !== 'undefined' ? window.location.pathname : '/')).split('?')[0];
  void fetch('/api/health?client_err=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: scrubClientMessage(err.message),
      route: safePath,
      component: err.component ?? 'app',
    }),
    keepalive: true,
  }).catch(() => undefined);
}
