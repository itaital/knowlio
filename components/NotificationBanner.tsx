import React from 'react';
import { usePushControls } from '../hooks/usePushControls';
import { useI18n } from '../i18n/I18nProvider';
import { pushBannerDismissedStore } from '../services/push';
import { useStoredValue } from '../services/storage';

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
    <div
      className="bg-yellow-100 dark:bg-yellow-900/50 border-l-4 border-yellow-500 text-yellow-800 dark:text-yellow-200 p-4 mx-4 sm:mx-6 md:mx-8 my-4 rounded-r-lg shadow-md"
      role="region"
      aria-label={t('notifications.title')}
      data-testid="notification-banner"
    >
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <p className="font-bold">{t('notifications.title')}</p>
          <p className="text-sm">{t('notifications.description')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => pushBannerDismissedStore.set(true)}
            className="px-3 py-1 text-sm rounded hover:bg-yellow-200 dark:hover:bg-yellow-800/60 transition-colors"
          >
            {t('notifications.notNow')}
          </button>
          <button
            onClick={push.enable}
            disabled={push.busy}
            className="px-3 py-1 bg-yellow-700 text-white text-sm rounded hover:bg-yellow-800 transition-colors disabled:opacity-60"
          >
            {t('notifications.enable')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotificationBanner;
