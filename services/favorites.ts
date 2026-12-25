import { isLanguageCode } from '../i18n/languages';
import type { ContentItem, ItemType } from './contentItems';
import { isDateKey } from './dateUtils';
import { createStoredValue, useStoredValue } from './storage';

// Saved items keep a full copy of their text, so the Saved view works offline and
// does not depend on the day still being cached.
export interface FavoriteItem extends ContentItem {
  savedAt: string;
}

export const FAVORITES_STORAGE_KEY = 'knowlio-favorites';

const ITEM_TYPES: readonly ItemType[] = ['quote', 'fact', 'person'];
const TYPE_ORDER: Record<ItemType, number> = { quote: 0, fact: 1, person: 2 };

function isFavorite(value: unknown): value is FavoriteItem {
  const item = value as FavoriteItem | null;
  return Boolean(
    item &&
      typeof item.id === 'string' &&
      ITEM_TYPES.includes(item.type) &&
      isDateKey(item.date) &&
      isLanguageCode(item.language) &&
      typeof item.text === 'string' &&
      typeof item.savedAt === 'string',
  );
}

export function parseFavorites(raw: unknown): FavoriteItem[] {
  return Array.isArray(raw) ? raw.filter(isFavorite) : [];
}

export const favoritesStore = createStoredValue(FAVORITES_STORAGE_KEY, parseFavorites);

export function toggleFavorite(item: ContentItem, now = new Date()): boolean {
  let saved = false;
  favoritesStore.set((favorites) => {
    if (favorites.some((favorite) => favorite.id === item.id)) {
      return favorites.filter((favorite) => favorite.id !== item.id);
    }
    saved = true;
    return [...favorites, { ...item, savedAt: now.toISOString() }];
  });
  return saved;
}

export function removeFavorite(id: string): void {
  favoritesStore.set((favorites) => favorites.filter((favorite) => favorite.id !== id));
}

// Newest day first; within a day quotes, then facts, then people, in page order.
export function sortFavorites(favorites: FavoriteItem[]): FavoriteItem[] {
  return [...favorites].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.index - b.index,
  );
}

export function useFavorites(): FavoriteItem[] {
  return useStoredValue(favoritesStore);
}

export function useIsFavorite(id: string): boolean {
  return useFavorites().some((favorite) => favorite.id === id);
}
