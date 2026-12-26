import { isNativePlatform } from './native';

export interface ScheduledReminder {
  id: number;
  title: string;
  body: string;
  scheduledAt: Date;
  kind: 'emi' | 'sip' | 'advance_tax' | 'mandate' | 'alert';
}

export const ADVANCE_TAX_DUE_DATES = [
  { month: 6, day: 15, label: 'Q1 Advance Tax (15% due)' },
  { month: 9, day: 15, label: 'Q2 Advance Tax (45% cumulative due)' },
  { month: 12, day: 15, label: 'Q3 Advance Tax (75% cumulative due)' },
  { month: 3, day: 15, label: 'Q4 Advance Tax (100% cumulative due)' },
] as const;

/** Build upcoming Indian advance-tax reminder payloads 72h before each due date. */
export function buildAdvanceTaxReminders(now: Date = new Date()): ScheduledReminder[] {
  const year = now.getFullYear();
  const out: ScheduledReminder[] = [];
  let seq = 9001;
  for (const due of ADVANCE_TAX_DUE_DATES) {
    let target = new Date(year, due.month - 1, due.day - 3, 9, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target = new Date(year + 1, due.month - 1, due.day - 3, 9, 0, 0);
    }
    out.push({
      id: seq,
      title: 'RupeeWise Tax Reminder',
      body: `${due.label} is coming up on ${due.day}/${due.month}. Review your estimate in Tax Advisor.`,
      scheduledAt: target,
      kind: 'advance_tax',
    });
    seq += 1;
  }
  return out;
}

/**
 * Best-effort local reminder registration via Capacitor LocalNotifications when installed
 * in native shells. Pure no-op on web or when plugin is absent.
 */
export async function syncLocalReminders(reminders: ScheduledReminder[]): Promise<boolean> {
  if (!isNativePlatform() || reminders.length === 0) return false;
  try {
    const cap = window as unknown as {
      Capacitor?: {
        Plugins?: {
          LocalNotifications?: {
            requestPermissions: () => Promise<{ display?: string }>;
            schedule: (opts: { notifications: Array<{ id: number; title: string; body: string; schedule: { at: Date } }> }) => Promise<void>;
          };
        };
      };
    };
    const plugin = cap.Capacitor?.Plugins?.LocalNotifications;
    if (!plugin) return false;
    const perm = await plugin.requestPermissions();
    if (perm.display !== 'granted') return false;
    await plugin.schedule({
      notifications: reminders.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        schedule: { at: r.scheduledAt },
      })),
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Best-effort native biometric prompt (FaceID / Android BiometricPrompt) via Capacitor plugin bridge.
 * Falls back cleanly to unlocked state when plugin is absent on web or unconfigured devices.
 */
export async function promptNativeBiometric(reason = 'Unlock RupeeWise'): Promise<'ok' | 'cancelled' | 'unavailable'> {
  if (!isNativePlatform()) return 'unavailable';
  try {
    const cap = window as unknown as {
      Capacitor?: {
        Plugins?: {
          NativeBiometric?: {
            isAvailable: () => Promise<{ isAvailable?: boolean }>;
            verifyIdentity: (opts: { reason: string; title: string }) => Promise<void>;
          };
        };
      };
    };
    const plugin = cap.Capacitor?.Plugins?.NativeBiometric;
    if (!plugin) return 'unavailable';
    const availability = await plugin.isAvailable();
    if (!availability?.isAvailable) return 'unavailable';
    await plugin.verifyIdentity({ reason, title: 'RupeeWise App Lock' });
    return 'ok';
  } catch {
    return 'cancelled';
  }
}
