// Canonical public URL of the app. Override with the SITE_URL environment variable
// (a repository variable in CI) once the custom domain is live.
export const DEFAULT_SITE_URL = 'https://knowlio-app-97a42.web.app';

export function resolveSiteUrl(value = process.env.SITE_URL) {
  return (value || DEFAULT_SITE_URL).trim().replace(/\/+$/, '');
}
