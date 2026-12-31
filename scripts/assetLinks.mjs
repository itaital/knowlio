// Digital Asset Links for the Android app (a Trusted Web Activity built with PWABuilder or
// Bubblewrap). Android opens the site full screen, without a browser bar, only when
// https://<host>/.well-known/assetlinks.json lists the app's package name and the SHA-256
// fingerprint of the key that signed it. See docs/play/release-guide.md.
//
// Settings (repository variables in CI; both empty means there is no Android app yet):
//   ANDROID_PACKAGE_NAME  for example app.knowlio.daily (permanent once the app is on Google Play)
//   ANDROID_CERT_SHA256   one or more SHA-256 fingerprints, separated by commas or new lines:
//                         Play Console > App integrity > App signing key certificate, plus the
//                         upload key certificate to test locally built packages
//
//   node scripts/assetLinks.mjs --out=dist           writes dist/.well-known/assetlinks.json
//   node scripts/assetLinks.mjs --print              prints the file
//   node scripts/assetLinks.mjs --check=https://...  checks the live file (retries for a while)
//   --package=... and --fingerprints=... override the environment variables.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ASSET_LINKS_PATH = '.well-known/assetlinks.json';
const RELATION = 'delegate_permission/common.handle_all_urls';

// Android application ID: two or more segments of letters, digits and underscores, each
// starting with a letter.
const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

// 32 bytes, as Play Console and keytool print them (AB:CD:...), or 64 hex digits.
function normalizeFingerprint(value) {
  const hex = value.replaceAll(':', '');
  if (!/^[0-9A-Fa-f]{64}$/.test(hex) || (value.includes(':') && !/^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/.test(value))) {
    throw new Error(`ANDROID_CERT_SHA256: not a SHA-256 fingerprint: ${value} (expected 32 pairs like AB:CD:...:EF)`);
  }
  return hex.toUpperCase().match(/../g).join(':');
}

// The settings, or null when neither is set. Throws when they are incomplete or invalid.
export function assetLinksConfig(env = process.env) {
  const packageName = (env.ANDROID_PACKAGE_NAME ?? '').trim();
  const fingerprintList = (env.ANDROID_CERT_SHA256 ?? '').trim();
  if (!packageName && !fingerprintList) return null;
  if (!packageName) throw new Error('ANDROID_PACKAGE_NAME is not set (ANDROID_CERT_SHA256 is)');
  if (!fingerprintList) throw new Error('ANDROID_CERT_SHA256 is not set (ANDROID_PACKAGE_NAME is)');
  if (!PACKAGE_NAME.test(packageName)) {
    throw new Error(`ANDROID_PACKAGE_NAME: not a valid Android package name: ${packageName}`);
  }
  const fingerprints = [...new Set(fingerprintList.split(/[\s,;]+/).filter(Boolean).map(normalizeFingerprint))];
  return { packageName, fingerprints };
}

export function buildAssetLinks({ packageName, fingerprints }) {
  return [
    {
      relation: [RELATION],
      target: { namespace: 'android_app', package_name: packageName, sha256_cert_fingerprints: fingerprints },
    },
  ];
}

// Problems with the live file (empty when it is fine). Android does not follow redirects here
// and needs the file itself, not the app shell.
export async function checkAssetLinks(siteUrl, { packageName, fingerprints }) {
  const url = `${siteUrl.replace(/\/+$/, '')}/${ASSET_LINKS_PATH}`;
  let response;
  try {
    response = await fetch(url, { redirect: 'manual', headers: { 'Cache-Control': 'no-cache' } });
  } catch (error) {
    return [`${url}: ${error.message}`];
  }
  if (response.status !== 200) return [`${url}: HTTP ${response.status}`];
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim();
  if (type !== 'application/json') return [`${url}: served as ${type || 'no type'}, not application/json`];
  let statements;
  try {
    statements = JSON.parse(await response.text());
  } catch {
    return [`${url}: not valid JSON`];
  }
  const statement = (Array.isArray(statements) ? statements : []).find(
    (entry) =>
      entry?.relation?.includes?.(RELATION) &&
      entry.target?.namespace === 'android_app' &&
      entry.target.package_name === packageName,
  );
  if (!statement) return [`${url}: no ${RELATION} statement for ${packageName}`];
  const live = (statement.target.sha256_cert_fingerprints ?? []).map((value) => String(value).toUpperCase());
  return fingerprints.filter((fingerprint) => !live.includes(fingerprint)).map((fingerprint) => `${packageName} is missing fingerprint ${fingerprint}`);
}

function parseArgs(argv) {
  const options = { out: '', print: false, check: '', attempts: 6, delayMs: 15_000, env: {} };
  for (const arg of argv) {
    const [name, ...rest] = arg.replace(/^--/, '').split('=');
    const value = rest.join('=');
    if (name === 'out') options.out = value;
    else if (name === 'print') options.print = true;
    else if (name === 'check') options.check = value;
    else if (name === 'package') options.env.ANDROID_PACKAGE_NAME = value;
    else if (name === 'fingerprints') options.env.ANDROID_CERT_SHA256 = value;
    else if (name === 'attempts') options.attempts = Number(value);
    else if (name === 'delay') options.delayMs = Number(value);
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!options.out && !options.print && !options.check) throw new Error('Use --out=<dir>, --print or --check=<site URL>');
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const config = assetLinksConfig({ ...process.env, ...options.env });
  if (!config) {
    console.log('ANDROID_PACKAGE_NAME and ANDROID_CERT_SHA256 are not set: no assetlinks.json (no Android app yet).');
    return;
  }
  const json = `${JSON.stringify(buildAssetLinks(config), null, 2)}\n`;
  if (options.print) process.stdout.write(json);
  if (options.out) {
    const file = path.join(options.out, ASSET_LINKS_PATH);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, json);
    console.log(`wrote ${file} for ${config.packageName} (${config.fingerprints.length} fingerprint(s))`);
  }
  if (options.check) {
    // A new release can take a minute to reach every edge location.
    for (let attempt = 1; attempt <= options.attempts; attempt++) {
      const problems = await checkAssetLinks(options.check, config);
      if (problems.length === 0) {
        console.log(`${options.check}/${ASSET_LINKS_PATH} lists ${config.packageName} with every fingerprint.`);
        return;
      }
      console.log(`Attempt ${attempt}/${options.attempts}:\n  ${problems.join('\n  ')}`);
      if (attempt < options.attempts) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      else {
        for (const problem of problems) console.log(`::error::${problem}`);
        process.exitCode = 1;
      }
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
