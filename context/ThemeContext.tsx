import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

export type Theme = 'obsidian' | 'midnight' | 'aurora' | 'porcelain' | 'alabaster';
export type DisplayMode = 'dark' | 'light' | 'system';

export interface ThemeConfig {
  id: Theme;
  name: string;
  description: string;
  isLight?: boolean;
  colors: Record<string, string>;
}

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  setThemeAndMode: (theme: Theme, mode: DisplayMode) => void;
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
    description: 'Charcoal & brass',
    colors: {
      '--surface-0': '#090a0c',
      '--surface-1': '#111317',
      '--surface-2': '#181b21',
      '--surface-3': '#242830',
      '--surface-4': '#303540',
      '--primary': '#d8b05b',
      '--primary-foreground': '#090a0c',
      '--primary-glow': 'rgba(216, 176, 91, 0.20)',
      '--primary-soft': 'rgba(216, 176, 91, 0.09)',
      '--secondary': '#34d399',
      '--accent': '#f0dca0',
      '--success': '#34d399',
      '--warning': '#fbbf24',
      '--error': '#f87171',
      '--info': '#60a5fa',
      '--text-main': '#f4f5f7',
      '--text-secondary': '#b6bcc8',
      '--text-muted': '#8f96a4',
      '--text-dim': '#666e7c',
      '--glass-bg': 'rgba(17, 19, 23, 0.88)',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Deep slate & sky',
    colors: {
      '--surface-0': '#060a14',
      '--surface-1': '#0d1424',
      '--surface-2': '#151e33',
      '--surface-3': '#22304d',
      '--surface-4': '#2f4062',
      '--primary': '#38bdf8',
      '--primary-foreground': '#060a14',
      '--primary-glow': 'rgba(56, 189, 248, 0.20)',
      '--primary-soft': 'rgba(56, 189, 248, 0.10)',
      '--secondary': '#a78bfa',
      '--accent': '#bae6fd',
      '--success': '#34d399',
      '--warning': '#fbbf24',
      '--error': '#fb7185',
      '--info': '#38bdf8',
      '--text-main': '#f8fafc',
      '--text-secondary': '#b6c5dc',
      '--text-muted': '#8fa4c2',
      '--text-dim': '#647996',
      '--glass-bg': 'rgba(13, 20, 36, 0.88)',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Pine & emerald',
    colors: {
      '--surface-0': '#040c0a',
      '--surface-1': '#091713',
      '--surface-2': '#10241d',
      '--surface-3': '#19382e',
      '--surface-4': '#244d40',
      '--primary': '#10b981',
      '--primary-foreground': '#040c0a',
      '--primary-glow': 'rgba(16, 185, 129, 0.20)',
      '--primary-soft': 'rgba(16, 185, 129, 0.10)',
      '--secondary': '#38bdf8',
      '--accent': '#a7f3d0',
      '--success': '#34d399',
      '--warning': '#fbbf24',
      '--error': '#fb7185',
      '--info': '#38bdf8',
      '--text-main': '#f0fdf7',
      '--text-secondary': '#a7d7c5',
      '--text-muted': '#7eb8a2',
      '--text-dim': '#558774',
      '--glass-bg': 'rgba(9, 23, 19, 0.88)',
    },
  },
  {
    id: 'porcelain',
    name: 'Porcelain',
    description: 'Crisp paper & cobalt',
    isLight: true,
    colors: {
      '--surface-0': '#f4f6f9',
      '--surface-1': '#ffffff',
      '--surface-2': '#eef1f6',
      '--surface-3': '#d8dee8',
      '--surface-4': '#c2cad8',
      '--primary': '#1d4ed8',
      '--primary-foreground': '#ffffff',
      '--primary-glow': 'rgba(29, 78, 216, 0.14)',
      '--primary-soft': 'rgba(29, 78, 216, 0.08)',
      '--secondary': '#059669',
      '--accent': '#1e40af',
      '--success': '#047857',
      '--warning': '#b45309',
      '--error': '#be123c',
      '--info': '#1d4ed8',
      '--text-main': '#0f172a',
      '--text-secondary': '#334155',
      '--text-muted': '#526074',
      '--text-dim': '#718096',
      '--glass-bg': 'rgba(255, 255, 255, 0.90)',
    },
  },
  {
    id: 'alabaster',
    name: 'Alabaster',
    description: 'Warm ivory & amber',
    isLight: true,
    colors: {
      '--surface-0': '#f7f4ef',
      '--surface-1': '#fffdf9',
      '--surface-2': '#efeae2',
      '--surface-3': '#dcd4c8',
      '--surface-4': '#c9bfb0',
      '--primary': '#b45309',
      '--primary-foreground': '#ffffff',
      '--primary-glow': 'rgba(180, 83, 9, 0.14)',
      '--primary-soft': 'rgba(180, 83, 9, 0.08)',
      '--secondary': '#047857',
      '--accent': '#92400e',
      '--success': '#047857',
      '--warning': '#a16207',
      '--error': '#b91c1c',
      '--info': '#1d4ed8',
      '--text-main': '#1c1917',
      '--text-secondary': '#44403c',
      '--text-muted': '#5f5750',
      '--text-dim': '#7d746b',
      '--glass-bg': 'rgba(255, 253, 249, 0.92)',
    },
  },
];

function hexToRgb(hex: string): string {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return '216, 176, 91';
  return `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`;
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveEffectiveTheme(theme: Theme, mode: DisplayMode): Theme {
  if (mode === 'system') {
    const wantsLight = !systemPrefersDark();
    if (wantsLight && DARK_THEMES.includes(theme)) {
      return theme === 'aurora' ? 'alabaster' : 'porcelain';
    }
    if (!wantsLight && LIGHT_THEMES.includes(theme)) {
      return theme === 'alabaster' ? 'obsidian' : 'midnight';
    }
    return theme;
  }
  if (mode === 'light' && DARK_THEMES.includes(theme)) {
    return theme === 'aurora' ? 'alabaster' : 'porcelain';
  }
  if (mode === 'dark' && LIGHT_THEMES.includes(theme)) {
    return theme === 'alabaster' ? 'obsidian' : 'midnight';
  }
  return theme;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, preferences, setPreferences, privacyMode, togglePrivacyMode } = useAuth();

  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem('rupeewise_theme');
    return themes.find((t) => t.id === stored) ? (stored as Theme) : 'obsidian';
  });

  const [displayMode, setDisplayModeState] = useState<DisplayMode>(() => {
    const stored = localStorage.getItem('rupeewise_display_mode');
    return stored === 'light' || stored === 'system' || stored === 'dark' ? stored : 'dark';
  });

  // Sync from server preferences once loaded for the authenticated user.
  useEffect(() => {
    if (!user?.id) return;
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
  }, [user?.id, preferences.theme, preferences.displayMode]);

  const setThemeAndMode = useCallback(
    (nextTheme: Theme, nextMode: DisplayMode) => {
      setThemeState(nextTheme);
      setDisplayModeState(nextMode);
      localStorage.setItem('rupeewise_theme', nextTheme);
      localStorage.setItem('rupeewise_display_mode', nextMode);
      if (user?.id) {
        setPreferences({ theme: nextTheme, displayMode: nextMode });
      }
    },
    [user?.id, setPreferences]
  );

  // Clicking a specific theme always switches displayMode to match it, fixing the
  // bug where selecting Porcelain/Alabaster in dark mode silently reverted to Obsidian.
  const setTheme = useCallback(
    (newTheme: Theme) => {
      const target = themes.find((t) => t.id === newTheme);
      const nextMode: DisplayMode = target?.isLight ? 'light' : 'dark';
      setThemeAndMode(newTheme, nextMode);
    },
    [setThemeAndMode]
  );

  const setDisplayMode = useCallback(
    (mode: DisplayMode) => {
      const nextTheme = mode === 'system' ? theme : resolveEffectiveTheme(theme, mode);
      setThemeAndMode(nextTheme, mode);
    },
    [theme, setThemeAndMode]
  );

  useEffect(() => {
    const apply = () => {
      const selected = themes.find((t) => t.id === theme) || themes[0];
      const effectiveId = resolveEffectiveTheme(selected.id, displayMode);
      const effective = themes.find((t) => t.id === effectiveId) || selected;

      const root = document.documentElement;
      Object.entries(effective.colors).forEach(([key, value]) => {
        root.style.setProperty(key, value);
      });
      root.style.colorScheme = effective.isLight ? 'light' : 'dark';
      root.dataset.theme = effective.id;

      if (effective.isLight) {
        document.body.classList.add('light-theme');
        root.classList.add('light-theme');
      } else {
        document.body.classList.remove('light-theme');
        root.classList.remove('light-theme');
      }

      const primaryRgb = hexToRgb(effective.colors['--primary']);
      root.style.setProperty(
        '--glass-border',
        effective.isLight ? 'rgba(15, 23, 42, 0.10)' : `rgba(${primaryRgb}, 0.16)`
      );
      root.style.setProperty(
        '--glass-border-hover',
        effective.isLight ? `rgba(${primaryRgb}, 0.35)` : `rgba(${primaryRgb}, 0.32)`
      );
      root.style.setProperty(
        '--glass-highlight',
        effective.isLight ? 'rgba(255, 255, 255, 0.70)' : 'rgba(255, 255, 255, 0.04)'
      );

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

  const value = useMemo<ThemeContextType>(() => {
    const effective = resolveEffectiveTheme(theme, displayMode);
    return {
      theme,
      setTheme,
      displayMode,
      setDisplayMode,
      setThemeAndMode,
      resolvedIsLight: Boolean(themes.find((t) => t.id === effective)?.isLight),
      themes,
      privacyMode,
      togglePrivacyMode,
    };
  }, [theme, setTheme, displayMode, setDisplayMode, setThemeAndMode, privacyMode, togglePrivacyMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};