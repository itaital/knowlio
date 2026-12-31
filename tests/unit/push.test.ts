import { describe, expect, test, vi } from 'vitest';
import { PUSH_RETRY_MS, currentTimeZone, pushStore, syncPush } from '../../services/push';

// Runs in the "push" Vitest project (vitest.config.ts), where push is configured.
const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }));

vi.mock('../../services/pushClient', () => ({ subscribe, unsubscribe: vi.fn() }));

// In-memory stand-ins for the Firebase SDK, used by the real services/pushClient (vi.importActual).
const firebase = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>(), token: 'token-1', deletedTokens: 0 }));
type Ref = { id: string };

vi.mock('firebase/app', () => ({ getApps: () => [], getApp: () => ({}), initializeApp: () => ({}) }));
vi.mock('firebase/app-check', () => ({ initializeAppCheck: () => ({}), ReCaptchaV3Provider: class {} }));
vi.mock('firebase/auth', () => ({
  initializeAuth: () => ({ authStateReady: async () => {}, currentUser: { uid: 'user-1' } }),
  signInAnonymously: async () => ({ user: { uid: 'user-1' } }),
  connectAuthEmulator: () => {},
  browserLocalPersistence: {},
  indexedDBLocalPersistence: {},
}));
vi.mock('firebase/firestore/lite', () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => {},
  doc: (_db: unknown, _collection: string, id: string): Ref => ({ id }),
  getDoc: async ({ id }: Ref) => ({ exists: () => firebase.docs.has(id), data: () => firebase.docs.get(id) }),
  setDoc: async ({ id }: Ref, data: Record<string, unknown>) => void firebase.docs.set(id, data),
  updateDoc: async ({ id }: Ref, data: Record<string, unknown>) => void firebase.docs.set(id, { ...firebase.docs.get(id), ...data }),
  deleteDoc: async ({ id }: Ref) => void firebase.docs.delete(id),
  serverTimestamp: () => 'server-time',
}));
vi.mock('firebase/messaging', () => ({
  isSupported: async () => true,
  getMessaging: () => ({}),
  getToken: async () => firebase.token,
  deleteToken: async () => {
    firebase.deletedTokens += 1;
    firebase.token = `token-${firebase.deletedTokens + 1}`;
    return true;
  },
}));

describe('push client', () => {
  test('a subscription the sender removed is created again with a new token, not the refused one', async () => {
    vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockReturnValue(Promise.resolve({} as ServiceWorkerRegistration));
    const client = await vi.importActual<typeof import('../../services/pushClient')>('../../services/pushClient');

    await client.subscribe({ language: 'en', timeZone: 'Asia/Jerusalem' });
    expect(firebase.docs.get('user-1')).toMatchObject({ token: 'token-1', language: 'en' });

    // Still there: the same token, no renewal.
    await client.subscribe({ language: 'he', timeZone: 'Asia/Jerusalem', renewIfRemoved: true });
    expect(firebase.docs.get('user-1')).toMatchObject({ token: 'token-1', language: 'he' });
    expect(firebase.deletedTokens).toBe(0);

    // The sender deleted it because FCM refused the token.
    firebase.docs.delete('user-1');
    await client.subscribe({ language: 'he', timeZone: 'Asia/Jerusalem', renewIfRemoved: true });
    expect(firebase.docs.get('user-1')).toMatchObject({ token: 'token-2', language: 'he' });
    expect(firebase.deletedTokens).toBe(1);
  });
});

describe('push sync', () => {
  test('a refused update (firestore.rules allows one a minute) is tried once more later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(Notification, 'permission', 'get').mockReturnValue('granted');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    subscribe.mockReset();
    subscribe.mockRejectedValue(new Error('Missing or insufficient permissions.'));
    pushStore.set({ enabled: true, language: 'he', timeZone: currentTimeZone(), syncedAt: new Date().toISOString() });

    await syncPush('en');
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(pushStore.get().language).toBe('he');

    subscribe.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(PUSH_RETRY_MS);
    await vi.waitFor(() => expect(pushStore.get().language).toBe('en'));
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(subscribe).toHaveBeenLastCalledWith({ language: 'en', timeZone: expect.any(String), renewIfRemoved: true });
    expect(pushStore.get().language).toBe('en');

    // Only once: a second failure waits for the next language change or app start.
    subscribe.mockRejectedValue(new Error('offline'));
    pushStore.set({ enabled: true, language: 'en', timeZone: currentTimeZone(), syncedAt: new Date().toISOString() });
    await syncPush('he');
    await vi.advanceTimersByTimeAsync(PUSH_RETRY_MS);
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalledTimes(4));
    await vi.advanceTimersByTimeAsync(PUSH_RETRY_MS * 2);
    expect(subscribe).toHaveBeenCalledTimes(4);
  });

  test('a newer sync replaces a pending retry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(Notification, 'permission', 'get').mockReturnValue('granted');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    subscribe.mockReset();
    subscribe.mockRejectedValueOnce(new Error('Missing or insufficient permissions.'));
    subscribe.mockResolvedValue(undefined);
    pushStore.set({ enabled: true, language: 'en', timeZone: currentTimeZone(), syncedAt: new Date().toISOString() });

    await syncPush('he');
    await syncPush('en');
    await vi.advanceTimersByTimeAsync(PUSH_RETRY_MS);
    // The first change failed and the user went back to English: nothing is left to send.
    expect(subscribe).toHaveBeenCalledTimes(1);
  });
});
