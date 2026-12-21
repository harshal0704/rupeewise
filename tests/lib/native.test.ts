import { describe, expect, it } from 'vitest';
import {
  handleBackButton,
  isNativePlatform,
  parseDeepLinkPath,
  registerBackHandler,
  syncNativeChrome,
  triggerHaptic,
} from '@/lib/native';

describe('parseDeepLinkPath', () => {
  it('accepts https links on allow-listed hosts and preserves query + hash', () => {
    expect(
      parseDeepLinkPath(
        'https://app.rupeewise.test/auth/callback?neon_auth_session_verifier=abc123&x=1#done',
        ['app.rupeewise.test']
      )
    ).toBe('/auth/callback?neon_auth_session_verifier=abc123&x=1#done');
  });

  it('is case-insensitive on hosts and accepts multiple allowed hosts', () => {
    expect(
      parseDeepLinkPath('https://APP.RupeeWise.Test/stock/RELIANCE.NS?tab=1', [
        'localhost:3000',
        'app.rupeewise.test',
      ])
    ).toBe('/stock/RELIANCE.NS?tab=1');
  });

  it('rejects non-https schemes, wrong hosts and malformed URLs', () => {
    expect(parseDeepLinkPath('http://app.rupeewise.test/auth/callback', ['app.rupeewise.test'])).toBeNull();
    expect(parseDeepLinkPath('https://evil.example/auth/callback', ['app.rupeewise.test'])).toBeNull();
    expect(parseDeepLinkPath('javascript:alert(1)', ['app.rupeewise.test'])).toBeNull();
    expect(parseDeepLinkPath('', ['app.rupeewise.test'])).toBeNull();
    expect(parseDeepLinkPath('not a url', ['app.rupeewise.test'])).toBeNull();
    expect(parseDeepLinkPath('https://app.rupeewise.test/auth', [])).toBeNull();
  });
});

describe('web-safe native no-ops', () => {
  it('reports not native on the web and never throws', async () => {
    expect(isNativePlatform()).toBe(false);
    await expect(triggerHaptic('light')).resolves.toBeUndefined();
    await expect(syncNativeChrome(true)).resolves.toBeUndefined();
  });

  it('routes back-button handlers in LIFO order and unregisters cleanly', () => {
    const calls: string[] = [];
    const unregisterFirst = registerBackHandler(() => {
      calls.push('first');
      return false;
    });
    const unregisterSecond = registerBackHandler(() => {
      calls.push('second');
      return true;
    });

    expect(handleBackButton()).toBe(true);
    expect(calls).toEqual(['second']);

    unregisterSecond();
    calls.length = 0;
    expect(handleBackButton()).toBe(false);
    expect(calls).toEqual(['first']);

    unregisterFirst();
    expect(handleBackButton()).toBe(false);
  });
});
