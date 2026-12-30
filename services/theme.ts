import { createStoredValue } from './storage';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'knowlio-theme';

// Browser bar color per theme (index.html sets it before the first paint).
export const THEME_COLORS: Record<Theme, string> = { light: '#4f46e5', dark: '#0f172a' };

// index.html applies the saved theme before the first paint.
export const themeStore = createStoredValue<Theme>(THEME_STORAGE_KEY, (raw) => (raw === 'dark' ? 'dark' : 'light'));

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.classList.toggle('dark', theme === 'dark');
  root.ownerDocument.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}
