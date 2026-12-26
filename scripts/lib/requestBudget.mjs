// Daily request budget for the Gemini free tier.
//
// Free-tier quotas are counted per project, per model and per "quota day", which starts at midnight
// Pacific time (08:00 UTC in winter, 07:00 UTC in summer). Every HTTP request that reaches Google counts,
// including 503 "high demand" and 429 answers; only requests that never got an answer (network errors)
// are free. The budget records the requests of every run of the same quota day in a committed file,
// so a later run on the same day knows what is left.

import fs from 'node:fs';
import path from 'node:path';
import { formatJson } from './contentStore.mjs';

export const DEFAULT_USAGE_PATH = 'data/geminiUsage.json';
// The free tier allowed 20 requests per day per model in December 2026; 18 keeps a margin for
// requests that were answered but not recorded (a cancelled job, a manual test).
export const DEFAULT_DAILY_REQUESTS = 18;

// The quota day (YYYY-MM-DD in America/Los_Angeles) that `nowMs` falls in.
export function quotaDay(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function parseDailyRequests(value) {
  if (value === undefined || value === null || String(value).trim() === '') return DEFAULT_DAILY_REQUESTS;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw new Error(`GEMINI_DAILY_REQUESTS must be a whole number >= 0, got "${value}"`);
  return number;
}

function readUsage(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

// Returns { day, limit, used(model), remaining(model), spend(model), exhaust(model), snapshot() }.
// With a `file`, the usage of the current quota day is read from it and written back after every change,
// so even a run that is cancelled half way leaves an accurate count behind.
export function createRequestBudget({ limit = DEFAULT_DAILY_REQUESTS, file, now = () => Date.now() } = {}) {
  const day = quotaDay(now());
  const stored = file ? readUsage(file) : {};
  const sameDay = stored.quotaDay === day;
  const requests = sameDay && stored.requests && typeof stored.requests === 'object' ? { ...stored.requests } : {};
  const exhausted = new Set(sameDay && Array.isArray(stored.exhausted) ? stored.exhausted : []);

  const snapshot = () => ({
    quotaDay: day,
    requests: Object.fromEntries(Object.entries(requests).sort(([a], [b]) => a.localeCompare(b))),
    exhausted: [...exhausted].sort(),
  });
  const persist = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, formatJson(snapshot()));
  };
  const used = (model) => requests[model] ?? 0;

  return {
    day,
    limit,
    used,
    remaining(model) {
      return exhausted.has(model) ? 0 : Math.max(0, limit - used(model));
    },
    spend(model) {
      requests[model] = used(model) + 1;
      persist();
    },
    // Google reported the daily quota as used up: nothing more is sent to this model until the next quota day.
    exhaust(model) {
      exhausted.add(model);
      persist();
    },
    snapshot,
  };
}
