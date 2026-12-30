import { describe, expect, test, vi } from 'vitest';
import { PUSH_RETRY_MS, currentTimeZone, pushStore, syncPush } from '../../services/push';

// Runs in the "push" Vitest project (vitest.config.ts), where push is configured.
const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }));

vi.mock('../../services/pushClient', () => ({ subscribe, unsubscribe: vi.fn() }));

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
    expect(subscribe).toHaveBeenLastCalledWith({ language: 'en', timeZone: expect.any(String) });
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
