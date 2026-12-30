import React, { useEffect, useId, useRef } from 'react';
import { usePushControls } from '../hooks/usePushControls';
import { useI18n } from '../i18n/I18nProvider';
import { type View, isPlainClick, viewHref } from '../services/routes';
import { useStoredValue } from '../services/storage';
import { TEXT_SIZES, textSizeStore } from '../services/textSize';
import { Icon } from './Icon';

const TEXT_SIZE_SAMPLE: Record<(typeof TEXT_SIZES)[number], string> = {
  normal: 'text-sm',
  large: 'text-base',
  xlarge: 'text-lg',
};

const NotificationSetting: React.FC = () => {
  const { t } = useI18n();
  const push = usePushControls();
  const labelId = useId();
  const hintId = useId();

  let note: string | null = null;
  if (push.availability === 'unconfigured') note = t('notifications.unavailable');
  else if (push.availability === 'needs-install') note = t('notifications.iosInstall');
  else if (push.availability === 'unsupported') note = t('notifications.unsupported');
  else if (push.permission === 'denied' && !push.state.enabled) note = t('notifications.denied');

  const canToggle = push.availability === 'available';
  const on = push.state.enabled;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <h3 id={labelId} className="font-semibold text-slate-800 dark:text-slate-100">
          {t('settings.notifications')}
        </h3>
        {canToggle && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={labelId}
            aria-describedby={hintId}
            disabled={push.busy}
            onClick={on ? push.disable : push.enable}
            data-testid="push-toggle"
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] ${
              on ? 'bg-indigo-600' : 'bg-slate-500'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                on ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-1 rtl:-translate-x-1'
              }`}
            />
          </button>
        )}
      </div>
      <p id={hintId} className="text-sm text-slate-600 dark:text-slate-300">
        {t('settings.notificationsHint')}
      </p>
      {note && (
        <p className="text-sm rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-900 dark:text-amber-100 px-3 py-2" data-testid="push-note">
          {note}
        </p>
      )}
    </section>
  );
};

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: View) => void;
}

const SettingsDialog: React.FC<SettingsDialogProps> = ({ open, onClose, onNavigate }) => {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const textSize = useStoredValue(textSizeStore);
  const titleId = useId();
  const textSizeId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const link = (view: View, text: string) => (
    <a
      href={viewHref(view)}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        onClose();
        onNavigate(view);
      }}
      className="inline-flex items-center justify-center min-h-11 min-w-11 text-indigo-700 dark:text-indigo-300 underline underline-offset-2"
    >
      {text}
    </a>
  );

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop closes the dialog.
        if (event.target === dialog.current) onClose();
      }}
      aria-labelledby={titleId}
      data-testid="settings-dialog"
      className="w-[min(28rem,calc(100%-2rem))] rounded-3xl p-0 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 shadow-2xl backdrop:bg-slate-900/60"
    >
      {open && (
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 id={titleId} className="text-xl font-bold text-slate-800 dark:text-slate-100">
              {t('settings.title')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('settings.close')}
              className="p-3 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <Icon name="close" className="w-5 h-5" />
            </button>
          </div>

          <section className="space-y-2">
            <h3 id={textSizeId} className="font-semibold text-slate-800 dark:text-slate-100">
              {t('settings.textSize')}
            </h3>
            <div role="group" aria-labelledby={textSizeId} className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-700 rounded-lg">
              {TEXT_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={textSize === size}
                  onClick={() => textSizeStore.set(size)}
                  className={`px-2 py-2 rounded-md font-medium transition-colors ${TEXT_SIZE_SAMPLE[size]} ${
                    textSize === size
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                  }`}
                >
                  {t(`settings.textSize.${size}`)}
                </button>
              ))}
            </div>
          </section>

          <NotificationSetting />

          <section className="space-y-2">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">{t('settings.links')}</h3>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {link('about', t('footer.about'))}
              {link('privacy', t('footer.privacy'))}
            </p>
          </section>
        </div>
      )}
    </dialog>
  );
};

export default SettingsDialog;
