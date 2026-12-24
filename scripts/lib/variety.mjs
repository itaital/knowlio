// Variety rules for new days: author cooldown, fact category rotation and near-duplicate facts.
// Everything here is deterministic and offline.
import { FACTS_PER_DAY, dayDiff, normalizeKey, parseQuote } from './content.mjs';

export const AUTHOR_COOLDOWN_DAYS = 60;
export const FACT_CATEGORIES = [
  'space',
  'nature',
  'history',
  'human-body',
  'language',
  'technology',
  'art',
  'food',
  'geography',
  'science',
];
// How far around a date category usage is counted when choosing the next categories.
export const CATEGORY_WINDOW_DAYS = 10;
// Facts whose content words overlap at least this much (Jaccard) are treated as the same fact.
// Calibrated on real days: unrelated facts score below 0.1, rewordings of one fact 0.28-0.42.
export const NEAR_DUPLICATE_TEXT = 0.25;
// Titles this similar (with at least two shared content words) are treated as the same fact.
export const NEAR_DUPLICATE_TITLE = 0.6;

// Small deterministic PRNG (FNV-1a seed + mulberry32), so a date always gets the same picks.
export function createRng(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function quoteAuthorKeys(bundle) {
  return (bundle?.languages?.en?.quoteOfTheDay ?? [])
    .map((quote) => normalizeKey(parseQuote(quote).author))
    .filter(Boolean);
}

// Authors (normalized) used on any other day less than `days` days before or after `date`.
export function authorsInCooldown(date, bundles, days = AUTHOR_COOLDOWN_DAYS) {
  const authors = new Map();
  for (const bundle of bundles) {
    if (!bundle?.date || bundle.date === date || Math.abs(dayDiff(date, bundle.date)) >= days) continue;
    for (const key of quoteAuthorKeys(bundle)) if (!authors.has(key)) authors.set(key, bundle.date);
  }
  return authors;
}

export function factCategories(bundle) {
  return (bundle?.languages?.en?.interestingKnowledge ?? []).map((fact) => fact?.category).filter(Boolean);
}

// Picks the categories for a day: the least used around that date first, ties broken by the date seed,
// so consecutive days rotate through the whole list instead of repeating the same topics.
export function chooseCategories({ date, bundles = [], count = FACTS_PER_DAY, windowDays = CATEGORY_WINDOW_DAYS }) {
  const usage = new Map(FACT_CATEGORIES.map((category) => [category, 0]));
  for (const bundle of bundles) {
    if (!bundle?.date || bundle.date === date) continue;
    const distance = Math.abs(dayDiff(date, bundle.date));
    if (distance > windowDays) continue;
    // Nearer days weigh more, so yesterday's topics are the least likely today.
    for (const category of factCategories(bundle)) {
      if (usage.has(category)) usage.set(category, usage.get(category) + (windowDays + 1 - distance));
    }
  }
  const rng = createRng(`categories:${date}`);
  const ranked = shuffle(FACT_CATEGORIES, rng).sort((a, b) => usage.get(a) - usage.get(b));
  return shuffle(ranked.slice(0, count), rng);
}

const STOPWORDS = new Set(
  (
    'a about above after again against all almost also although always am among an and another any are around as at be ' +
    'became because become becomes been before being below between both but by called can could did do does doing done ' +
    'down during each even ever every few first for found from further had has have having he her here hers him his how ' +
    'however i if in into is it its itself just known later least less like made make makes many may might more most much ' +
    'must my near nearly never new no nor not now of off often on once one only or other our out over own per same she ' +
    'should since so some such than that the their them then there these they this those though through to too two under ' +
    'until up upon us used uses using very was way we well were what when where which while who whom whose why will with ' +
    'within without would year years you your'
  ).split(' '),
);

function stem(word) {
  if (word.length > 5 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  return word;
}

export function contentTerms(text) {
  const terms = new Set();
  for (const token of normalizeKey(text).split(' ')) {
    if (!token || STOPWORDS.has(token)) continue;
    if (/^\d+$/.test(token) ? token.length < 2 : token.length < 3) continue;
    terms.add(stem(token));
  }
  return terms;
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return { score: 0, shared: 0 };
  let shared = 0;
  for (const term of a) if (b.has(term)) shared += 1;
  return { score: shared / (a.size + b.size - shared), shared };
}

// Validating a long archive compares every fact with every earlier fact, so terms are computed once per fact.
const termCache = new WeakMap();
function factTerms(fact) {
  if (!fact || typeof fact !== 'object') return { title: contentTerms(''), all: contentTerms('') };
  const cached = termCache.get(fact);
  if (cached && cached.title === fact.title && cached.text === fact.text) return cached.terms;
  const terms = { title: contentTerms(fact.title), all: contentTerms(`${fact.title ?? ''} ${fact.text ?? ''}`) };
  termCache.set(fact, { title: fact.title, text: fact.text, terms });
  return terms;
}

export function factSimilarity(a, b) {
  const termsA = factTerms(a);
  const termsB = factTerms(b);
  const title = jaccard(termsA.title, termsB.title);
  const text = jaccard(termsA.all, termsB.all);
  return { title: title.score, titleShared: title.shared, text: text.score };
}

export function isNearDuplicateFact(a, b) {
  const similarity = factSimilarity(a, b);
  return similarity.text >= NEAR_DUPLICATE_TEXT || (similarity.title >= NEAR_DUPLICATE_TITLE && similarity.titleShared >= 2);
}

// English facts of `bundle` that are near duplicates of each other or of facts on other days.
// others: bundles of other days. Returns readable error strings.
export function findNearDuplicateFacts(bundle, others = []) {
  const errors = [];
  const facts = bundle?.languages?.en?.interestingKnowledge ?? [];
  for (const [index, fact] of facts.entries()) {
    if (!fact?.title) continue;
    for (let earlier = 0; earlier < index; earlier += 1) {
      if (facts[earlier]?.title && isNearDuplicateFact(fact, facts[earlier])) {
        errors.push(`en: interestingKnowledge[${index}] "${fact.title}" covers the same fact as "${facts[earlier].title}" on the same day`);
      }
    }
    for (const other of others) {
      if (!other || other.date === bundle.date) continue;
      const match = (other.languages?.en?.interestingKnowledge ?? []).find((old) => old?.title && isNearDuplicateFact(fact, old));
      if (match) {
        errors.push(`en: interestingKnowledge[${index}] "${fact.title}" is too similar to "${match.title}" from ${other.date}`);
        break;
      }
    }
  }
  return errors;
}
