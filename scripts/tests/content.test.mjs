import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  addDays,
  datesFromToday,
  parseQuote,
  validateBundle,
  validateDays,
  validateIndex,
} from '../lib/content.mjs';
import { writeDay } from '../lib/contentStore.mjs';
import { validateContentDir } from '../validateContent.mjs';
import { clone, makeBundle } from './fixtures.mjs';

const DATE = '2026-01-10';

function errorsFor(mutate) {
  const bundle = makeBundle(DATE);
  mutate(bundle);
  return validateBundle(bundle, { expectedDate: DATE });
}

test('a well formed day passes', () => {
  assert.deepEqual(validateBundle(makeBundle(DATE), { expectedDate: DATE }), []);
});

test('both languages are required and no other language is allowed', () => {
  assert.match(errorsFor((b) => delete b.languages.he).join('\n'), /he: missing language content/);
  assert.match(errorsFor((b) => (b.languages.es = clone(b.languages.en))).join('\n'), /unsupported language "es"/);
});

test('quotes need exactly three entries in "Quote - Author" form with a matching biography', () => {
  assert.match(errorsFor((b) => b.languages.en.quoteOfTheDay.pop()).join('\n'), /exactly 3 quotes/);
  assert.match(
    errorsFor((b) => (b.languages.en.quoteOfTheDay[0] = 'No author here')).join('\n'),
    /formatted as "Quote - Author"/,
  );
  assert.match(
    errorsFor((b) => (b.languages.en.whoWereThey[1].name = 'Someone Else')).join('\n'),
    /has no matching whoWereThey biography/,
  );
});

test('facts need five entries of roughly 40-60 words', () => {
  assert.match(errorsFor((b) => b.languages.he.interestingKnowledge.pop()).join('\n'), /exactly 5 facts/);
  assert.match(
    errorsFor((b) => (b.languages.en.interestingKnowledge[0].text = 'Far too short.')).join('\n'),
    /text has 3 words/,
  );
  assert.match(
    errorsFor((b) => (b.languages.en.interestingKnowledge[0].text = 'word '.repeat(90))).join('\n'),
    /text has 90 words/,
  );
});

test('Hebrew must be Hebrew and English must not be', () => {
  assert.match(
    errorsFor((b) => (b.languages.he.interestingKnowledge[2].text = b.languages.en.interestingKnowledge[2].text)).join('\n'),
    /he: interestingKnowledge\[2\] text contains no Hebrew characters/,
  );
  assert.match(
    errorsFor((b) => (b.languages.en.whoWereThey[0].bio += ' שלום')).join('\n'),
    /Hebrew characters in the English block/,
  );
});

test('encoding artifacts are rejected', () => {
  assert.match(
    errorsFor((b) => (b.languages.en.quoteOfTheDay[0] = 'Caf\u00c3\u00a9 society - Test Author 20260110-1')).join('\n'),
    /encoding artifacts/,
  );
  assert.match(
    errorsFor((b) => (b.languages.he.interestingKnowledge[0].title = '\u05f3\u00a2\u05f3\u2018 שלום')).join('\n'),
    /encoding artifacts/,
  );
});

test('repeats inside a day are rejected', () => {
  assert.match(
    errorsFor((b) => (b.languages.en.interestingKnowledge[1].title = b.languages.en.interestingKnowledge[0].title)).join('\n'),
    /repeats fact title/,
  );
});

test('a quote or fact title may not repeat across days, whatever the casing', () => {
  const first = makeBundle('2026-01-10', 'a');
  const second = makeBundle('2026-01-11', 'b');
  second.languages.en.quoteOfTheDay[0] = first.languages.en.quoteOfTheDay[0].toUpperCase().replace('TEST AUTHOR', 'Test Author');
  second.languages.en.whoWereThey[0].name = 'Test Author a-1';
  second.languages.he.interestingKnowledge[4].title = first.languages.he.interestingKnowledge[4].title;

  const errors = validateDays([
    { date: first.date, bundle: first },
    { date: second.date, bundle: second },
  ]);
  assert.ok(errors.some((e) => e.startsWith('2026-01-11: en: quote already used')), errors.join('\n'));
  assert.ok(errors.some((e) => e.startsWith('2026-01-11: he: fact title already used')), errors.join('\n'));
  assert.equal(errors.some((e) => e.startsWith('2026-01-10')), false);
});

test('the day file date must match its file name', () => {
  const errors = validateDays([{ date: '2026-01-11', bundle: makeBundle('2026-01-10') }]);
  assert.match(errors.join('\n'), /does not match the expected date 2026-01-11/);
});

test('index must be sorted, unique and match the day files', () => {
  assert.deepEqual(validateIndex(['2026-01-10', '2026-01-11'], ['2026-01-10', '2026-01-11']), []);
  assert.deepEqual(validateIndex([], []), []);
  assert.match(validateIndex(['2026-01-11', '2026-01-10'], ['2026-01-10', '2026-01-11']).join('\n'), /sorted ascending/);
  assert.match(validateIndex(['2026-01-10'], ['2026-01-10', '2026-01-11']).join('\n'), /missing 2026-01-11/);
  assert.match(validateIndex(['2026-01-10', '2026-01-12'], ['2026-01-10']).join('\n'), /2026-01-12.json does not exist/);
  assert.match(validateIndex(['2026-13-40'], []).join('\n'), /not a valid/);
  assert.match(validateIndex({}, []).join('\n'), /must be an array/);
});

test('validateContentDir checks files and index on disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-validate-'));
  try {
    assert.match(validateContentDir(dir).errors.join('\n'), /index.json: file is missing/);

    writeDay(dir, makeBundle('2026-01-10'));
    writeDay(dir, makeBundle('2026-01-11'));
    assert.deepEqual(validateContentDir(dir), { errors: [], dayCount: 2 });

    fs.writeFileSync(path.join(dir, '2026-01-12.json'), '{ not json', 'utf8');
    assert.match(validateContentDir(dir).errors.join('\n'), /2026-01-12: cannot read/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('date helpers work in UTC across month and year ends', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.deepEqual(datesFromToday('2026-02-27', 3), ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  assert.deepEqual(parseQuote('To be - or not to be - Hamlet'), { text: 'To be - or not to be', author: 'Hamlet' });
});
