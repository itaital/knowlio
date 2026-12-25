import { createStoredValue } from './storage';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'knowlio-theme';

// index.html applies the saved theme before the first paint.
export const themeStore = createStoredValue<Theme>(THEME_STORAGE_KEY, (raw) => (raw === 'dark' ? 'dark' : 'light'));

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.classList.toggle('dark', theme === 'dark');
}
