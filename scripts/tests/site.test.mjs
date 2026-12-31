import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SITE_URL, resolveBuildDate, resolveSiteUrl } from '../site.mjs';

test('the site URL defaults to the Firebase host and ignores empty or blank values', () => {
  assert.equal(resolveSiteUrl(undefined), DEFAULT_SITE_URL);
  assert.equal(resolveSiteUrl(''), DEFAULT_SITE_URL);
  assert.equal(resolveSiteUrl('   \n'), DEFAULT_SITE_URL);
});

test('the site URL is normalised: trimmed, lower-case host, no trailing slash, optional path kept', () => {
  assert.equal(resolveSiteUrl(' https://Example.ORG/// '), 'https://example.org');
  assert.equal(resolveSiteUrl('https://example.org/app/'), 'https://example.org/app');
  assert.equal(resolveSiteUrl('https://knowlio.app'), 'https://knowlio.app');
});

test('a site URL that would put broken addresses into canonical links and the sitemap is rejected', () => {
  for (const value of [
    'knowlio.app',
    '//knowlio.app',
    'ftp://knowlio.app',
    'http://knowlio.app',
    'https://knowlio.app/?utm=1',
    'https://knowlio.app/#top',
    'https://user:secret@knowlio.app',
    'https://',
  ]) {
    assert.throws(() => resolveSiteUrl(value), /SITE_URL/, value);
  }
});

test('plain http is accepted only for a local preview', () => {
  assert.equal(resolveSiteUrl('http://localhost:4173/'), 'http://localhost:4173');
  assert.equal(resolveSiteUrl('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
});

test('the build date is the calendar date in Israel at the time of the build', () => {
  // Winter time (UTC+2): the day changes at 22:00 UTC.
  assert.equal(resolveBuildDate({}, new Date('2026-12-31T21:59:59Z')), '2026-12-31');
  assert.equal(resolveBuildDate({}, new Date('2026-12-31T22:00:00Z')), '2027-01-01');
  // Summer time (UTC+3): the day changes at 21:00 UTC.
  assert.equal(resolveBuildDate({}, new Date('2027-07-01T20:59:59Z')), '2027-07-01');
  assert.equal(resolveBuildDate({}, new Date('2027-07-01T21:00:00Z')), '2027-07-02');
  // The nightly deploy (22:20 UTC) and the content runs (09:15 and 17:15 UTC).
  assert.equal(resolveBuildDate({}, new Date('2026-12-31T22:20:00Z')), '2027-01-01');
  assert.equal(resolveBuildDate({}, new Date('2027-07-01T22:20:00Z')), '2027-07-02');
  assert.equal(resolveBuildDate({}, new Date('2026-12-31T09:15:00Z')), '2026-12-31');
  assert.equal(resolveBuildDate({ SITE_BUILD_DATE: '  ' }, new Date('2026-12-31T17:15:00Z')), '2026-12-31');
});

test('SITE_BUILD_DATE overrides the build date and must be a real calendar date', () => {
  assert.equal(resolveBuildDate({ SITE_BUILD_DATE: ' 2026-12-25 ' }, new Date('2027-06-01T00:00:00Z')), '2026-12-25');
  for (const value of ['tomorrow', '2026-02-30', '2026-1-5', '20261225']) {
    assert.throws(() => resolveBuildDate({ SITE_BUILD_DATE: value }), /SITE_BUILD_DATE/, value);
  }
});
