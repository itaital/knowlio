import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { MessageKey } from '../i18n/types';

// Toasts keep message keys, not text, so an open toast follows a language switch.
export interface ToastAction {
  label: MessageKey;
  onClick: () => void;
}

interface ToastContextValue {
  showToast: (message: MessageKey, action?: ToastAction) => void;
  // Moves keyboard focus to the toast's button, e.g. when the control that showed it disappeared.
  focusAction: () => void;
}

interface ToastState {
  message: MessageKey;
  action?: ToastAction;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => undefined, focusAction: () => undefined });

const TOAST_MS = 4000;
// A toast with a button (e.g. Undo) stays longer, so there is time to reach it.
const ACTION_TOAST_MS = 8000;

// One short message at a time, announced to screen readers. It stays while the pointer is over it or
// focus is in it (WCAG 2.2.1), and closes the usual time after they leave.
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useI18n();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const hovered = useRef(false);
  const focused = useRef(false);

  const schedule = useCallback((withAction: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), withAction ? ACTION_TOAST_MS : TOAST_MS);
  }, []);

  const showToast = useCallback(
    (message: MessageKey, action?: ToastAction) => {
      setToast({ message, action });
      schedule(Boolean(action));
    },
    [schedule],
  );

  const focusAction = useCallback(() => actionRef.current?.focus(), []);

  const hold = (kind: typeof hovered) => {
    kind.current = true;
    clearTimeout(timer.current);
  };
  const release = (kind: typeof hovered) => {
    kind.current = false;
    if (!hovered.current && !focused.current) schedule(Boolean(toast?.action));
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (toast) return;
    hovered.current = false;
    focused.current = false;
  }, [toast]);

  const value = useMemo(() => ({ showToast, focusAction }), [showToast, focusAction]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="fixed bottom-24 inset-x-4 z-30 flex justify-center pointer-events-none">
        {toast && (
          <div
            ref={toastRef}
            data-testid="toast"
            onMouseEnter={() => hold(hovered)}
            onMouseLeave={() => release(hovered)}
            onFocus={() => hold(focused)}
            onBlur={(event) => {
              if (!toastRef.current?.contains(event.relatedTarget as Node | null)) release(focused);
            }}
            className={`pointer-events-auto max-w-md flex items-center gap-3 rounded-xl bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-sm ${toast.action ? 'ps-4 pe-2' : 'px-4'} py-1 min-h-11 shadow-lg animate-fade-in motion-reduce:animate-none`}
          >
            <p className="py-2">{t(toast.message)}</p>
            {toast.action && (
              <button
                ref={actionRef}
                type="button"
                onClick={() => {
                  clearTimeout(timer.current);
                  setToast(null);
                  toast.action?.onClick();
                }}
                className="shrink-0 min-h-11 px-3 rounded-lg font-semibold text-indigo-300 dark:text-indigo-700 hover:bg-slate-700 dark:hover:bg-slate-200 transition-colors"
              >
                {t(toast.action.label)}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
