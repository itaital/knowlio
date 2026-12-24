// Shared rules for Knowlio daily content. Used by the generator, the validator CLI and the tests.

export const LANGUAGES = ['en', 'he'];
export const QUOTES_PER_DAY = 3;
export const FACTS_PER_DAY = 5;
export const FACT_WORDS_MIN = 35;
export const FACT_WORDS_MAX = 70;
export const BIO_WORDS_MIN = 8;
export const BIO_WORDS_MAX = 120;
// Day files written by the current generator carry this version and get the stricter quality rules
// (quote bank, review, variety; see qualityRules.mjs). Older files have no version and keep the base rules.
export const CONTENT_VERSION = 2;

export function hasQualityRules(bundle) {
  return Number.isInteger(bundle?.contentVersion) && bundle.contentVersion >= CONTENT_VERSION;
}

const HEBREW_CHARS = /[\u0590-\u05ff]/;
// Mojibake from broken UTF-8 round trips, including the Hebrew geresh followed by Latin-1 noise.
const BAD_ENCODING = /Ã|Â|â€|�|[\u0080-\u009f]|\u05f3[\u00a0-\u00ff\u2010-\u203a\u20ac\u2122]/;

export function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Whole days from `from` to `to` (negative when `to` is earlier).
export function dayDiff(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// today, today + 1, ..., today + ahead
export function datesFromToday(today, ahead) {
  return Array.from({ length: ahead + 1 }, (_, offset) => addDays(today, offset));
}

export function wordCount(text) {
  const matches = String(text ?? '').trim().match(/\S+/g);
  return matches ? matches.length : 0;
}

export function parseQuote(quote) {
  const parts = String(quote ?? '').split(/\s[-–—]\s/);
  if (parts.length < 2) return { text: String(quote ?? '').trim(), author: '' };
  return { text: parts.slice(0, -1).join(' - ').trim(), author: parts.at(-1).trim() };
}

// Used for repeat detection: ignores case, punctuation and spacing.
export function normalizeKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasEncodingArtifacts(value) {
  return BAD_ENCODING.test(value);
}

function checkScript(lang, label, value, errors) {
  const hasHebrew = HEBREW_CHARS.test(value);
  if (lang === 'he' && !hasHebrew) errors.push(`${label} contains no Hebrew characters`);
  if (lang === 'en' && hasHebrew) errors.push(`${label} contains Hebrew characters in the English block`);
}

function validateLanguage(lang, content, errors) {
  const where = (suffix) => `${lang}: ${suffix}`;
  if (!content || typeof content !== 'object') {
    errors.push(where('missing language content'));
    return;
  }

  const { quoteOfTheDay: quotes, whoWereThey: people, interestingKnowledge: facts } = content;

  if (!Array.isArray(quotes) || quotes.length !== QUOTES_PER_DAY) {
    errors.push(where(`quoteOfTheDay must contain exactly ${QUOTES_PER_DAY} quotes`));
  }
  if (!Array.isArray(people) || people.length !== QUOTES_PER_DAY) {
    errors.push(where(`whoWereThey must contain exactly ${QUOTES_PER_DAY} people`));
  }
  if (!Array.isArray(facts) || facts.length !== FACTS_PER_DAY) {
    errors.push(where(`interestingKnowledge must contain exactly ${FACTS_PER_DAY} facts`));
  }

  const peopleNames = new Set();
  for (const [index, person] of (Array.isArray(people) ? people : []).entries()) {
    const label = where(`whoWereThey[${index}]`);
    if (!person || !isNonEmptyString(person.name) || !isNonEmptyString(person.bio)) {
      errors.push(`${label} must have a non-empty name and bio`);
      continue;
    }
    if (hasEncodingArtifacts(person.name) || hasEncodingArtifacts(person.bio)) {
      errors.push(`${label} has encoding artifacts`);
    }
    const words = wordCount(person.bio);
    if (words < BIO_WORDS_MIN || words > BIO_WORDS_MAX) {
      errors.push(`${label} bio has ${words} words (expected ${BIO_WORDS_MIN}-${BIO_WORDS_MAX})`);
    }
    checkScript(lang, `${label} name`, person.name, errors);
    checkScript(lang, `${label} bio`, person.bio, errors);
    const key = normalizeKey(person.name);
    if (peopleNames.has(key)) errors.push(`${label} repeats person "${person.name}"`);
    peopleNames.add(key);
  }

  const authors = new Set();
  const quoteKeys = new Set();
  for (const [index, quote] of (Array.isArray(quotes) ? quotes : []).entries()) {
    const label = where(`quoteOfTheDay[${index}]`);
    if (!isNonEmptyString(quote)) {
      errors.push(`${label} must be a non-empty string`);
      continue;
    }
    if (hasEncodingArtifacts(quote)) errors.push(`${label} has encoding artifacts`);
    checkScript(lang, label, quote, errors);

    const { text, author } = parseQuote(quote);
    if (!author || !text) {
      errors.push(`${label} must be formatted as "Quote - Author"`);
      continue;
    }
    const authorKey = normalizeKey(author);
    if (!peopleNames.has(authorKey)) {
      errors.push(`${label} author "${author}" has no matching whoWereThey biography`);
    }
    if (authors.has(authorKey)) errors.push(`${label} repeats author "${author}" within the day`);
    authors.add(authorKey);
    const quoteKey = normalizeKey(text);
    if (quoteKeys.has(quoteKey)) errors.push(`${label} repeats a quote within the day`);
    quoteKeys.add(quoteKey);
  }

  const titles = new Set();
  for (const [index, fact] of (Array.isArray(facts) ? facts : []).entries()) {
    const label = where(`interestingKnowledge[${index}]`);
    if (!fact || !isNonEmptyString(fact.title) || !isNonEmptyString(fact.text)) {
      errors.push(`${label} must have a non-empty title and text`);
      continue;
    }
    if (hasEncodingArtifacts(fact.title) || hasEncodingArtifacts(fact.text)) {
      errors.push(`${label} has encoding artifacts`);
    }
    const words = wordCount(fact.text);
    if (words < FACT_WORDS_MIN || words > FACT_WORDS_MAX) {
      errors.push(`${label} "${fact.title}" text has ${words} words (expected ${FACT_WORDS_MIN}-${FACT_WORDS_MAX})`);
    }
    checkScript(lang, `${label} title`, fact.title, errors);
    checkScript(lang, `${label} text`, fact.text, errors);
    const titleKey = normalizeKey(fact.title);
    if (titles.has(titleKey)) errors.push(`${label} repeats fact title "${fact.title}" within the day`);
    titles.add(titleKey);
  }
}

// Structural and in-day checks for one day file. Returns a list of error strings.
export function validateBundle(bundle, { expectedDate } = {}) {
  const errors = [];
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return ['bundle must be an object'];
  }

  if (!isDateKey(bundle.date)) {
    errors.push(`date "${bundle.date}" is not a valid YYYY-MM-DD date`);
  } else if (expectedDate && bundle.date !== expectedDate) {
    errors.push(`date "${bundle.date}" does not match the expected date ${expectedDate}`);
  }

  const languages = bundle.languages;
  if (!languages || typeof languages !== 'object' || Array.isArray(languages)) {
    errors.push('languages must be an object');
    return errors;
  }

  for (const lang of Object.keys(languages)) {
    if (!LANGUAGES.includes(lang)) errors.push(`unsupported language "${lang}"`);
  }
  for (const lang of LANGUAGES) {
    validateLanguage(lang, languages[lang], errors);
  }
  return errors;
}

export function emptyHistory() {
  return Object.fromEntries(LANGUAGES.map((lang) => [lang, { quotes: new Set(), factTitles: new Set() }]));
}

export function addToHistory(history, bundle) {
  for (const lang of LANGUAGES) {
    const content = bundle?.languages?.[lang];
    if (!content) continue;
    for (const quote of content.quoteOfTheDay ?? []) {
      history[lang].quotes.add(normalizeKey(parseQuote(quote).text));
    }
    for (const fact of content.interestingKnowledge ?? []) {
      history[lang].factTitles.add(normalizeKey(fact.title));
    }
  }
}

export function buildHistory(bundles) {
  const history = emptyHistory();
  for (const bundle of bundles) addToHistory(history, bundle);
  return history;
}

// Checks a bundle against content that is already saved (quotes and fact titles may never repeat).
export function findRepeats(bundle, history) {
  const errors = [];
  for (const lang of LANGUAGES) {
    const content = bundle?.languages?.[lang];
    if (!content) continue;
    for (const quote of content.quoteOfTheDay ?? []) {
      if (history[lang].quotes.has(normalizeKey(parseQuote(quote).text))) {
        errors.push(`${lang}: quote already used on another day: "${quote}"`);
      }
    }
    for (const fact of content.interestingKnowledge ?? []) {
      if (history[lang].factTitles.has(normalizeKey(fact.title))) {
        errors.push(`${lang}: fact title already used on another day: "${fact.title}"`);
      }
    }
  }
  return errors;
}

// days: array of { date, bundle } sorted ascending. Reports repeats on the later day.
export function validateDays(days) {
  const errors = [];
  const history = emptyHistory();
  for (const { date, bundle } of days) {
    for (const error of validateBundle(bundle, { expectedDate: date })) errors.push(`${date}: ${error}`);
    for (const error of findRepeats(bundle, history)) errors.push(`${date}: ${error}`);
    addToHistory(history, bundle);
  }
  return errors;
}

// index: parsed index.json, dayDates: dates that have a day file.
export function validateIndex(index, dayDates) {
  if (!Array.isArray(index)) return ['index.json must be an array of YYYY-MM-DD dates'];

  const errors = [];
  const invalid = index.filter((date) => !isDateKey(date));
  for (const date of invalid) errors.push(`index.json: "${date}" is not a valid YYYY-MM-DD date`);
  if (invalid.length) return errors;

  const sorted = [...new Set(index)].sort();
  if (sorted.length !== index.length) errors.push('index.json: contains duplicate dates');
  else if (sorted.some((date, i) => date !== index[i])) errors.push('index.json: dates must be sorted ascending');

  const listed = new Set(index);
  const present = new Set(dayDates);
  for (const date of present) if (!listed.has(date)) errors.push(`index.json: missing ${date}`);
  for (const date of listed) if (!present.has(date)) errors.push(`index.json: lists ${date} but ${date}.json does not exist`);
  return errors;
}
