import { useSyncExternalStore } from 'react';

// A value kept in localStorage that several components read and update. Changes made in another
// tab arrive through the "storage" event.
export interface StoredValue<T> {
  get(): T;
  set(next: T | ((previous: T) => T)): void;
  subscribe(listener: () => void): () => void;
}

export function readStorage<T>(key: string, parse: (raw: unknown) => T): T {
  let raw: unknown;
  try {
    const text = localStorage.getItem(key);
    raw = text === null ? null : JSON.parse(text);
  } catch {
    raw = null;
  }
  return parse(raw);
}

export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to save ${key}`, e);
  }
}

// `parse` turns whatever is stored (possibly null or an old format) into a valid value.
export function createStoredValue<T>(key: string, parse: (raw: unknown) => T): StoredValue<T> {
  const listeners = new Set<() => void>();
  let cache: { value: T } | null = null;

  const notify = () => listeners.forEach((listener) => listener());

  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      cache = null;
      notify();
    }
  };

  const get = (): T => {
    if (!cache) cache = { value: readStorage(key, parse) };
    return cache.value;
  };

  return {
    get,
    set(next) {
      const previous = get();
      const value = typeof next === 'function' ? (next as (previous: T) => T)(previous) : next;
      if (Object.is(value, previous)) return;
      cache = { value };
      writeStorage(key, value);
      notify();
    },
    subscribe(listener) {
      if (listeners.size === 0) window.addEventListener('storage', onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener('storage', onStorage);
      };
    },
  };
}

export function useStoredValue<T>(stored: StoredValue<T>): T {
  return useSyncExternalStore(stored.subscribe, stored.get);
}
