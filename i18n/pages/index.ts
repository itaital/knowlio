import type { LanguageCode } from '../translate';
import en from './en';
import he from './he';
import type { LegalPages } from './types';

// Every UI language must provide both pages (TypeScript reports a missing one).
export const LEGAL_PAGES: Record<LanguageCode, LegalPages> = { en, he };
