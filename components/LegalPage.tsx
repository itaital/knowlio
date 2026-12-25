import React, { useMemo } from 'react';
import { CONTACT_EMAIL, GITHUB_REPO, SITE_URL } from '../config';
import { useI18n } from '../i18n/I18nProvider';
import { LEGAL_PAGES } from '../i18n/pages';
import { renderLegalArticle } from '../i18n/pages/render';
import { LEGAL_UPDATED, type LegalPageKind } from '../i18n/pages/types';
import { type View, VIEW_PATHS, appBasePath, isPlainClick, viewFromPath } from '../services/routes';

// About or Privacy policy in the current language. The same HTML is written to
// about/index.html and privacy/index.html at build time (vite.config.ts).
const LegalPage: React.FC<{ kind: LegalPageKind; onNavigate: (view: View) => void }> = ({ kind, onNavigate }) => {
  const { t, language, locale, formatDate } = useI18n();

  const html = useMemo(() => {
    const pages = LEGAL_PAGES[language];
    return renderLegalArticle(pages[kind], {
      lang: locale.code,
      dir: locale.dir,
      updatedLabel: t('legal.lastUpdated', { date: formatDate(LEGAL_UPDATED) }),
      siteUrl: SITE_URL,
      privacyUrl: VIEW_PATHS.privacy,
      contactEmail: CONTACT_EMAIL,
      contactFallback: pages.contactFallback,
      githubIssuesUrl: `https://github.com/${GITHUB_REPO}/issues`,
    });
  }, [kind, language, locale, t, formatDate]);

  // Links to other app pages stay inside the app.
  const onClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const link = (event.target as Element).closest('a');
    if (!link || !isPlainClick(event)) return;
    const url = new URL(link.href);
    if (url.origin !== window.location.origin) return;
    const view = viewFromPath(url.pathname);
    if (view === 'home' && url.pathname !== appBasePath()) return;
    event.preventDefault();
    onNavigate(view);
  };

  return (
    <div
      className="max-w-3xl mx-auto animate-fade-in"
      data-testid={`legal-${kind}`}
      onClick={onClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export default LegalPage;
