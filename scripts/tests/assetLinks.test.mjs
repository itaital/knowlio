import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assetLinksConfig, buildAssetLinks, checkAssetLinks } from '../assetLinks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = path.join(root, 'scripts', 'assetLinks.mjs');

const PLAY = '14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5';
const UPLOAD = 'fa:c6:17:45:dc:09:03:78:6f:b9:ed:e6:2a:96:2b:39:9f:73:48:f0:bb:6f:89:9b:83:32:66:75:91:03:3b:9c';
const UPLOAD_NORMALIZED = UPLOAD.toUpperCase();

test('builds the Digital Asset Links statement from the package name and fingerprints', () => {
  const config = assetLinksConfig({
    ANDROID_PACKAGE_NAME: ' app.example.daily ',
    // Play Console format, lowercase, without colons, a duplicate, commas and newlines.
    ANDROID_CERT_SHA256: `${PLAY},\n${UPLOAD.replaceAll(':', '')}, ${PLAY.toLowerCase()}`,
  });
  assert.deepEqual(buildAssetLinks(config), [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'app.example.daily',
        sha256_cert_fingerprints: [PLAY, UPLOAD_NORMALIZED],
      },
    },
  ]);
});

test('no settings means no asset links; half or invalid settings are errors', () => {
  assert.equal(assetLinksConfig({}), null);
  assert.equal(assetLinksConfig({ ANDROID_PACKAGE_NAME: ' ', ANDROID_CERT_SHA256: '' }), null);
  assert.throws(() => assetLinksConfig({ ANDROID_PACKAGE_NAME: 'app.example.daily' }), /ANDROID_CERT_SHA256 is not set/);
  assert.throws(() => assetLinksConfig({ ANDROID_CERT_SHA256: PLAY }), /ANDROID_PACKAGE_NAME is not set/);
  // A SHA-1 fingerprint (20 bytes) is a common mix-up.
  const sha1 = 'DA:39:A3:EE:5E:6B:4B:0D:32:55:BF:EF:95:60:18:90:AF:D8:07:09';
  assert.throws(
    () => assetLinksConfig({ ANDROID_PACKAGE_NAME: 'app.example.daily', ANDROID_CERT_SHA256: sha1 }),
    /not a SHA-256 fingerprint: DA:39/,
  );
  for (const name of ['knowlio', 'app.example-daily', '1app.example', 'app..daily', 'app.example.']) {
    assert.throws(
      () => assetLinksConfig({ ANDROID_PACKAGE_NAME: name, ANDROID_CERT_SHA256: PLAY }),
      /not a valid Android package name/,
      name,
    );
  }
});

function runCli(args, env) {
  const clean = { ...process.env };
  delete clean.ANDROID_PACKAGE_NAME;
  delete clean.ANDROID_CERT_SHA256;
  return spawnSync(process.execPath, [script, ...args], { env: { ...clean, ...env }, encoding: 'utf8' });
}

test('the build step writes .well-known/assetlinks.json only when configured', async () => {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'assetlinks-'));
  try {
    const skipped = runCli([`--out=${out}`], {});
    assert.equal(skipped.status, 0, skipped.stderr);
    await assert.rejects(fs.access(path.join(out, '.well-known', 'assetlinks.json')));

    const written = runCli([`--out=${out}`], { ANDROID_PACKAGE_NAME: 'app.example.daily', ANDROID_CERT_SHA256: PLAY });
    assert.equal(written.status, 0, written.stderr);
    const file = JSON.parse(await fs.readFile(path.join(out, '.well-known', 'assetlinks.json'), 'utf8'));
    assert.equal(file[0].target.package_name, 'app.example.daily');

    const invalid = runCli([`--out=${out}`], { ANDROID_PACKAGE_NAME: 'app.example.daily', ANDROID_CERT_SHA256: 'AB:CD' });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /not a SHA-256 fingerprint/);
  } finally {
    await fs.rm(out, { recursive: true, force: true });
  }
});

async function serve(routes) {
  const server = http.createServer((request, response) => {
    const route = routes[new URL(request.url, 'http://localhost').pathname];
    if (!route) return response.writeHead(404).end();
    response.writeHead(route.status ?? 200, route.headers ?? { 'Content-Type': 'application/json' }).end(route.body ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('the live check accepts the expected file and explains what is wrong otherwise', async () => {
  const config = { packageName: 'app.example.daily', fingerprints: [PLAY, UPLOAD_NORMALIZED] };
  const routes = {};
  const site = await serve(routes);
  const wellKnown = '/.well-known/assetlinks.json';
  try {
    routes[wellKnown] = { body: JSON.stringify(buildAssetLinks(config)) };
    assert.deepEqual(await checkAssetLinks(site.url, config), []);

    // An older deploy that only lists the upload key.
    routes[wellKnown] = { body: JSON.stringify(buildAssetLinks({ ...config, fingerprints: [UPLOAD_NORMALIZED] })) };
    assert.deepEqual(await checkAssetLinks(site.url, config), [`app.example.daily is missing fingerprint ${PLAY}`]);

    // The app shell served by a rewrite instead of the file.
    routes[wellKnown] = { headers: { 'Content-Type': 'text/html' }, body: '<!DOCTYPE html><div id="root"></div>' };
    assert.match((await checkAssetLinks(site.url, config))[0], /served as text\/html, not application\/json/);

    routes[wellKnown] = { status: 301, headers: { Location: '/elsewhere' } };
    assert.match((await checkAssetLinks(site.url, config))[0], /HTTP 301/);

    delete routes[wellKnown];
    assert.match((await checkAssetLinks(site.url, config))[0], /HTTP 404/);
  } finally {
    await site.close();
  }
});

test('Firebase Hosting serves /.well-known/assetlinks.json itself, not the app shell', async () => {
  const hosting = JSON.parse(await fs.readFile(path.join(root, 'firebase.json'), 'utf8')).hosting;
  const file = '/.well-known/assetlinks.json';
  // Firebase uses RE2: (?P<name>...) is JavaScript's (?<name>...).
  const matches = (rule) => new RegExp(rule.regex.replaceAll('(?P<', '(?<')).test(file);
  for (const rule of [...hosting.rewrites, ...hosting.redirects]) {
    assert.ok(rule.regex, `expected only regex rules, got ${JSON.stringify(rule)}`);
    assert.equal(matches(rule), false, `${rule.regex} must not match ${file}`);
  }
  assert.ok(!hosting.ignore.some((pattern) => pattern.includes('well-known') || pattern.startsWith('**/.*')));
  const headers = hosting.headers.find((rule) => rule.source === '/.well-known/**')?.headers ?? [];
  assert.ok(headers.some(({ key, value }) => key === 'Cache-Control' && value === 'no-cache'));
});
