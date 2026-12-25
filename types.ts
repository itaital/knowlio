
export interface KnowledgeItem {
  title: string;
  text: string;
  // Days with contentVersion 2: space, nature, history, human-body, language, technology, art, food, geography, science.
  category?: string;
}

export interface WhoPerson {
  name: string;
  bio: string;
}

// Where quoteOfTheDay[i] comes from (days with contentVersion 2).
export interface QuoteSource {
  id?: string;
  author?: string;
  // The citation given on Wikiquote, e.g. "Letter to her brother (1894)".
  source?: string;
  // The Wikiquote page.
  url?: string;
}

export interface LanguageContent {
  quoteOfTheDay: string[];
  interestingKnowledge: KnowledgeItem[];
  whoWereThey: WhoPerson[];
  quoteSources?: QuoteSource[];
}

export interface DailyQuoteBundle {
  date: string;
  contentVersion?: number;
  languages: {
    [key: string]: LanguageContent;
  };
}
