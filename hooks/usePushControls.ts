import { useState } from 'react';
import { useToast } from '../components/Toast';
import { getPreferredLanguage } from '../i18n/languages';
import {
  type PushAvailability,
  type PushState,
  disablePush,
  enablePush,
  getPushAvailability,
  notificationPermission,
  usePushState,
} from '../services/push';

export interface PushControls {
  availability: PushAvailability;
  permission: NotificationPermission | 'unsupported';
  state: PushState;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

// Shared by the notification banner and the settings dialog; results are reported as toasts.
export function usePushControls(): PushControls {
  const { showToast } = useToast();
  const state = usePushState();
  const [availability] = useState(getPushAvailability);
  const [permission, setPermission] = useState(notificationPermission);
  const [busy, setBusy] = useState(false);

  const enable = async () => {
    setBusy(true);
    try {
      // enablePush asks for the permission right away, while the click still counts as a user gesture.
      const result = await enablePush(getPreferredLanguage());
      setPermission(notificationPermission());
      if (result === 'on') showToast('notifications.enabled');
      else if (result === 'denied') showToast('notifications.denied');
      else if (result === 'error') showToast('notifications.error');
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      showToast((await disablePush()) ? 'notifications.disabled' : 'notifications.error');
    } finally {
      setBusy(false);
    }
  };

  return { availability, permission, state, busy, enable, disable };
}
