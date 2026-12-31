import type { DailyQuoteBundle } from '../types';
import { addDays, getLocalDateKey, isDateKey } from './dateUtils';

const CONTENT_URL = `${import.meta.env.BASE_URL}content/`;
const BUNDLE_PREFIX = 'knowlio-content:';
const INDEX_KEY = 'knowlio-content-index';
const MAX_CACHED_DAYS = 90;
const MAX_FALLBACK_TRIES = 3;
// Days are published ahead of time; this many upcoming days are saved for offline use.
const PREFETCH_DAYS = 2;

export interface ContentForDate {
  bundle: DailyQuoteBundle;
  date: string;
  // True when the requested day is not published yet and an earlier day is shown instead.
  isLatestAvailable: boolean;
}

function isBundle(value: unknown): value is DailyQuoteBundle {
  const bundle = value as DailyQuoteBundle | null;
  return Boolean(bundle && typeof bundle.date === 'string' && bundle.languages && typeof bundle.languages === 'object');
}

// undefined means "not published" (404, or something that is not JSON); other failures throw.
async function fetchJson(file: string, signal?: AbortSignal): Promise<unknown | undefined> {
  const response = await fetch(`${CONTENT_URL}${file}`, {
    cache: 'no-cache',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Failed to load ${file}: HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function readCachedBundle(date: string): DailyQuoteBundle | null {
  try {
    const raw = localStorage.getItem(BUNDLE_PREFIX + date);
    const parsed = raw ? JSON.parse(raw) : null;
    return isBundle(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function listCachedBundleDates(): string[] {
  const dates: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(BUNDLE_PREFIX)) {
        const date = key.slice(BUNDLE_PREFIX.length);
        if (isDateKey(date)) dates.push(date);
      }
    }
  } catch (error) {
    console.warn('Could not list locally saved content', error);
  }
  return dates;
}

function cacheBundle(date: string, bundle: DailyQuoteBundle): void {
  try {
    localStorage.setItem(BUNDLE_PREFIX + date, JSON.stringify(bundle));
    const dates = listCachedBundleDates().sort();
    for (const old of dates.slice(0, Math.max(0, dates.length - MAX_CACHED_DAYS))) {
      localStorage.removeItem(BUNDLE_PREFIX + old);
    }
  } catch (e) {
    console.error('Failed to cache bundle', e);
  }
}

function readCachedIndex(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(INDEX_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isDateKey) : [];
  } catch {
    return [];
  }
}

// Network first so a corrected day shows up; the saved copy keeps the app working offline.
export async function getBundle(date: string): Promise<DailyQuoteBundle | null> {
  try {
    const data = await fetchJson(`${date}.json`);
    if (isBundle(data)) {
      cacheBundle(date, data);
      return data;
    }
    return readCachedBundle(date);
  } catch (error) {
    const cached = readCachedBundle(date);
    if (cached) return cached;
    throw error;
  }
}

// Every published day in content/index.json, including days ahead of today, also saved on this
// device so History can list them offline. undefined when the file is not a list; throws when it
// cannot be downloaded.
async function fetchIndex(signal?: AbortSignal): Promise<string[] | undefined> {
  const data = await fetchJson('index.json', signal);
  if (!Array.isArray(data)) return undefined;
  const dates = data.filter(isDateKey);
  if (signal?.aborted) return dates;
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(dates));
  } catch (e) {
    console.error('Failed to cache content index', e);
  }
  return dates;
}

// Published dates up to and including `upTo`, newest first. Future pre-generated days stay hidden.
// `failed` is true when the list could not be downloaded (the dates then come from this device).
export async function listPublishedDates(upTo: string): Promise<{ dates: string[]; failed: boolean }> {
  let dates: string[];
  let failed = false;
  try {
    dates = (await fetchIndex()) ?? readCachedIndex();
  } catch {
    failed = true;
    dates = [...readCachedIndex(), ...listCachedBundleDates()];
  }
  return { dates: [...new Set(dates)].filter((date) => date <= upTo).sort((a, b) => b.localeCompare(a)), failed };
}

export async function listAvailableDates(upTo: string): Promise<string[]> {
  return (await listPublishedDates(upTo)).dates;
}

// The page for `date`, or the latest earlier published page when `date` is not published yet.
export async function getContentForDate(date: string): Promise<ContentForDate | null> {
  let failure: unknown;
  try {
    const bundle = await getBundle(date);
    if (bundle) return { bundle, date, isLatestAvailable: false };
  } catch (error) {
    failure = error;
  }

  const earlier = (await listAvailableDates(date)).filter((d) => d < date).slice(0, MAX_FALLBACK_TRIES);
  for (const earlierDate of earlier) {
    try {
      const bundle = await getBundle(earlierDate);
      if (bundle) return { bundle, date: earlierDate, isLatestAvailable: true };
    } catch {
      // try the next earlier day
    }
  }

  // Avoid more network requests, but don't discard older days already saved on this device.
  const cachedDates = listCachedBundleDates().filter((day) => day < date && !earlier.includes(day)).sort().reverse();
  for (const cachedDate of cachedDates) {
    const bundle = readCachedBundle(cachedDate);
    if (bundle) return { bundle, date: cachedDate, isLatestAvailable: true };
  }

  if (failure) throw failure;
  return null;
}

// Saves what the app needs offline: the list of days (for History) and the next published days,
// so a reader who opens the app after midnight without a connection still gets the new day.
// Upcoming days are only stored: like every saved day they stay hidden until their date, because
// listPublishedDates and getContentForDate only use days up to the date they are asked for.
// Requests go through the service worker, which also keeps them in its "knowlio-content" cache.
export async function saveForOffline(today: string, signal?: AbortSignal): Promise<void> {
  let published: string[] | undefined;
  try {
    published = await fetchIndex(signal);
  } catch {
    return;
  }
  for (let offset = 1; offset <= PREFETCH_DAYS; offset++) {
    const date = addDays(today, offset);
    if (signal?.aborted) return;
    if (!published?.includes(date)) continue;
    try {
      const data = await fetchJson(`${date}.json`, signal);
      if (!signal?.aborted && isBundle(data)) cacheBundle(date, data);
    } catch {
      // Not saved this time; the next visit online tries again.
    }
  }
}

// Runs saveForOffline when the browser is idle, so it never delays the page being shown.
// Returns a function that cancels it (e.g. when the page goes away).
export function scheduleSaveForOffline(today = getLocalDateKey()): () => void {
  if (!navigator.onLine) return () => undefined;
  const controller = new AbortController();
  const run = () => void saveForOffline(today, controller.signal);
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(run, { timeout: 5000 });
    return () => {
      window.cancelIdleCallback(handle);
      controller.abort();
    };
  }
  const handle = window.setTimeout(run, 1000);
  return () => {
    window.clearTimeout(handle);
    controller.abort();
  };
}
