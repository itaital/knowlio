import React, { useEffect, useState } from 'react';
import Header from './components/Header';
import History from './components/History';
import Home from './components/Home';
import LegalPage from './components/LegalPage';
import NotificationBanner from './components/NotificationBanner';
import Saved from './components/Saved';
import SettingsDialog from './components/SettingsDialog';
import UpdatePrompt from './components/UpdatePrompt';
import { useI18n } from './i18n/I18nProvider';
import { getPreferredLanguage } from './i18n/languages';
import { LEGAL_PAGES } from './i18n/pages';
import { syncPush } from './services/push';
import { type View, isPlainClick, viewHref, useRoute } from './services/routes';
import { useStoredValue } from './services/storage';
import { recordVisit } from './services/streak';
import { applyTextSize, textSizeStore } from './services/textSize';
import { applyTheme, themeStore } from './services/theme';

const APP_TITLE = 'Knowlio - Daily Knowledge';

function App() {
  const [view, navigate] = useRoute();
  const { t, language } = useI18n();
  const theme = useStoredValue(themeStore);
  const textSize = useStoredValue(textSizeStore);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => applyTextSize(textSize), [textSize]);

  // The streak counts local days the app was opened, including a tab left open overnight.
  useEffect(() => {
    recordVisit();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') recordVisit();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // `language` is only a trigger: setLanguage saves the choice before this runs.
  useEffect(() => {
    void syncPush(getPreferredLanguage());
  }, [language]);

  useEffect(() => {
    const titles: Record<View, string> = {
      home: APP_TITLE,
      history: `${t('nav.history')} - Knowlio`,
      saved: `${t('nav.saved')} - Knowlio`,
      about: `${LEGAL_PAGES[language].about.title} - Knowlio`,
      privacy: `${LEGAL_PAGES[language].privacy.title} - Knowlio`,
    };
    document.title = titles[view];
  }, [view, language, t]);

  const toggleTheme = () => themeStore.set((previous) => (previous === 'light' ? 'dark' : 'light'));

  const footerLink = (target: View, text: string) => (
    <a
      href={viewHref(target)}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        navigate(target);
      }}
      aria-current={view === target ? 'page' : undefined}
      className="inline-flex items-center justify-center min-h-11 min-w-11 underline-offset-2 hover:underline"
    >
      {text}
    </a>
  );

  const isLegal = view === 'about' || view === 'privacy';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-sans transition-colors duration-300">
      <Header
        currentView={view}
        onNavigate={navigate}
        currentTheme={theme}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {!isLegal && <NotificationBanner />}
      <main className="p-4 sm:p-6 md:p-8">
        {view === 'home' && <Home onNavigate={navigate} />}
        {view === 'history' && <History onNavigate={navigate} />}
        {view === 'saved' && <Saved />}
        {isLegal && <LegalPage kind={view} onNavigate={navigate} />}
      </main>
      <footer className="text-center p-4 text-slate-600 dark:text-slate-400 text-sm space-y-2">
        <nav aria-label={t('settings.links')} className="flex justify-center gap-4">
          {footerLink('about', t('footer.about'))}
          {footerLink('privacy', t('footer.privacy'))}
        </nav>
        <p>
          {t('footer.quotes')}{' '}
          <a href="https://en.wikiquote.org" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {t('footer.wikiquote')}
          </a>
          ,{' '}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="underline underline-offset-2"
          >
            CC BY-SA 4.0
          </a>
        </p>
        <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
      </footer>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onNavigate={navigate} />
      <UpdatePrompt />
    </div>
  );
}

export default App;
