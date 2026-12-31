import { isDateKey } from './lib/content.mjs';

// Canonical public URL of the app. Override with the SITE_URL environment variable
// (a repository variable in CI) once the custom domain is live.
export const DEFAULT_SITE_URL = 'https://knowlio-app-97a42.web.app';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// The one canonical origin every absolute URL is built from (canonical links, hreflang, Open Graph,
// structured data, sitemap, robots.txt): the same build is served from Firebase Hosting and GitHub
// Pages, and search engines must see a single host. A value that is not an absolute https URL would
// silently put broken addresses into all of them, so it fails the build instead.
export function resolveSiteUrl(value = process.env.SITE_URL) {
  const raw = (value ?? '').trim() || DEFAULT_SITE_URL;
  let url = null;
  try {
    url = new URL(raw);
  } catch {
    // reported below
  }
  const secure = url?.protocol === 'https:' || (url?.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname));
  if (!url || !secure || url.search || url.hash || url.username || url.password) {
    throw new Error(`SITE_URL must be an absolute https:// URL without a query or fragment, got "${raw}"`);
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

// Days after this date get no static page and no sitemap entry: the content buffer holds the next
// seven days (generateDailyContent.mjs). The date is the calendar date in Israel, so a deploy just
// after Israeli midnight publishes the new day. SITE_BUILD_DATE=YYYY-MM-DD overrides it.
export const SITE_TIME_ZONE = 'Asia/Jerusalem';

export function resolveBuildDate(env = process.env, now = new Date()) {
  const value = env.SITE_BUILD_DATE?.trim();
  if (value) {
    if (!isDateKey(value)) throw new Error(`SITE_BUILD_DATE must be a real YYYY-MM-DD date, got "${value}"`);
    return value;
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SITE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// Path of the GitHub Pages site: /<repo>/ for a project site, / for a <owner>.github.io repository.
// PAGES_BASE_PATH overrides it.
export function resolvePagesBasePath(env = process.env) {
  const explicit = env.PAGES_BASE_PATH?.trim();
  const repoName = (env.GITHUB_REPOSITORY || 'itaital/knowlio').split('/')[1];
  const raw = explicit || (repoName.endsWith('.github.io') ? '/' : `/${repoName}/`);
  const basePath = `/${raw.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
  if (!/^\/[\w.\-/]*$/.test(basePath)) throw new Error(`Invalid GitHub Pages base path: ${raw}`);
  return basePath;
}
