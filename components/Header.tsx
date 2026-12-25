import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { isLanguageCode } from '../i18n/languages';
import { type View, isPlainClick, viewHref } from '../services/routes';
import { useStoredValue } from '../services/storage';
import { streakStore } from '../services/streak';
import { Icon } from './Icon';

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
    className={`px-2 sm:px-3 py-2 rounded-md text-sm font-medium transition-colors ${
      currentView === view
        ? 'bg-indigo-600 text-white'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
    }`}
  >
    {text}
  </a>
);

const StreakBadge: React.FC = () => {
  const { t } = useI18n();
  const { count } = useStoredValue(streakStore);
  if (count < 1) return null;
  const label = count === 1 ? t('streak.oneDay') : t('streak.days', { count });
  return (
    <span
      data-testid="streak"
      title={label}
      className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 text-sm font-semibold text-amber-800 dark:text-amber-200"
    >
      <Icon name="flame" className="w-4 h-4 text-amber-600 dark:text-amber-400" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
};

const Header: React.FC<HeaderProps> = ({ currentView, onNavigate, currentTheme, onToggleTheme, onOpenSettings }) => {
  const { t, language, languages, setLanguage } = useI18n();

  return (
    <header className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm sticky top-0 z-10 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-2 sm:gap-x-4 gap-y-1 min-h-16 py-2">
          <div className="flex items-center gap-2 rtl:gap-3">
            <Icon name="knowlio-logo" className="h-9 w-9" />
            <h1 className="sr-only sm:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('app.name')}</h1>
            <StreakBadge />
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
                className="appearance-none bg-slate-100 dark:bg-slate-700 border-none rounded-md py-2 ps-3 pe-8 text-sm font-medium text-slate-600 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500"
                aria-label={t('header.selectLanguage')}
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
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
              className="p-2 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              aria-label={t('header.toggleTheme')}
              title={t('header.toggleTheme')}
            >
              <Icon name={currentTheme === 'dark' ? 'sun' : 'moon'} className="h-6 w-6" />
            </button>

            <button
              onClick={onOpenSettings}
              className="p-2 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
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
