// Posts today's share image with a short caption to the Telegram channel, at most once per day.
// Run by .github/workflows/telegram-post.yml (docs/setup.md, section 10).
//
//   node scripts/postTelegram.mjs [--check] [--dry-run] [--any-hour]
//
//   --check     only say whether today's post is still pending (step output "pending")
//   --dry-run   render and print the caption; nothing is sent or recorded
//   --any-hour  also post outside 08:00-22:00 (still at most once per day)
//
// Without TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID it prints a notice and succeeds.
// "At most once": before sending, the run creates the git ref refs/telegram-posted/<date>
// (GitHub refuses to create a ref twice). It is removed again only if Telegram refused the post.
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dayFilePath, readJson } from './lib/contentStore.mjs';
import {
  DEFAULT_TIME_ZONE,
  buildCaption,
  hasShareContent,
  isPostingHour,
  shareDate,
  shareLanguages,
} from './lib/share.mjs';
import { resolveSiteUrl } from './site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF_PREFIX = 'telegram-posted/';
const TIMEOUT_MS = 60_000;

// One git ref per posted day, through the GitHub REST API.
function postLedger(env, fetch) {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repository, GITHUB_SHA: sha } = env;
  if (!token || !repository || !sha) {
    throw new Error('GITHUB_TOKEN, GITHUB_REPOSITORY and GITHUB_SHA are required to record the post');
  }
  const base = `${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${repository}/git`;
  const request = (url, options = {}) =>
    fetch(url, {
      ...options,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
  const failed = (what, response) => new Error(`Could not ${what} the post record: GitHub HTTP ${response.status}`);
  return {
    async has(date) {
      const response = await request(`${base}/ref/${REF_PREFIX}${date}`);
      if (response.status === 404) return false;
      if (!response.ok) throw failed('read', response);
      return true;
    },
    // False when another run got there first.
    async claim(date) {
      const response = await request(`${base}/refs`, {
        method: 'POST',
        body: JSON.stringify({ ref: `refs/${REF_PREFIX}${date}`, sha }),
      });
      if (response.status === 201) return true;
      if (response.status === 422 && /already exists/i.test((await response.json()).message)) return false;
      throw failed('create', response);
    },
    async release(date) {
      const response = await request(`${base}/refs/${REF_PREFIX}${date}`, { method: 'DELETE' });
      if (!response.ok) throw failed('remove', response);
    },
  };
}

function photoForm(chatId, caption, languages, images, date) {
  const form = new FormData();
  form.set('chat_id', chatId);
  const file = (image) => new Blob([image], { type: 'image/png' });
  if (images.length === 1) {
    form.set('caption', caption);
    form.set('photo', file(images[0]), `knowlio-${date}-${languages[0]}.png`);
    return { method: 'sendPhoto', form };
  }
  const media = languages.map((language, index) => ({
    type: 'photo',
    media: `attach://${language}`,
    // An album shows the first item's caption under the whole post.
    ...(index === 0 ? { caption } : {}),
  }));
  form.set('media', JSON.stringify(media));
  languages.forEach((language, index) => form.set(language, file(images[index]), `knowlio-${date}-${language}.png`));
  return { method: 'sendMediaGroup', form };
}

// Returns 'unconfigured', 'outside-hours', 'no-content', 'already-posted', 'pending', 'dry-run' or 'posted'.
export async function runTelegramPost({
  env = process.env,
  now = new Date(),
  contentDir = path.join(root, 'public', 'content'),
  siteUrl = resolveSiteUrl(env.SITE_URL),
  check = false,
  dryRun = false,
  anyHour = false,
  fetch = globalThis.fetch,
  render,
  log = console.log,
}) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    log('::notice::Telegram is not set up (secrets TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID); nothing to post.');
    return 'unconfigured';
  }
  const timeZone = env.SHARE_TIME_ZONE || DEFAULT_TIME_ZONE;
  const date = shareDate(now, timeZone);
  if (!anyHour && !isPostingHour(now, timeZone)) {
    log(`Not posting now: outside the posting hours in ${timeZone}.`);
    return 'outside-hours';
  }
  const languages = shareLanguages(env.TELEGRAM_LANGUAGE);
  let bundle = null;
  try {
    bundle = readJson(dayFilePath(contentDir, date));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!languages.every((language) => hasShareContent(bundle, language))) {
    log(`::warning::No content for ${date} yet; a later run will try again.`);
    return 'no-content';
  }
  const ledger = dryRun ? null : postLedger(env, fetch);
  if (ledger && (await ledger.has(date))) {
    log(`Already posted for ${date}.`);
    return 'already-posted';
  }
  if (check) {
    log(`The post for ${date} is pending.`);
    return 'pending';
  }

  // Render before claiming the day, so a rendering failure is retried by the next run.
  const jobs = languages.map((language) => ({ date, language, content: bundle.languages[language] }));
  const images = await (render ?? (await import('./renderShareImages.mjs')).renderCards)(jobs, { siteUrl });
  const caption = buildCaption(bundle, languages, siteUrl);
  if (dryRun) {
    log(`[dry run] ${images.length} image(s) for ${date}, caption:\n${caption}`);
    return 'dry-run';
  }

  if (!(await ledger.claim(date))) {
    log(`Already posted for ${date}.`);
    return 'already-posted';
  }
  const { method, form } = photoForm(chatId, caption, languages, images, date);
  const unclear = (reason) =>
    new Error(
      `${reason} The ${date} post may have been posted, so it is not retried. Check the channel; ` +
        `if it is missing, delete the ref refs/${REF_PREFIX}${date} and run the workflow again.`,
    );
  let response;
  let body;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
  } catch (error) {
    throw unclear(`Telegram did not answer (${String(error.message).replaceAll(token, '[REDACTED]')}).`);
  }
  if (body?.ok) {
    log(`Posted the ${date} image (${languages.join(', ')}) to Telegram.`);
    return 'posted';
  }
  const description = String(body?.description ?? '').replaceAll(token, '[REDACTED]');
  if (response.status >= 400 && response.status < 500) {
    await ledger.release(date);
    throw new Error(`Telegram refused the post (HTTP ${response.status}): ${description}`);
  }
  throw unclear(`Telegram answered HTTP ${response.status}.`);
}

async function main() {
  const options = {};
  for (const arg of process.argv.slice(2)) {
    if (arg === '--check') options.check = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--any-hour') options.anyHour = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  const status = await runTelegramPost(options);
  if (options.check && process.env.GITHUB_OUTPUT) {
    fsSync.appendFileSync(process.env.GITHUB_OUTPUT, `pending=${status === 'pending'}\n`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(`::error::${error.message || error}`);
    process.exit(1);
  });
}
