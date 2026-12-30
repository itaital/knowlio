import React, { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useI18n } from '../i18n/I18nProvider';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

const UpdatePrompt: React.FC = () => {
  const { t } = useI18n();
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const [updateWaiting, setUpdateWaiting] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, swRegistration) {
      registration.current = swRegistration;
      // Long-lived tabs and installed apps also pick up new releases.
      if (swRegistration) setInterval(() => swRegistration.update(), UPDATE_CHECK_INTERVAL_MS);
    },
  });

  // Only a new version waiting behind a running one is an update. On pages below the app root
  // (about/, privacy/) workbox-window resolves the worker URL against the page instead of <base>,
  // takes the first install for a foreign worker and reports it as an update.
  useEffect(() => {
    if (!needRefresh) {
      setUpdateWaiting(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const current = registration.current ?? (await navigator.serviceWorker?.getRegistration());
      if (!cancelled) setUpdateWaiting(Boolean(current?.waiting && current.active));
    })();
    return () => {
      cancelled = true;
    };
  }, [needRefresh]);

  if (!needRefresh || !updateWaiting) return null;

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
        className="min-h-11 px-3 text-sm rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
      >
        {t('update.dismiss')}
      </button>
      <button
        onClick={applyUpdate}
        className="min-h-11 px-3 text-sm rounded-md bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
      >
        {t('update.reload')}
      </button>
    </div>
  );
};

export default UpdatePrompt;
