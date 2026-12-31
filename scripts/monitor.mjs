// Scheduled check of the live sites (.github/workflows/monitor.yml, docs/hosting.md#monitoring).
// Runs the smoke check of scripts/smokeCheck.mjs on Firebase Hosting and GitHub Pages, and requires
// at least MIN_DAYS_AHEAD published days after today (UTC). Problems open one GitHub issue labeled
// "monitor" (GitHub emails the owner); the issue is updated while they last and closed once every
// check passes again.
//
//   node scripts/monitor.mjs
//
// Environment: GITHUB_TOKEN and GITHUB_REPOSITORY to report (without a token it only prints the
// result), SITE_URL and PAGES_MODE as in publish-site.yml, MONITOR_MENTION (default: the owner).
// Node built-ins only, so the workflow needs no npm install.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { checkSite, get } from './smokeCheck.mjs';
import { resolvePagesBasePath, resolveSiteUrl } from './site.mjs';

export const MIN_DAYS_AHEAD = 3;
export const ISSUE_LABEL = 'monitor';
const MARKER = '<!-- knowlio-monitor -->';
const FINGERPRINT = /<!-- knowlio-monitor-problems ([0-9a-f]+) -->/;
const DEFAULT_REPOSITORY = 'itaital/knowlio';

// Firebase Hosting (SITE_URL) and the GitHub Pages copy. After the cutover (PAGES_MODE=redirect)
// Pages only has to forward to SITE_URL.
export function monitorTargets(env = process.env) {
  const siteUrl = resolveSiteUrl(env.SITE_URL ?? '');
  const repository = env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY;
  const owner = repository.split('/')[0].toLowerCase();
  const pagesUrl = `https://${owner}.github.io${resolvePagesBasePath({ ...env, GITHUB_REPOSITORY: repository })}`.replace(/\/+$/, '');
  const redirect = (env.PAGES_MODE || '').trim().toLowerCase() === 'redirect';
  return [{ url: siteUrl }, redirect ? { url: pagesUrl, redirectTo: siteUrl } : { url: pagesUrl }];
}

async function checkRedirect(url, target, fetchImpl) {
  try {
    const html = await get(`${url}/`, fetchImpl);
    return html.includes(`href="${target}/"`) ? [] : [`redirect: the page does not forward to ${target}/`];
  } catch (error) {
    return [`redirect: ${error.message}`];
  }
}

async function checkTarget(target, today, minAhead, fetchImpl) {
  const problems = target.redirectTo
    ? await checkRedirect(target.url, target.redirectTo, fetchImpl)
    : await checkSite({ url: target.url, today, minAhead, fetch: fetchImpl });
  return problems.map((problem) => `${target.url}: ${problem}`);
}

// Checks every target; a target with problems is checked again after delayMs, up to `attempts`
// times, so a short outage or a deploy in progress does not open an issue.
export async function checkTargets({
  targets,
  today = new Date().toISOString().slice(0, 10),
  minAhead = MIN_DAYS_AHEAD,
  attempts = 3,
  delayMs = 60_000,
  fetch: fetchImpl = fetch,
  log = console.log,
}) {
  const problems = [];
  for (const target of targets) {
    for (let attempt = 1; ; attempt++) {
      const found = await checkTarget(target, today, minAhead, fetchImpl);
      if (found.length === 0) {
        log(`${target.url}: OK`);
        break;
      }
      log(`${target.url}: attempt ${attempt}/${attempts}:\n  ${found.join('\n  ')}`);
      if (attempt >= attempts) {
        problems.push(...found);
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return problems;
}

const fingerprint = (problems) => createHash('sha256').update(problems.join('\n')).digest('hex').slice(0, 16);
const problemList = (problems) => problems.map((problem) => `- ${problem}`).join('\n');

function issueBody({ problems, mention, runUrl, docsUrl }) {
  return `${MARKER}
${mention ? `@${mention} ` : ''}the scheduled monitor found a problem with the live site.

**Current problems** ([latest run](${runUrl})):

${problemList(problems)}

This issue is updated when the problems change and is closed automatically once every check passes again. What each check means and what to do: [docs/hosting.md](${docsUrl}).

<!-- knowlio-monitor-problems ${fingerprint(problems)} -->
`;
}

function createGitHubClient({ apiUrl, repo, token, fetchImpl }) {
  return async (method, path, body) => {
    const response = await fetchImpl(`${apiUrl}/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'knowlio-monitor',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = new Error(`GitHub ${method} ${path}: HTTP ${response.status}: ${data?.message ?? text}`);
      error.status = response.status;
      throw error;
    }
    return data;
  };
}

// Opens, updates or closes the monitor issue. Returns what it did: 'healthy', 'opened',
// 'unchanged', 'updated' or 'closed'.
export async function reportToGitHub({
  problems,
  repo,
  token,
  apiUrl = 'https://api.github.com',
  serverUrl = 'https://github.com',
  mention = '',
  runUrl = '',
  fetch: fetchImpl = fetch,
  log = console.log,
}) {
  const github = createGitHubClient({ apiUrl, repo, token, fetchImpl });
  const open = await github('GET', `/issues?state=open&labels=${ISSUE_LABEL}&sort=created&direction=asc&per_page=100`);
  // Only issues this script opened: not pull requests, not other issues someone labeled "monitor".
  const issue = open.find((candidate) => !candidate.pull_request && candidate.body?.includes(MARKER));

  if (problems.length === 0) {
    if (!issue) return 'healthy';
    await github('POST', `/issues/${issue.number}/comments`, {
      body: `All checks pass again ([run](${runUrl})). Closing this issue.`,
    });
    await github('PATCH', `/issues/${issue.number}`, { state: 'closed', state_reason: 'completed' });
    log(`Closed issue #${issue.number}.`);
    return 'closed';
  }

  const body = issueBody({ problems, mention, runUrl, docsUrl: `${serverUrl}/${repo}/blob/HEAD/docs/hosting.md#monitoring` });
  if (!issue) {
    try {
      await github('POST', '/labels', { name: ISSUE_LABEL, color: 'd93f0b', description: 'Opened by the scheduled site monitor' });
    } catch (error) {
      if (error.status !== 422) throw error; // 422: the label exists already.
    }
    const created = await github('POST', '/issues', { title: 'Site monitor: the live site has a problem', body, labels: [ISSUE_LABEL] });
    log(`Opened issue #${created.number}.`);
    return 'opened';
  }
  if (issue.body.match(FINGERPRINT)?.[1] === fingerprint(problems)) {
    log(`Issue #${issue.number} already lists these problems.`);
    return 'unchanged';
  }
  await github('PATCH', `/issues/${issue.number}`, { body });
  await github('POST', `/issues/${issue.number}/comments`, {
    body: `The problems changed ([run](${runUrl})):\n\n${problemList(problems)}`,
  });
  log(`Updated issue #${issue.number}.`);
  return 'updated';
}

async function main(env = process.env) {
  const targets = monitorTargets(env);
  const problems = await checkTargets({ targets });
  const summary = problems.length
    ? `### Site monitor: ${problems.length} problem(s)\n\n${problemList(problems)}\n`
    : `### Site monitor: all checks pass\n\n${targets.map((target) => `- ${target.url}`).join('\n')}\n`;
  if (env.GITHUB_STEP_SUMMARY) await fs.appendFile(env.GITHUB_STEP_SUMMARY, summary);
  for (const problem of problems) console.log(`::warning::${problem}`);

  if (!env.GITHUB_TOKEN) {
    console.log('No GITHUB_TOKEN: not reporting to GitHub.');
    if (problems.length) process.exitCode = 1;
    return;
  }
  const repo = env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY;
  const serverUrl = env.GITHUB_SERVER_URL || 'https://github.com';
  const result = await reportToGitHub({
    problems,
    repo,
    token: env.GITHUB_TOKEN,
    apiUrl: env.GITHUB_API_URL || 'https://api.github.com',
    serverUrl,
    mention: env.MONITOR_MENTION || env.GITHUB_REPOSITORY_OWNER || repo.split('/')[0],
    runUrl: `${serverUrl}/${repo}/actions/runs/${env.GITHUB_RUN_ID ?? ''}`,
  });
  console.log(`Monitor issue: ${result}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
