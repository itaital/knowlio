import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { isLanguageCode } from '../i18n/languages';
import { Icon } from './Icon';

type View = 'home' | 'history';

interface HeaderProps {
  currentView: View;
  onNavigate: (view: View) => void;
  currentTheme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NavButton: React.FC<{ view: View; text: string; currentView: View; onNavigate: (view: View) => void }> = ({
  view,
  text,
  currentView,
  onNavigate,
}) => (
  <button
    onClick={() => onNavigate(view)}
    className={`px-2 sm:px-3 py-2 rounded-md text-sm font-medium transition-colors ${
      currentView === view
        ? 'bg-indigo-500 text-white'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
    }`}
  >
    {text}
  </button>
);

const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  currentTheme,
  onToggleTheme
}) => {
  const { t, language, languages, setLanguage } = useI18n();

  return (
    <header className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm sticky top-0 z-10 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center space-x-2 rtl:space-x-3 rtl:space-x-reverse">
            <Icon name="knowlio-logo" className="h-9 w-9" />
            <h1 className="sr-only sm:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('app.name')}</h1>
          </div>
          <div className="flex items-center space-x-2 sm:space-x-4">
            <nav className="flex space-x-2 p-1 bg-slate-100 dark:bg-slate-700 rounded-lg">
              <NavButton view="home" text={t('nav.today')} currentView={currentView} onNavigate={onNavigate} />
              <NavButton view="history" text={t('nav.history')} currentView={currentView} onNavigate={onNavigate} />
            </nav>

            <div className="relative">
              <select
                value={language}
                onChange={(e) => {
                  if (isLanguageCode(e.target.value)) setLanguage(e.target.value);
                }}
                className="appearance-none bg-slate-100 dark:bg-slate-700 border-none rounded-md py-2 ps-3 pe-8 text-sm font-medium text-slate-600 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500"
                aria-label={t('header.selectLanguage')}
              >
                {languages.map(lang => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeName}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center px-2 text-slate-500">
                <Icon name="chevron-down" className="h-4 w-4" />
              </div>
            </div>

            <button
              onClick={onToggleTheme}
              className="p-2 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              aria-label={t('header.toggleTheme')}
            >
              <Icon name={currentTheme === 'dark' ? 'sun' : 'moon'} className="h-6 w-6" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;