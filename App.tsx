import React, { useState, useEffect } from 'react';
import Home from './components/Home';
import History from './components/History';
import Header from './components/Header';
import UpdatePrompt from './components/UpdatePrompt';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useI18n } from './i18n/I18nProvider';
import { getBundle } from './services/factsService';
import { knowlioLogoSvg } from './components/Icon';
import { getLocalDateKey } from './services/dateUtils';


type View = 'home' | 'history';

function App() {
  const [view, setView] = useState<View>('home');
  const { t } = useI18n();
  const [theme, setTheme] = useLocalStorage<'light' | 'dark'>('knowlio-theme', 'light');
  const [notificationPermission, setNotificationPermission] = useState(() =>
    'Notification' in window ? Notification.permission : 'default',
  );

  const requestNotificationPermission = () => {
    if (!('Notification' in window)) {
      alert(t('notifications.unsupported'));
      return;
    }
    Notification.requestPermission().then(permission => {
      setNotificationPermission(permission);
    });
  };

  useEffect(() => {
    const notificationInterval = setInterval(() => {
      if (notificationPermission !== 'granted') return;

      const now = new Date();
      // Check if it's 8:00 AM
      if (now.getHours() === 8 && now.getMinutes() === 0) {
        const todayStr = getLocalDateKey(now);
        const notifiedKey = `notified_for_${todayStr}`;

        if (!localStorage.getItem(notifiedKey)) {
          // Pre-fetch data for offline access then show notification
          getBundle(todayStr).then((bundle) => {
            if (bundle) {
               const iconUrl = `data:image/svg+xml;base64,${btoa(knowlioLogoSvg)}`;
               new Notification('🧠 Knowlio', {
                body: t('notifications.ready'),
                icon: iconUrl,
              });
              localStorage.setItem(notifiedKey, 'true');
            }
          });
        }
      }
    }, 60000); // Check every minute

    return () => clearInterval(notificationInterval);
  }, [notificationPermission, t]);


  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  
  const toggleTheme = () => {
    setTheme(prevTheme => prevTheme === 'light' ? 'dark' : 'light');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-sans transition-colors duration-300">
      <Header
        currentView={view}
        onNavigate={setView}
        currentTheme={theme}
        onToggleTheme={toggleTheme}
      />
       {notificationPermission === 'default' && (
        <div className="bg-yellow-100 dark:bg-yellow-900/50 border-l-4 border-yellow-500 text-yellow-800 dark:text-yellow-200 p-4 mx-4 sm:mx-6 md:mx-8 my-4 rounded-r-lg shadow-md" role="alert">
          <div className="flex justify-between items-center">
            <div>
              <p className="font-bold">{t('notifications.title')}</p>
              <p className="text-sm">{t('notifications.description')}</p>
            </div>
            <button onClick={requestNotificationPermission} className="ms-4 px-3 py-1 bg-yellow-500 text-white text-sm rounded hover:bg-yellow-600 transition-colors">
              {t('notifications.enable')}
            </button>
          </div>
        </div>
      )}
      <main className="p-4 sm:p-6 md:p-8">
        {view === 'home' && <Home />}
        {view === 'history' && <History />}
      </main>
      <footer className="text-center p-4 text-slate-500 dark:text-slate-400 text-sm">
        <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
      </footer>
      <UpdatePrompt />
    </div>
  );
}

export default App;
