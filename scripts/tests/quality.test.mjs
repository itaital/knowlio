import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assembleBundle } from '../generateDailyContent.mjs';
import { QUOTES_PER_DAY, addDays, normalizeKey, parseQuote } from '../lib/content.mjs';
import { readJson, writeDay } from '../lib/contentStore.mjs';
import { validateQualityDays } from '../lib/qualityRules.mjs';
import {
  DEFAULT_BANK_PATH,
  DEFAULT_BLOCKED_PATH,
  indexBank,
  loadBlockedTexts,
  loadQuoteBank,
  quoteId,
  selectQuotes,
  validateBankData,
} from '../lib/quoteBank.mjs';
import { AUTHOR_COOLDOWN_DAYS, FACT_CATEGORIES, chooseCategories, isNearDuplicateFact } from '../lib/variety.mjs';
import { extractSourcedQuotes } from '../lib/wikiquote.mjs';
import { validateContentDir } from '../validateContent.mjs';
import { fakeAnswer, makeBankData, makeBundle } from './fixtures.mjs';

const bankOf = (options) => indexBank(makeBankData(options, quoteId));

// A saved day in the current format, built the same way the generator builds it.
function qualityDay(bank, date, bundles = []) {
  const quotes = selectQuotes({ bank, date, bundles });
  const categories = chooseCategories({ date, bundles });
  return assembleBundle({ date, raw: fakeAnswer({ date, quotes, categories }), quotes, categories });
}

const authorsOf = (bundle) => bundle.languages.en.quoteOfTheDay.map((quote) => parseQuote(quote).author);

test('quote selection is deterministic, uses three authors from different fields and the best quotes', () => {
  const bank = bankOf({ authors: 9, perAuthor: 3 });
  const picks = selectQuotes({ bank, date: '2026-03-01' });
  assert.deepEqual(selectQuotes({ bank, date: '2026-03-01' }), picks);
  assert.equal(new Set(picks.map((quote) => quote.author)).size, 3);
  assert.equal(new Set(picks.map((quote) => bank.fieldOf(quote.author))).size, 3);
  assert.ok(picks.every((quote) => quote.score === 3), 'each author contributes its best-scored quote');
});

test('an author returns only after 60 days, and used quotes never return', () => {
  const bank = bankOf({ authors: 4, perAuthor: 3 });
  const first = qualityDay(bank, '2026-03-01');
  const used = new Set(authorsOf(first));
  const [free] = bank.authors.map((author) => author.name).filter((name) => !used.has(name));

  // Within the cooldown only one author is free, so three cannot be picked.
  assert.throws(() => selectQuotes({ bank, date: addDays('2026-03-01', 59), bundles: [first] }), /only 1 author\(s\) available/);
  // The cooldown also applies to days already generated ahead.
  assert.throws(() => selectQuotes({ bank, date: addDays('2026-03-01', -59), bundles: [first] }), /only 1 author/);

  const later = selectQuotes({ bank, date: addDays('2026-03-01', 60), bundles: [first] });
  assert.ok(later.some((quote) => quote.author === free));
  const usedTexts = new Set(first.languages.en.quoteOfTheDay);
  assert.ok(later.every((quote) => !usedTexts.has(`${quote.text} - ${quote.author}`)));
});

test('keep and exclude replace only the rejected quote', () => {
  const bank = bankOf({ authors: 9, perAuthor: 2 });
  const picks = selectQuotes({ bank, date: '2026-03-01' });
  const swapped = selectQuotes({ bank, date: '2026-03-01', keep: [picks[0], null, picks[2]], exclude: new Set([picks[1].id]) });
  assert.equal(swapped[0], picks[0]);
  assert.equal(swapped[2], picks[2]);
  assert.notEqual(swapped[1].id, picks[1].id);
});

test('blocked quotes are never picked, even if a rebuild changes their punctuation, and an author with none left is skipped', () => {
  const bank = bankOf({ authors: 6, perAuthor: 2 });
  const [gone, partly] = bank.authors.map((author) => author.name);
  const textsOf = (name) => bank.quotes.filter((quote) => quote.author === name).map((quote) => quote.text);
  const blocked = [...textsOf(gone), textsOf(partly)[0]];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-blocked-'));
  try {
    const file = path.join(dir, 'blocked.json');
    fs.writeFileSync(file, JSON.stringify({ quotes: blocked.map((text) => ({ text: `“${text.toUpperCase()}”` })) }));
    const blockedTexts = loadBlockedTexts(file);

    const picks = Array.from({ length: 40 }, (_, day) =>
      selectQuotes({ bank, date: addDays('2026-03-01', day), blockedTexts }),
    ).flat();

    assert.equal(picks.length, 120);
    assert.ok(picks.every((quote) => !blocked.includes(quote.text)));
    assert.ok(picks.every((quote) => quote.author !== gone));
    assert.ok(picks.some((quote) => quote.author === partly), 'an author keeps the quotes that are not blocked');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the committed blocklist is complete and leaves enough authors for the 60-day cooldown', () => {
  const bank = loadQuoteBank(DEFAULT_BANK_PATH);
  const { quotes } = readJson(DEFAULT_BLOCKED_PATH);
  for (const entry of quotes) {
    for (const key of ['id', 'author', 'text', 'category', 'reason']) assert.ok(entry[key]?.trim(), `${entry.id} has no ${key}`);
  }
  assert.equal(new Set(quotes.map((entry) => entry.id)).size, quotes.length);

  const blockedTexts = loadBlockedTexts(DEFAULT_BLOCKED_PATH);
  const usable = new Set(bank.quotes.filter((quote) => !blockedTexts.has(normalizeKey(quote.text))).map((quote) => quote.author));
  assert.ok(usable.size >= AUTHOR_COOLDOWN_DAYS * QUOTES_PER_DAY, `only ${usable.size} authors have usable quotes`);
});

test('the committed quote bank is valid and large enough for daily use', () => {
  const bank = loadQuoteBank(DEFAULT_BANK_PATH);
  assert.deepEqual(validateBankData(bank), []);
  assert.ok(bank.authors.length >= 150, `${bank.authors.length} authors`);
  assert.equal(bank.license.name, 'CC BY-SA 4.0');
  for (const quote of bank.quotes) {
    assert.ok(quote.text.length <= 200, quote.text);
    assert.ok(quote.url.startsWith('https://en.wikiquote.org/wiki/'));
  }
});

test('near-duplicate facts are found by meaning words, not only by identical titles', () => {
  const venus = {
    title: 'A Day on Venus Exceeds Its Year',
    text: 'Venus rotates backward compared with most planets in the solar system, so the Sun would rise in the west. It spins slowly, taking about 243 Earth days to complete one rotation, longer than its 225-day orbit around the Sun.',
  };
  const reworded = {
    title: 'The Slow Backward Spin of Venus',
    text: 'Venus turns on its axis in the opposite direction to Earth and takes around 243 Earth days for one turn, longer than its 225 day trip around the Sun.',
  };
  const sameTitleWords = { title: 'Why Wombat Droppings Are Cubes', text: 'Short unrelated text about marsupials.' };
  const wombats = { title: 'Wombats Make Cube-Shaped Droppings', text: 'Completely different wording here.' };
  const unrelated = {
    title: 'Venus Is the Hottest Planet',
    text: 'Although Mercury is closer to the Sun, Venus is hotter. Its thick carbon dioxide atmosphere traps heat in a runaway greenhouse effect, keeping the surface near 465 degrees Celsius, hot enough to melt lead.',
  };

  assert.equal(isNearDuplicateFact(reworded, venus), true);
  assert.equal(isNearDuplicateFact(wombats, sameTitleWords), true);
  assert.equal(isNearDuplicateFact(unrelated, venus), false);
});

test('fact categories rotate: consecutive days use different topics and all categories come up', () => {
  const bundles = [];
  const seen = new Set();
  for (let i = 0; i < 4; i += 1) {
    const date = addDays('2026-03-01', i);
    const categories = chooseCategories({ date, bundles });
    assert.equal(new Set(categories).size, 5);
    if (bundles.length) {
      const yesterday = bundles.at(-1).languages.en.interestingKnowledge.map((fact) => fact.category);
      assert.deepEqual(categories.filter((category) => yesterday.includes(category)), [], `${date} repeats yesterday's topics`);
    }
    categories.forEach((category) => seen.add(category));
    bundles.push({ date, languages: { en: { interestingKnowledge: categories.map((category) => ({ category })) } } });
  }
  assert.deepEqual([...seen].sort(), [...FACT_CATEGORIES].sort());
});

test('quality rules apply to new days only; older days in the same archive stay valid', () => {
  const bank = bankOf({ authors: 12, perAuthor: 2 });
  const old = makeBundle('2026-03-01');
  const fresh = qualityDay(bank, '2026-03-02', [old]);
  assert.deepEqual(validateQualityDays([{ date: old.date, bundle: old }, { date: fresh.date, bundle: fresh }], { bank }), []);

  const errorsFor = (mutate) => {
    const copy = JSON.parse(JSON.stringify(fresh));
    mutate(copy);
    return validateQualityDays([{ date: copy.date, bundle: copy }], { bank }).join('\n');
  };
  assert.match(errorsFor((b) => (b.languages.en.quoteOfTheDay[0] = b.languages.en.quoteOfTheDay[0].replace('quote', 'saying'))), /must be exactly the bank quote/);
  assert.match(errorsFor((b) => (b.languages.en.quoteSources[1].id = 'nope')), /is not in the quote bank/);
  assert.match(errorsFor((b) => (b.languages.he.interestingKnowledge[0].category = 'music')), /category "music" must be one of/);
  assert.match(errorsFor((b) => (b.languages.he.whoWereThey[0].bio += ' שָׁלוֹם')), /niqqud/);
  assert.match(errorsFor((b) => delete b.languages.he.quoteSources), /he: quoteSources must be the same/);

  const reused = JSON.parse(JSON.stringify(qualityDay(bank, '2026-03-20', [])));
  reused.languages.en.quoteSources[0] = fresh.languages.en.quoteSources[0];
  reused.languages.en.quoteOfTheDay[0] = fresh.languages.en.quoteOfTheDay[0];
  const cooldown = validateQualityDays([{ date: fresh.date, bundle: fresh }, { date: reused.date, bundle: reused }], { bank });
  assert.match(cooldown.join('\n'), /2026-03-20: en: author ".*" also appears on 2026-03-02; an author may repeat only after 60 days/);
});

test('the published content still passes, and a directory mixing old and new days validates against the bank', () => {
  assert.deepEqual(validateContentDir('public/content').errors, []);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-quality-'));
  try {
    const bank = loadQuoteBank(DEFAULT_BANK_PATH);
    const old = makeBundle('2026-03-01');
    writeDay(dir, old);
    writeDay(dir, qualityDay(bank, '2026-03-02', [old]));
    assert.deepEqual(validateContentDir(dir), { errors: [], dayCount: 2 });
    assert.match(validateContentDir(dir, { bankPath: path.join(dir, 'missing.json') }).errors.join('\n'), /cannot read the quote bank/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the Wikiquote parser keeps only sourced, short quotes and skips disputed, misattributed and "about" sections', () => {
  const wikitext = [
    "'''Ada Example''' was a scientist.",
    '== Quotes ==',
    '=== \'\'Notes on Engines\'\' (1843) ===',
    "* '''Imagination is the discovering faculty, pre-eminently.'''",
    '** Letter to a friend (1841)',
    '* Science gives us wonder that never ends.',
    '** Lecture at the Royal Institution (1850), p. 4',
    `* ${'This sentence is far too long to be a daily quote and goes on and on. '.repeat(4)}`,
    '** Notes (1843)',
    '* We must learn to be patient with our own work.',
    '** This is often attributed to her, but no source has been found.',
    '== Disputed ==',
    '* Disputed wisdom is still worth reading every day.',
    '** Unknown (1900)',
    '== Misattributed ==',
    '* The future belongs to those who study it closely.',
    '** Book (1990)',
    '== Quotes about Ada Example ==',
    '* She was the finest mind of her generation in science.',
    '** Biography (1950)',
  ].join('\n');

  const { quotes } = extractSourcedQuotes(wikitext);
  assert.deepEqual(
    quotes.map((quote) => quote.text),
    ['Imagination is the discovering faculty, pre-eminently.', 'Science gives us wonder that never ends.'],
  );
  assert.equal(quotes[0].source, 'Notes on Engines (1843); Letter to a friend (1841)');
  assert.ok(quotes[0].score > quotes[1].score, 'bold (best-known) quotes rank first');
});
