import { PUSH_CONFIGURED } from '../config';
import type { LanguageCode } from '../i18n/languages';
import { createStoredValue, useStoredValue } from './storage';

// Daily push notifications (Firebase Cloud Messaging). This module is small and always loaded;
// the Firebase SDK lives in ./pushClient and is only downloaded when push is used.

export interface PushState {
  enabled: boolean;
  language?: string;
  timeZone?: string;
  syncedAt?: string;
}

export const PUSH_STORAGE_KEY = 'knowlio-push';
export const PUSH_BANNER_STORAGE_KEY = 'knowlio-push-banner-dismissed';
// Refresh the token and settings on the server at least this often (FCM tokens can change).
export const PUSH_RESYNC_MS = 7 * 24 * 60 * 60 * 1000;

export const pushStore = createStoredValue<PushState>(PUSH_STORAGE_KEY, (raw) => {
  const value = raw as PushState | null;
  return value && typeof value === 'object' && value.enabled === true ? value : { enabled: false };
});

export const pushBannerDismissedStore = createStoredValue<boolean>(PUSH_BANNER_STORAGE_KEY, (raw) => raw === true);

export function usePushState(): PushState {
  return useStoredValue(pushStore);
}

export type PushAvailability = 'unconfigured' | 'unsupported' | 'needs-install' | 'available';

export function isIos(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator;
  // iPadOS reports itself as a Mac with touch support.
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function getPushAvailability(): PushAvailability {
  if (!PUSH_CONFIGURED) return 'unconfigured';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (supported) return 'available';
  // Safari on iOS offers Web Push only to apps added to the Home Screen.
  return isIos() && !isStandalone() ? 'needs-install' : 'unsupported';
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

export function currentTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

const loadClient = () => import('./pushClient');

export type EnableResult = 'on' | 'denied' | 'dismissed' | 'error';

// Must be called directly from a click: browsers (Safari in particular) only show the
// permission prompt in response to a user gesture.
export async function enablePush(language: LanguageCode): Promise<EnableResult> {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'dismissed';
  try {
    const timeZone = currentTimeZone();
    const client = await loadClient();
    await client.subscribe({ language, timeZone });
    pushStore.set({ enabled: true, language, timeZone, syncedAt: new Date().toISOString() });
    pushBannerDismissedStore.set(true);
    return 'on';
  } catch (error) {
    console.error('Could not enable push notifications', error);
    return 'error';
  }
}

export async function disablePush(): Promise<boolean> {
  try {
    const client = await loadClient();
    await client.unsubscribe();
    pushStore.set({ enabled: false });
    return true;
  } catch (error) {
    console.error('Could not disable push notifications', error);
    return false;
  }
}

// Keeps the server copy current: language and time zone changes, token refresh, and
// cleanup when the permission was revoked in the browser settings.
// firestore.rules refuses a second change within a minute (for example two language changes in
// a row); a failed update is tried once more after PUSH_RETRY_MS unless another sync starts first.
export const PUSH_RETRY_MS = 65_000;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

export async function syncPush(language: LanguageCode, now = Date.now(), retry = true): Promise<void> {
  clearTimeout(retryTimer);
  retryTimer = undefined;
  const state = pushStore.get();
  if (!state.enabled || !PUSH_CONFIGURED) return;
  if (notificationPermission() !== 'granted') {
    pushStore.set({ enabled: false });
    try {
      await (await loadClient()).unsubscribe();
    } catch (error) {
      console.warn('Could not remove the push subscription', error);
    }
    return;
  }
  const timeZone = currentTimeZone();
  const syncedAt = state.syncedAt ? Date.parse(state.syncedAt) : NaN;
  const fresh = now - syncedAt < PUSH_RESYNC_MS;
  if (fresh && state.language === language && state.timeZone === timeZone) return;
  try {
    // The sender removes a subscription whose token keeps failing; renewIfRemoved stores a new token.
    await (await loadClient()).subscribe({ language, timeZone, renewIfRemoved: true });
    pushStore.set({ enabled: true, language, timeZone, syncedAt: new Date(now).toISOString() });
  } catch (error) {
    console.warn('Could not update the push subscription', error);
    if (retry) retryTimer = setTimeout(() => void syncPush(language, Date.now(), false), PUSH_RETRY_MS);
  }
}
