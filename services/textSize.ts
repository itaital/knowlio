import { createStoredValue } from './storage';

export const TEXT_SIZES = ['normal', 'large', 'xlarge'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const TEXT_SIZE_STORAGE_KEY = 'knowlio-text-size';

// Root font size; every Tailwind size is in rem, so the whole app scales.
// index.html applies the saved size before the first paint with the same values.
export const TEXT_SIZE_SCALE: Record<TextSize, string> = {
  normal: '100%',
  large: '115%',
  xlarge: '130%',
};

export function isTextSize(value: unknown): value is TextSize {
  return TEXT_SIZES.includes(value as TextSize);
}

export const textSizeStore = createStoredValue<TextSize>(TEXT_SIZE_STORAGE_KEY, (raw) =>
  isTextSize(raw) ? raw : 'normal',
);

export function applyTextSize(size: TextSize, root: HTMLElement = document.documentElement): void {
  if (size === 'normal') root.style.removeProperty('font-size');
  else root.style.fontSize = TEXT_SIZE_SCALE[size];
  root.dataset.textSize = size;
}
