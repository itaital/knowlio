import { createStoredValue } from './storage';

export const TEXT_SIZES = ['normal', 'large', 'xlarge'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const TEXT_SIZE_STORAGE_KEY = 'knowlio-text-size';

// Scale of the reading text (the `text-read-*` sizes in tailwind.config.js). Only the text
// people read grows; the header, buttons and spacing keep their size.
// index.html applies the saved size before the first paint with the same values.
export const TEXT_SIZE_SCALE: Record<TextSize, string> = {
  normal: '1',
  large: '1.15',
  xlarge: '1.3',
};

export function isTextSize(value: unknown): value is TextSize {
  return TEXT_SIZES.includes(value as TextSize);
}

export const textSizeStore = createStoredValue<TextSize>(TEXT_SIZE_STORAGE_KEY, (raw) =>
  isTextSize(raw) ? raw : 'normal',
);

export function applyTextSize(size: TextSize, root: HTMLElement = document.documentElement): void {
  if (size === 'normal') root.style.removeProperty('--reading-scale');
  else root.style.setProperty('--reading-scale', TEXT_SIZE_SCALE[size]);
  root.dataset.textSize = size;
}
