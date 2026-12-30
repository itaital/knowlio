import React from 'react';
import { usePushControls } from '../hooks/usePushControls';
import { useI18n } from '../i18n/I18nProvider';
import { pushBannerDismissedStore } from '../services/push';
import { useStoredValue } from '../services/storage';
import { Icon } from './Icon';

// Invites the user to turn on the daily push notification. Hidden when push is not configured
// or not supported here, already on, blocked, or dismissed.
const NotificationBanner: React.FC = () => {
  const { t } = useI18n();
  const push = usePushControls();
  const dismissed = useStoredValue(pushBannerDismissedStore);

  if (push.availability !== 'available' || push.state.enabled || push.permission === 'denied' || dismissed) {
    return null;
  }

  return (
    <div className="px-4 sm:px-6 md:px-8 pt-4">
      <div
        className="max-w-3xl mx-auto bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 text-slate-700 dark:text-slate-200 p-4 rounded-xl"
        role="region"
        aria-label={t('notifications.title')}
        data-testid="notification-banner"
      >
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-start gap-3">
            <Icon name="bell" className="w-6 h-6 shrink-0 text-indigo-600 dark:text-indigo-300" />
            <div>
              <p className="font-bold text-slate-800 dark:text-slate-100">{t('notifications.title')}</p>
              <p className="text-sm">{t('notifications.description')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 ms-auto">
            <button
              type="button"
              onClick={() => pushBannerDismissedStore.set(true)}
              className="min-h-11 px-4 text-sm font-medium rounded-lg text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-800/60 transition-colors"
            >
              {t('notifications.notNow')}
            </button>
            <button
              type="button"
              onClick={push.enable}
              disabled={push.busy}
              className="min-h-11 px-4 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60"
            >
              {t('notifications.enable')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
export default NotificationBanner;
