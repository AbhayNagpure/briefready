export const THEME_STORAGE_KEY = 'briefready-theme';

export type Theme = 'dark' | 'light';

export function resolveTheme(value: string | null | undefined): Theme {
  return value === 'light' ? 'light' : 'dark';
}

export function readInitialTheme(): Theme {
  if (typeof document !== 'undefined') {
    const documentTheme = document.documentElement.dataset.theme;
    if (documentTheme === 'dark' || documentTheme === 'light') {
      return documentTheme;
    }
  }

  if (typeof window === 'undefined') {
    return 'dark';
  }

  try {
    return resolveTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Keep the in-memory preference when browser storage is unavailable.
  }
}
