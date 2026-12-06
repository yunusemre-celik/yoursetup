import { useCallback, useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'hz_theme_v2';
export const DEFAULT_PRIMARY_COLOR = '#5865F2';
export const DEFAULT_SECONDARY_COLOR = '#313338';

interface StoredTheme {
  primaryColor: string;
  secondaryColor: string;
}

function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function parseHex(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

function mixHex(baseHex: string, targetHex: string, weight: number): string {
  const [r1, g1, b1] = parseHex(baseHex);
  const [r2, g2, b2] = parseHex(targetHex);
  const w = Math.max(0, Math.min(1, weight));
  return toHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

function loadStoredTheme(): StoredTheme {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) {
      return {
        primaryColor: DEFAULT_PRIMARY_COLOR,
        secondaryColor: DEFAULT_SECONDARY_COLOR,
      };
    }
    const parsed = JSON.parse(raw) as {
      primaryColor?: unknown;
      secondaryColor?: unknown;
    };
    return {
      primaryColor: isValidHex(parsed.primaryColor)
        ? parsed.primaryColor
        : DEFAULT_PRIMARY_COLOR,
      secondaryColor: isValidHex(parsed.secondaryColor)
        ? parsed.secondaryColor
        : DEFAULT_SECONDARY_COLOR,
    };
  } catch {
    return {
      primaryColor: DEFAULT_PRIMARY_COLOR,
      secondaryColor: DEFAULT_SECONDARY_COLOR,
    };
  }
}

function applyThemeToDocument(primaryColor: string, secondaryColor: string): void {
  if (typeof document === 'undefined') return;
  const primary = isValidHex(primaryColor) ? primaryColor : DEFAULT_PRIMARY_COLOR;
  const secondary = isValidHex(secondaryColor) ? secondaryColor : DEFAULT_SECONDARY_COLOR;

  const accentHover =
    primary.toLowerCase() === '#5865f2' ? '#4752C4' : mixHex(primary, '#000000', 0.16);

  const bgChat = secondary;
  const bgSidebar = mixHex(secondary, '#000000', 0.12);
  const bgPanel = mixHex(secondary, '#000000', 0.28);
  const bgRail = mixHex(secondary, '#000000', 0.39);
  const bgInput = mixHex(secondary, '#FFFFFF', 0.04);
  const bgHover = mixHex(secondary, '#FFFFFF', 0.025);

  const root = document.documentElement;
  root.style.setProperty('--hz-bg-rail', bgRail);
  root.style.setProperty('--hz-bg-sidebar', bgSidebar);
  root.style.setProperty('--hz-bg-chat', bgChat);
  root.style.setProperty('--hz-bg-panel', bgPanel);
  root.style.setProperty('--hz-bg-input', bgInput);
  root.style.setProperty('--hz-bg-hover', bgHover);
  root.style.setProperty('--hz-accent', primary);
  root.style.setProperty('--hz-accent-hover', accentHover);
}

export interface UseThemeResult {
  primaryColor: string;
  secondaryColor: string;
  setPrimaryColor: (hex: string) => void;
  setSecondaryColor: (hex: string) => void;
  resetTheme: () => void;
}

export function useTheme(): UseThemeResult {
  const [theme, setTheme] = useState<StoredTheme>(loadStoredTheme);

  useEffect(() => {
    applyThemeToDocument(theme.primaryColor, theme.secondaryColor);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  const setPrimaryColor = useCallback((hex: string) => {
    if (!isValidHex(hex)) return;
    setTheme((prev) => ({ ...prev, primaryColor: hex }));
  }, []);

  const setSecondaryColor = useCallback((hex: string) => {
    if (!isValidHex(hex)) return;
    setTheme((prev) => ({ ...prev, secondaryColor: hex }));
  }, []);

  const resetTheme = useCallback(() => {
    setTheme({
      primaryColor: DEFAULT_PRIMARY_COLOR,
      secondaryColor: DEFAULT_SECONDARY_COLOR,
    });
  }, []);

  return {
    primaryColor: theme.primaryColor,
    secondaryColor: theme.secondaryColor,
    setPrimaryColor,
    setSecondaryColor,
    resetTheme,
  };
}
