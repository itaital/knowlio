import React, { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { isLanguageCode } from '../i18n/languages';
import { type View, isPlainClick, viewHref } from '../services/routes';
import { AppLogo, Icon } from './Icon';

type NavView = Extract<View, 'home' | 'history' | 'saved'>;

interface HeaderProps {
  currentView: View;
  onNavigate: (view: View) => void;
  currentTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

const NavLink: React.FC<{ view: NavView; text: string; currentView: View; onNavigate: (view: View) => void }> = ({
  view,
  text,
  currentView,
  onNavigate,
}) => (
  <a
    href={viewHref(view)}
    onClick={(event) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      onNavigate(view);
    }}
    aria-current={currentView === view ? 'page' : undefined}
    className={`inline-flex items-center justify-center min-h-11 min-w-11 px-2 sm:px-3 rounded-md text-sm font-medium transition-colors ${
      currentView === view
        ? 'bg-indigo-600 text-white'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
    }`}
  >
    {text}
  </a>
);

const Header: React.FC<HeaderProps> = ({ currentView, onNavigate, currentTheme, onToggleTheme, onOpenSettings }) => {
  const { t, language, languages, setLanguage } = useI18n();
  const headerRef = useRef<HTMLElement>(null);
  const themeLabel = currentTheme === 'dark' ? t('header.switchToLight') : t('header.switchToDark');

  // Keyboard focus and in-page scrolling stop below the sticky header (plus room for the focus
  // ring), whose height changes with wrapping and the text size.
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.scrollPaddingTop = `${Math.ceil(header.getBoundingClientRect().height) + 8}px`;
    });
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty('scroll-padding-top');
    };
  }, []);

  return (
    <header ref={headerRef} className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm sticky top-0 z-10 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-2 sm:gap-x-4 gap-y-1 min-h-16 py-2">
          <div className="flex items-center gap-2 rtl:gap-3">
            <AppLogo className="h-9 w-9 shrink-0" />
            <h1 className="sr-only sm:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('app.name')}</h1>
          </div>

          <nav
            aria-label={t('nav.label')}
            className="order-last w-full flex justify-center sm:order-none sm:w-auto sm:ms-auto"
          >
            <div className="flex gap-1 sm:gap-2 p-1 bg-slate-100 dark:bg-slate-700 rounded-lg">
              <NavLink view="home" text={t('nav.today')} currentView={currentView} onNavigate={onNavigate} />
              <NavLink view="history" text={t('nav.history')} currentView={currentView} onNavigate={onNavigate} />
              <NavLink view="saved" text={t('nav.saved')} currentView={currentView} onNavigate={onNavigate} />
            </div>
          </nav>

          <div className="flex items-center gap-1 sm:gap-2">
            <div className="relative">
              <select
                value={language}
                onChange={(e) => {
                  if (isLanguageCode(e.target.value)) setLanguage(e.target.value);
                }}
                className="appearance-none min-h-11 bg-slate-100 dark:bg-slate-700 border-none rounded-md py-2 ps-3 pe-8 text-sm font-medium text-slate-600 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500"
                aria-label={t('header.selectLanguage')}
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code} lang={lang.code}>
                    {lang.nativeName}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center px-2 text-slate-500 dark:text-slate-400">
                <Icon name="chevron-down" className="h-4 w-4" />
              </div>
            </div>

            <button
              onClick={onToggleTheme}
              className="p-2.5 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              aria-label={themeLabel}
              title={themeLabel}
            >
              <Icon name={currentTheme === 'dark' ? 'sun' : 'moon'} className="h-6 w-6" />
            </button>

            <button
              onClick={onOpenSettings}
              className="p-2.5 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              aria-label={t('header.settings')}
              title={t('header.settings')}
              aria-haspopup="dialog"
              data-testid="open-settings"
            >
              <Icon name="settings" className="h-6 w-6" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
