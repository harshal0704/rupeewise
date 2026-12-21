import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from './AuthContext';

export type Theme = 'obsidian' | 'midnight' | 'aurora' | 'porcelain' | 'alabaster';
export type DisplayMode = 'dark' | 'light' | 'system';

export interface ThemeConfig {
  id: Theme;
  name: string;
  isLight?: boolean;
  colors: Record<string, string>;
}

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  resolvedIsLight: boolean;
  themes: ThemeConfig[];
  privacyMode: boolean;
  togglePrivacyMode: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const DARK_THEMES: Theme[] = ['obsidian', 'midnight', 'aurora'];
const LIGHT_THEMES: Theme[] = ['porcelain', 'alabaster'];

export const themes: ThemeConfig[] = [
  {
    id: 'obsidian',
    name: 'Obsidian',
    colors: {
      '--surface-0': '#08090a',
      '--surface-1': '#0f1012',
      '--surface-2': '#161719',
      '--surface-3': '#1e1f22',
      '--surface-4': '#26272b',
      '--primary': '#d4a853',
      '--primary-glow': 'rgba(212, 168, 83, 0.25)',
      '--primary-soft': 'rgba(212, 168, 83, 0.08)',
      '--secondary': '#34d399',
      '--accent': '#f0dca0',
      '--text-main': '#f5f5f5',
      '--text-secondary': '#a1a1aa',
      '--text-muted': '#71717a',
      '--text-dim': '#3f3f46',
      '--glass-bg': 'rgba(14, 15, 17, 0.85)',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    colors: {
      '--surface-0': '#030712',
      '--surface-1': '#080d1e',
      '--surface-2': '#121a2f',
      '--surface-3': '#1e293b',
      '--surface-4': '#334155',
      '--primary': '#38bdf8',
      '--primary-glow': 'rgba(56, 189, 248, 0.25)',
      '--primary-soft': 'rgba(56, 189, 248, 0.08)',
      '--secondary': '#a78bfa',
      '--accent': '#e0f2fe',
      '--text-main': '#f8fafc',
      '--text-secondary': '#94a3b8',
      '--text-muted': '#64748b',
      '--text-dim': '#475569',
      '--glass-bg': 'rgba(3, 7, 18, 0.85)',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    colors: {
      '--surface-0': '#020617',
      '--surface-1': '#021008',
      '--surface-2': '#052e16',
      '--surface-3': '#064e3b',
      '--surface-4': '#065f46',
      '--primary': '#10b981',
      '--primary-glow': 'rgba(16, 185, 129, 0.25)',
      '--primary-soft': 'rgba(16, 185, 129, 0.08)',
      '--secondary': '#0ea5e9',
      '--accent': '#a7f3d0',
      '--text-main': '#f8fafc',
      '--text-secondary': '#6ee7b7',
      '--text-muted': '#34d399',
      '--text-dim': '#059669',
      '--glass-bg': 'rgba(2, 16, 8, 0.85)',
    },
  },
  {
    id: 'porcelain',
    name: 'Porcelain',
    isLight: true,
    colors: {
      '--surface-0': '#f8fafc',
      '--surface-1': '#ffffff',
      '--surface-2': '#f1f5f9',
      '--surface-3': '#e2e8f0',
      '--surface-4': '#cbd5e1',
      '--primary': '#2563eb',
      '--primary-glow': 'rgba(37, 99, 235, 0.15)',
      '--primary-soft': 'rgba(37, 99, 235, 0.08)',
      '--secondary': '#8b5cf6',
      '--accent': '#1e40af',
      '--text-main': '#0f172a',
      '--text-secondary': '#475569',
      '--text-muted': '#64748b',
      '--text-dim': '#94a3b8',
      '--glass-bg': 'rgba(255, 255, 255, 0.85)',
    },
  },
  {
    id: 'alabaster',
    name: 'Alabaster',
    isLight: true,
    colors: {
      '--surface-0': '#fdfcfb',
      '--surface-1': '#ffffff',
      '--surface-2': '#f5f3f0',
      '--surface-3': '#ebe7e0',
      '--surface-4': '#dbd5cb',
      '--primary': '#d97706',
      '--primary-glow': 'rgba(217, 119, 6, 0.15)',
      '--primary-soft': 'rgba(217, 119, 6, 0.08)',
      '--secondary': '#059669',
      '--accent': '#b45309',
      '--text-main': '#1c1917',
      '--text-secondary': '#57534e',
      '--text-muted': '#78716c',
      '--text-dim': '#a8a29e',
      '--glass-bg': 'rgba(255, 255, 255, 0.85)',
    },
  },
];

function hexToRgb(hex: string): string {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return '212, 168, 83';
  return `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`;
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveEffectiveTheme(theme: Theme, mode: DisplayMode): Theme {
  const wantsLight = mode === 'light' || (mode === 'system' && !systemPrefersDark());
  if (wantsLight && DARK_THEMES.includes(theme)) {
    return theme === 'aurora' ? 'alabaster' : 'porcelain';
  }
  if (!wantsLight && LIGHT_THEMES.includes(theme)) {
    return theme === 'alabaster' ? 'midnight' : 'obsidian';
  }
  return theme;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, preferences, privacyMode, togglePrivacyMode } = useAuth();

  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem('rupeewise_theme');
    return themes.find((t) => t.id === stored) ? (stored as Theme) : 'obsidian';
  });

  const [displayMode, setDisplayModeState] = useState<DisplayMode>(() => {
    const stored = localStorage.getItem('rupeewise_display_mode');
    return stored === 'light' || stored === 'system' || stored === 'dark' ? stored : 'dark';
  });

  // Sync from server preferences once loaded.
  useEffect(() => {
    const prefTheme = preferences.theme as Theme | undefined;
    const prefMode = preferences.displayMode as DisplayMode | undefined;
    if (prefTheme && themes.some((t) => t.id === prefTheme)) {
      setThemeState(prefTheme);
      localStorage.setItem('rupeewise_theme', prefTheme);
    }
    if (prefMode && ['dark', 'light', 'system'].includes(prefMode)) {
      setDisplayModeState(prefMode);
      localStorage.setItem('rupeewise_display_mode', prefMode);
    }
  }, [preferences.theme, preferences.displayMode]);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    localStorage.setItem('rupeewise_theme', newTheme);
    if (user?.id && preferences.theme !== newTheme) {
      void api.preferences.update({ theme: newTheme }).catch(() => undefined);
    }
  };

  const setDisplayMode = (mode: DisplayMode) => {
    setDisplayModeState(mode);
    localStorage.setItem('rupeewise_display_mode', mode);
    if (user?.id) {
      void api.preferences.update({ displayMode: mode }).catch(() => undefined);
    }
  };

  useEffect(() => {
    const apply = () => {
      const selected = themes.find((t) => t.id === theme) || themes[0];
      const effectiveId = resolveEffectiveTheme(selected.id, displayMode);
      const effective = themes.find((t) => t.id === effectiveId) || selected;

      Object.entries(effective.colors).forEach(([key, value]) => {
        document.documentElement.style.setProperty(key, value);
      });

      if (effective.isLight) {
        document.body.classList.add('light-theme');
        document.documentElement.classList.add('light-theme');
      } else {
        document.body.classList.remove('light-theme');
        document.documentElement.classList.remove('light-theme');
      }

      const primaryColor = effective.colors['--primary'];
      document.documentElement.style.setProperty('--glass-border', `rgba(${hexToRgb(primaryColor)}, 0.15)`);
      document.documentElement.style.setProperty('--glass-border-hover', `rgba(${hexToRgb(primaryColor)}, 0.3)`);
      document.documentElement.style.setProperty('--glass-highlight', `rgba(${hexToRgb(primaryColor)}, 0.05)`);

      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', effective.colors['--surface-0']);
      }
    };

    apply();

    if (displayMode !== 'system' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => apply();
    media.addEventListener?.('change', listener);
    return () => media.removeEventListener?.('change', listener);
  }, [theme, displayMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('privacy-blur', privacyMode);
    document.body.classList.toggle('privacy-blur', privacyMode);
  }, [privacyMode]);

  // Expose theme preference writes through the same helper for correctness.
  const value = useMemo<ThemeContextType>(() => {
    const effective = resolveEffectiveTheme(theme, displayMode);
    return {
      theme,
      setTheme,
      displayMode,
      setDisplayMode,
      resolvedIsLight: Boolean(themes.find((t) => t.id === effective)?.isLight),
      themes,
      privacyMode,
      togglePrivacyMode,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, displayMode, privacyMode, togglePrivacyMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
