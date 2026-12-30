import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { View } from '../services/routes';
import AppLink from './AppLink';

const LINK_CLASS =
  'inline-flex items-center min-h-11 px-4 rounded-md font-medium text-indigo-700 dark:text-indigo-300 underline underline-offset-2 hover:bg-indigo-50 dark:hover:bg-slate-700';

// Without a connection a day that was never opened cannot load; days opened before and saved
// items still work offline.
const OfflineNotice: React.FC<{ onNavigate: (view: View) => void; onRetry: () => void; showHistory?: boolean }> = ({
  onNavigate,
  onRetry,
  showHistory = true,
}) => {
  const { t } = useI18n();
  return (
    <div
      role="status"
      data-testid="offline-notice"
      className="text-center text-slate-700 dark:text-slate-200 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md"
    >
      <p className="font-semibold text-slate-800 dark:text-slate-100">{t('offline.title')}</p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('offline.body')}</p>
      <div className="mt-4 flex flex-wrap justify-center items-center gap-2">
        {showHistory && (
          <AppLink view="history" onNavigate={onNavigate} className={LINK_CLASS}>
            {t('nav.history')}
          </AppLink>
        )}
        <AppLink view="saved" onNavigate={onNavigate} className={LINK_CLASS}>
          {t('nav.saved')}
        </AppLink>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 px-4 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors"
        >
          {t('home.refresh')}
        </button>
      </div>
    </div>
  );
};

export default OfflineNotice;
