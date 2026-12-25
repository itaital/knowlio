import { addDays, getLocalDateKey, isDateKey } from './dateUtils';
import { createStoredValue } from './storage';

// Consecutive local days on which the app was opened on this device.
export interface Streak {
  count: number;
  lastDate: string | null;
  best: number;
}

export const STREAK_STORAGE_KEY = 'knowlio-streak';

const EMPTY: Streak = { count: 0, lastDate: null, best: 0 };

function toCount(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

export function parseStreak(raw: unknown): Streak {
  const value = raw as Partial<Streak> | null;
  if (!value || typeof value !== 'object' || !isDateKey(value.lastDate ?? null)) return EMPTY;
  const count = Math.max(1, toCount(value.count));
  return { count, lastDate: value.lastDate ?? null, best: Math.max(count, toCount(value.best)) };
}

// The streak after a visit on `today`.
export function nextStreak(streak: Streak, today: string): Streak {
  const { count, lastDate, best } = streak;
  // Same day, or the clock moved back (e.g. travelling west): nothing changes.
  if (lastDate && lastDate >= today) return streak;
  const nextCount = lastDate && addDays(lastDate, 1) === today ? count + 1 : 1;
  return { count: nextCount, lastDate: today, best: Math.max(best, nextCount) };
}

export const streakStore = createStoredValue(STREAK_STORAGE_KEY, parseStreak);

export function recordVisit(today = getLocalDateKey()): Streak {
  streakStore.set((previous) => nextStreak(previous, today));
  return streakStore.get();
}
