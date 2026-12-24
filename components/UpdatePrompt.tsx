import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useI18n } from '../i18n/I18nProvider';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

const UpdatePrompt: React.FC = () => {
  const { t } = useI18n();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      // Long-lived tabs and installed apps also pick up new releases.
      if (registration) setInterval(() => registration.update(), UPDATE_CHECK_INTERVAL_MS);
    },
  });

  if (!needRefresh) return null;

  const applyUpdate = () => {
    // vite-plugin-pwa only reloads when this tab was already controlled at load time;
    // reload on the controller switch so a tab opened on the first visit updates too.
    let reloading = false;
    navigator.serviceWorker?.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
    updateServiceWorker(true);
  };

  return (
    <div
      role="status"
      data-testid="update-prompt"
      className="fixed bottom-4 inset-x-4 z-20 mx-auto max-w-md flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-800 shadow-xl border border-slate-200 dark:border-slate-700 p-4"
    >
      <p className="flex-1 text-sm text-slate-700 dark:text-slate-200">{t('update.available')}</p>
      <button
        onClick={() => setNeedRefresh(false)}
        className="px-3 py-1.5 text-sm rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
      >
        {t('update.dismiss')}
      </button>
      <button
        onClick={applyUpdate}
        className="px-3 py-1.5 text-sm rounded-md bg-indigo-500 text-white hover:bg-indigo-600 transition-colors"
      >
        {t('update.reload')}
      </button>
    </div>
  );
};

export default UpdatePrompt;
