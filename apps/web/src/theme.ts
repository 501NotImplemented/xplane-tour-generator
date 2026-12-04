/**
 * Day and night themes. "As in Windows" follows the system setting; the
 * choice is kept in this browser. The page carries the resolved theme in
 * `data-theme` on <html>, which the style sheet reads.
 */
import { useEffect, useState } from 'react';

export const Theme = {
  system: 'system',
  day: 'day',
  night: 'night',
} as const;
export type Theme = (typeof Theme)[keyof typeof Theme];

const StorageKey = 'xtour.theme';
const NightQuery = '(prefers-color-scheme: dark)';

export function loadTheme(): Theme {
  const stored = globalThis.localStorage?.getItem(StorageKey);
  return Object.values(Theme).includes(stored as Theme) ? (stored as Theme) : Theme.system;
}

/** The theme to draw: the system setting decides for "As in Windows". */
export function resolveTheme(
  theme: Theme,
  systemNight: boolean,
): typeof Theme.day | typeof Theme.night {
  if (theme === Theme.system) return systemNight ? Theme.night : Theme.day;
  return theme;
}

export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  useEffect(() => {
    const query = window.matchMedia(NightQuery);
    const apply = (): void => {
      document.documentElement.dataset['theme'] = resolveTheme(theme, query.matches);
    };
    apply();
    localStorage.setItem(StorageKey, theme);
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [theme]);
  return [theme, setTheme];
}
