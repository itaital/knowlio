// Scheduling and message rules for the daily push notification. No Firebase imports here, so the
// logic is tested offline (scripts/tests/push.test.mjs); scripts/sendDailyPush.mjs does the I/O.

export const SUBSCRIPTIONS_COLLECTION = 'pushSubscriptions';
export const LANGUAGES = ['en', 'he'];
// Notifications go out from 08:00 local time. A run that comes later than LATEST_HOUR (GitHub's
// hourly schedule can be late or skipped) waits for the next day instead of notifying in the afternoon.
export const SEND_HOUR = 8;
export const LATEST_HOUR = 12;
// An undelivered notification (device offline) expires after this many seconds.
export const MESSAGE_TTL_SECONDS = 6 * 60 * 60;
// Web Push topic: a newer daily message replaces an undelivered older one.
export const WEB_PUSH_TOPIC = 'knowlio-daily';
export const MAX_TOPIC_LENGTH = 120;

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

// Errors about FCM itself, not the token: the next hourly run tries again.
const TEMPORARY_ERROR_CODES = new Set([
  'messaging/server-unavailable',
  'messaging/internal-error',
  'messaging/unknown-error',
  'messaging/message-rate-exceeded',
  'messaging/device-message-rate-exceeded',
  'app/network-error',
  'app/network-timeout',
]);

// A subscription whose sends keep failing (a junk token FCM does not report as invalid, a broken
// push endpoint) is removed: after MAX_SEND_FAILURES failed sends in a row when the last error is
// not temporary, or after MAX_FAILING_DAYS without any delivery. The app creates it again, with a
// new token, the next time it syncs (services/push.ts).
export const MAX_SEND_FAILURES = 3;
export const MAX_FAILING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length === 0 || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

// Wall-clock date and time of `date` in `timeZone`.
export function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

export function dateKey({ year, month, day }) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function localDateKey(date, timeZone) {
  return dateKey(localParts(date, timeZone));
}

// UTC offset of `timeZone` (milliseconds) at the instant `ms`.
function offsetAt(ms, timeZone) {
  const p = localParts(new Date(ms), timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

// The instant at which the wall clock in `timeZone` shows the given local time.
export function zonedTimeToUtc({ year, month, day, hour, minute = 0 }, timeZone) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let utc = wall - offsetAt(wall, timeZone);
  // Second pass for the offset at the actual instant (daylight saving changes).
  const corrected = wall - offsetAt(utc, timeZone);
  if (corrected !== utc) utc = corrected;
  return new Date(utc);
}

// The first SEND_HOUR:00 local time strictly after `now`.
export function nextSendTime(now, timeZone, hour = SEND_HOUR) {
  const today = localParts(now, timeZone);
  let candidate = zonedTimeToUtc({ ...today, hour, minute: 0 }, timeZone);
  if (candidate.getTime() <= now.getTime()) {
    const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
    candidate = zonedTimeToUtc(
      { year: tomorrow.getUTCFullYear(), month: tomorrow.getUTCMonth() + 1, day: tomorrow.getUTCDate(), hour, minute: 0 },
      timeZone,
    );
  }
  return candidate;
}

// What to do with a subscription whose nextSendAt has passed:
//   { action: 'send', language, localDate, nextSendAt }  inside the morning window, not sent today
//   { action: 'reschedule', nextSendAt }                 too early, too late or already sent today
//   { action: 'delete', reason }                         unusable data
export function planDelivery(subscription, now) {
  const { token, language, timeZone, lastSentDate } = subscription ?? {};
  if (typeof token !== 'string' || token.length === 0) return { action: 'delete', reason: 'missing token' };
  if (!isValidTimeZone(timeZone)) return { action: 'delete', reason: 'invalid time zone' };
  const local = localParts(now, timeZone);
  const localDate = dateKey(local);
  const nextSendAt = nextSendTime(now, timeZone);
  if (local.hour >= SEND_HOUR && local.hour < LATEST_HOUR && lastSentDate !== localDate) {
    return { action: 'send', language: LANGUAGES.includes(language) ? language : 'en', localDate, nextSendAt };
  }
  return { action: 'reschedule', nextSendAt };
}

// Short teaser for the notification body: the day's first fact title in that language.
export function dailyTopic(bundle, language) {
  const title = bundle?.languages?.[language]?.interestingKnowledge?.[0]?.title;
  if (typeof title !== 'string') return '';
  const clean = title.replace(/\s+/g, ' ').trim();
  return clean.length <= MAX_TOPIC_LENGTH ? clean : `${clean.slice(0, MAX_TOPIC_LENGTH - 1).trimEnd()}…`;
}

// An FCM data message. The app's service worker turns it into a notification in `lang`,
// using the app's own dictionaries (service-worker.ts).
export function buildMessage({ token, language, localDate, topic }) {
  const data = { type: 'daily', lang: language, date: localDate };
  if (topic) data.topic = topic;
  return {
    token,
    data,
    webpush: {
      headers: { TTL: String(MESSAGE_TTL_SECONDS), Urgency: 'normal', Topic: WEB_PUSH_TOPIC },
    },
  };
}

// True when FCM says the token will never work again, so the subscription can be deleted.
export function isInvalidTokenError(error) {
  const code = error?.code ?? error?.errorInfo?.code;
  if (INVALID_TOKEN_CODES.has(code)) return true;
  return code === 'messaging/invalid-argument' && /registration token/i.test(String(error?.message ?? ''));
}

export function isTemporaryError(error) {
  return TEMPORARY_ERROR_CODES.has(error?.code ?? error?.errorInfo?.code);
}

// Firestore Timestamp (Admin SDK) or Date.
function toDate(value) {
  if (value instanceof Date) return value;
  return typeof value?.toDate === 'function' ? value.toDate() : null;
}

// What to do after a failed send that was not an invalid token. `subscription` holds the failures
// so far (sendFailures, failingSince); `tomorrow` is the next regular send time.
//   { action: 'retry', nextSendAt, sendFailures, failingSince }
//   { action: 'drop', reason }
export function planRetry(subscription, error, now, tomorrow) {
  const sendFailures = (Number(subscription?.sendFailures) || 0) + 1;
  const failingSince = toDate(subscription?.failingSince) ?? now;
  const temporary = isTemporaryError(error);
  if (now.getTime() - failingSince.getTime() >= MAX_FAILING_DAYS * DAY_MS) {
    return { action: 'drop', reason: `nothing delivered for ${MAX_FAILING_DAYS} days` };
  }
  if (!temporary && sendFailures >= MAX_SEND_FAILURES) {
    return { action: 'drop', reason: `${sendFailures} failed sends in a row` };
  }
  // Just after this run's cut-off, so the next run picks it up again (still inside the morning window).
  const nextSendAt = temporary ? new Date(now.getTime() + 1000) : tomorrow;
  return { action: 'retry', nextSendAt, sendFailures, failingSince };
}
