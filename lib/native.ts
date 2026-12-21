/**
 * Native (Capacitor) bridge with safe web no-ops.
 * Web bundles never touch Capacitor plugins unless running inside a native shell.
 */

export interface HapticOptions {
  style?: 'light' | 'medium' | 'heavy';
}

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  try {
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export async function triggerHaptic(style: HapticOptions['style'] = 'light'): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const mod: any = await import('@capacitor/haptics');
    const impactStyle =
      style === 'heavy'
        ? mod.ImpactStyle?.Heavy ?? 'HEAVY'
        : style === 'medium'
          ? mod.ImpactStyle?.Medium ?? 'MEDIUM'
          : mod.ImpactStyle?.Light ?? 'LIGHT';
    await mod.Haptics.impact({ style: impactStyle });
  } catch {
    // Haptics unavailable — silently ignore.
  }
}

export async function syncNativeChrome(isLight: boolean): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const mod: any = await import('@capacitor/status-bar');
    const style = isLight ? mod.Style?.Light ?? 'LIGHT' : mod.Style?.Dark ?? 'DARK';
    await mod.StatusBar.setStyle({ style });
    await mod.StatusBar.setBackgroundColor({ color: isLight ? '#f8fafc' : '#08090a' });
  } catch {
    // Status bar plugin unavailable.
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isNativePlatform()) {
    if (typeof window !== 'undefined') window.location.assign(url);
    return;
  }
  try {
    const browser: any = await import('@capacitor/browser');
    await browser.Browser.open({ url, presentationStyle: 'fullscreen' });
  } catch {
    if (typeof window !== 'undefined') window.location.assign(url);
  }
}

type BackHandler = () => boolean | void;

const backHandlers: BackHandler[] = [];

export function registerBackHandler(handler: BackHandler): () => void {
  backHandlers.push(handler);
  return () => {
    const index = backHandlers.indexOf(handler);
    if (index >= 0) backHandlers.splice(index, 1);
  };
}

/** Run the most recent handler that claims the back press. Returns true if handled. */
export function handleBackButton(): boolean {
  for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
    try {
      if (backHandlers[i]()) return true;
    } catch {
      // Handler errors should never block navigation.
    }
  }
  return false;
}

export interface NativeBridgeOptions {
  isLight: () => boolean;
  onDeepLink: (path: string) => void;
  allowedHosts?: string[];
  onExit?: () => void;
}

export async function initNativeBridge(options: NativeBridgeOptions): Promise<() => void> {
  if (!isNativePlatform()) return () => undefined;

  const cleanups: Array<() => void> = [];

  // Splash screen: hide once the shell is ready.
  try {
    const splash: any = await import('@capacitor/splash-screen');
    await splash.SplashScreen?.hide?.().catch?.(() => undefined);
  } catch {
    // ignore
  }

  try {
    await syncNativeChrome(options.isLight());
  } catch {
    // ignore
  }

  try {
    const appMod: any = await import('@capacitor/app');

    const backListener = await appMod.App.addListener('backButton', () => {
      if (handleBackButton()) return;
      if (window.history.length > 1) {
        window.history.back();
      } else if (options.onExit) {
        options.onExit();
      } else {
        appMod.App.exitApp();
      }
    });
    cleanups.push(() => backListener?.remove?.());

    const handleUrl = (raw: string) => {
      const parsed = parseDeepLinkPath(
        raw,
        options.allowedHosts ?? [window.location.host]
      );
      if (parsed) options.onDeepLink(parsed);
    };

    const urlListener = await appMod.App.addListener('appUrlOpen', (event: any) => {
      if (event?.url) handleUrl(String(event.url));
    });
    cleanups.push(() => urlListener?.remove?.());

    // Cold launch from an App/Universal Link.
    const launch = await appMod.App.getLaunchUrl().catch(() => null);
    if (launch?.url) handleUrl(String(launch.url));
  } catch {
    // Capacitor app plugin unavailable.
  }

  return () => cleanups.forEach((fn) => fn());
}

/**
 * Extract an in-app path from an https App/Universal Link, preserving query + hash.
 * Only https links on an allow-listed host are accepted; everything else returns null.
 */
export function parseDeepLinkPath(rawUrl: string, allowedHosts: string[]): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  const allowed = (allowedHosts ?? [])
    .map((h) => String(h).trim().toLowerCase())
    .filter(Boolean);
  if (!allowed.includes(host)) return null;
  const path = parsed.pathname.startsWith('/') ? parsed.pathname : `/${parsed.pathname}`;
  return `${path}${parsed.search}${parsed.hash}`;
}
