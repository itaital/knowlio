import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

interface ToastContextValue {
  showToast: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => undefined });

const TOAST_MS = 4000;

// One short message at a time, announced to screen readers.
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback((next: string) => {
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), TOAST_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="fixed bottom-24 inset-x-4 z-30 flex justify-center pointer-events-none">
        {message && (
          <p
            data-testid="toast"
            className="max-w-md rounded-xl bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-sm px-4 py-3 shadow-lg animate-fade-in"
          >
            {message}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
