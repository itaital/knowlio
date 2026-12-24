// Canonical public URL of the app. Override with the SITE_URL environment variable
// (a repository variable in CI) once the custom domain is live.
export const DEFAULT_SITE_URL = 'https://knowlio-app-97a42.web.app';

export function resolveSiteUrl(value = process.env.SITE_URL) {
  return (value || DEFAULT_SITE_URL).trim().replace(/\/+$/, '');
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
