// Stricter rules for days written by the current generator (contentVersion 2). Older day files do not
// carry contentVersion and are checked by the base rules in content.mjs only, so they stay valid.
import {
  CONTENT_VERSION,
  FACTS_PER_DAY,
  LANGUAGES,
  QUOTES_PER_DAY,
  hasQualityRules,
  normalizeKey,
  parseQuote,
} from './content.mjs';
import { bankMismatch, quoteSource } from './quoteBank.mjs';
import { AUTHOR_COOLDOWN_DAYS, FACT_CATEGORIES, authorsInCooldown, findNearDuplicateFacts } from './variety.mjs';

// Hebrew vowel points and cantillation marks (niqqud). Geresh, gershayim and maqaf are allowed.
const NIQQUD = /[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/;

function hebrewStrings(content) {
  return [
    ...(content?.quoteOfTheDay ?? []),
    ...(content?.whoWereThey ?? []).flatMap((person) => [person?.name, person?.bio]),
    ...(content?.interestingKnowledge ?? []).flatMap((fact) => [fact?.title, fact?.text]),
  ].filter((value) => typeof value === 'string');
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// In-day rules: bank quotes word for word, quote sources, fact categories, no niqqud.
export function validateQualityBundle(bundle, { bank } = {}) {
  const errors = [];
  if (bundle?.contentVersion !== CONTENT_VERSION) errors.push(`contentVersion must be ${CONTENT_VERSION}`);
  const en = bundle?.languages?.en;

  if (!bank) {
    errors.push('the quote bank is not available, so the quotes cannot be checked');
  } else if (en) {
    const sources = en.quoteSources;
    if (!Array.isArray(sources) || sources.length !== QUOTES_PER_DAY) {
      errors.push(`en: quoteSources must list the ${QUOTES_PER_DAY} quote bank entries`);
    } else {
      for (const [index, source] of sources.entries()) {
        const entry = bank.byId.get(source?.id);
        const mismatch = bankMismatch(en.quoteOfTheDay?.[index], entry);
        if (mismatch) errors.push(`en: quoteOfTheDay[${index}] ${mismatch}`);
        else if (!sameJson(source, quoteSource(entry))) errors.push(`en: quoteSources[${index}] does not match quote bank entry ${entry.id}`);
      }
    }
  }

  for (const lang of LANGUAGES) {
    const content = bundle?.languages?.[lang];
    if (!content) continue;
    if (lang !== 'en' && !sameJson(content.quoteSources, en?.quoteSources)) {
      errors.push(`${lang}: quoteSources must be the same as in "en"`);
    }
    const facts = Array.isArray(content.interestingKnowledge) ? content.interestingKnowledge : [];
    const seen = new Set();
    for (const [index, fact] of facts.entries()) {
      const category = fact?.category;
      if (!FACT_CATEGORIES.includes(category)) {
        errors.push(`${lang}: interestingKnowledge[${index}] category "${category}" must be one of ${FACT_CATEGORIES.join(', ')}`);
      } else if (seen.has(category)) {
        errors.push(`${lang}: interestingKnowledge[${index}] repeats category "${category}"; the ${FACTS_PER_DAY} facts need different categories`);
      }
      seen.add(category);
      const enCategory = en?.interestingKnowledge?.[index]?.category;
      if (lang !== 'en' && category !== enCategory) {
        errors.push(`${lang}: interestingKnowledge[${index}] category must match "en" ("${enCategory}")`);
      }
    }
    if (lang === 'he' && hebrewStrings(content).some((value) => NIQQUD.test(value))) {
      errors.push('he: contains niqqud (vowel points); write unpointed Hebrew');
    }
  }
  return errors;
}

// Cross-day rules against `others` (other days' bundles): author cooldown and near-duplicate facts.
export function findVarietyProblems(bundle, others = [], { cooldownDays = AUTHOR_COOLDOWN_DAYS } = {}) {
  const errors = [];
  const recent = authorsInCooldown(bundle?.date, others, cooldownDays);
  for (const quote of bundle?.languages?.en?.quoteOfTheDay ?? []) {
    const { author } = parseQuote(quote);
    const usedOn = recent.get(normalizeKey(author));
    if (usedOn) errors.push(`en: author "${author}" also appears on ${usedOn}; an author may repeat only after ${cooldownDays} days`);
  }
  errors.push(...findNearDuplicateFacts(bundle, others));
  return errors;
}

// days: [{ date, bundle }] sorted ascending. Only contentVersion 2 days are checked, each against the
// days before it, so a problem is reported on the later day.
export function validateQualityDays(days, { bank } = {}) {
  const errors = [];
  const earlier = [];
  for (const { date, bundle } of days) {
    if (hasQualityRules(bundle)) {
      for (const error of validateQualityBundle(bundle, { bank })) errors.push(`${date}: ${error}`);
      for (const error of findVarietyProblems(bundle, earlier)) errors.push(`${date}: ${error}`);
    }
    earlier.push(bundle);
  }
  return errors;
}
