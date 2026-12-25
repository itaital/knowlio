import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { favoritesStore } from '../../services/favorites';
import { pushBannerDismissedStore, pushStore } from '../../services/push';
import type { StoredValue } from '../../services/storage';
import { streakStore } from '../../services/streak';
import { textSizeStore } from '../../services/textSize';
import { themeStore } from '../../services/theme';

const STORES: StoredValue<unknown>[] = [favoritesStore, streakStore, textSizeStore, themeStore, pushStore, pushBannerDismissedStore];
const ORIGINAL_URL = window.location.href;

// The stores keep the last value in memory; a "storage" event (what another tab would send)
// makes them read localStorage again.
function reloadStores() {
  for (const store of STORES) {
    const unsubscribe = store.subscribe(() => {});
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    unsubscribe();
  }
}

beforeEach(() => {
  localStorage.clear();
  reloadStores();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  reloadStores();
  window.history.replaceState(null, '', ORIGINAL_URL);
  const root = document.documentElement;
  root.removeAttribute('dir');
  root.removeAttribute('lang');
  root.removeAttribute('data-text-size');
  root.style.fontSize = '';
  root.classList.remove('dark');
});
