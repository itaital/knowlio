import React, { useState, useEffect, useCallback } from 'react';
import { getContentForDate, scheduleSaveForOffline } from '../services/factsService';
import type { DailyQuoteBundle } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import { formatDayHeading, formatHebrewCalendarDate } from '../i18n/languages';
import type { View } from '../services/routes';
import { useStoredValue } from '../services/storage';
import { streakStore } from '../services/streak';
import DayContent from './DayContent';
import { Icon } from './Icon';
import LoadingSpinner from './LoadingSpinner';
import OfflineNotice from './OfflineNotice';
import { getContentDateKey } from '../services/dateUtils';

type LoadError = 'missing' | 'failed' | null;

// The end of the day's page: a sign-off and the daily streak. An earlier day shown because today's
// is not published yet gets a neutral sign-off instead of "That's all for today".
const DayClosing: React.FC<{ earlierDay: boolean }> = ({ earlierDay }) => {
  const { t } = useI18n();
  const { count } = useStoredValue(streakStore);
  return (
    <section className="text-center py-4" data-testid="day-closing">
      <p className="text-read-lg font-semibold text-slate-700 dark:text-slate-200">
        {earlierDay ? t('home.closingEarlierDay') : t('home.closing')}
      </p>
      {count >= 1 && (
        <p
          data-testid="streak"
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-900/30 px-3 py-1 text-read-sm font-medium text-amber-800 dark:text-amber-200"
        >
          <Icon name="flame" className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          {count === 1 ? t('streak.oneDay') : t('streak.days', { count })}
        </p>
      )}
    </section>
  );
};

const Home: React.FC<{ onNavigate: (view: View) => void }> = ({ onNavigate }) => {
  const { t, language, locale, formatDate } = useI18n();
  const [bundle, setBundle] = useState<DailyQuoteBundle | null>(null);
  const [contentDate, setContentDate] = useState<string>('');
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError>(null);

  const fetchTodayBundle = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLatestDate(null);
    try {
      const result = await getContentForDate(getContentDateKey());
      if (result) {
        setBundle(result.bundle);
        setContentDate(result.date);
        setLatestDate(result.isLatestAvailable ? result.date : null);
      } else {
        setBundle(null);
        setError('missing');
      }
    } catch (err) {
      setBundle(null);
      setError('failed');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTodayBundle();
  }, [fetchTodayBundle]);

  // Once a day is shown, save the list of days and the next days for offline use, when idle.
  useEffect(() => (bundle ? scheduleSaveForOffline() : undefined), [bundle]);

  const content = bundle?.languages[language];
  const direction = locale.dir;

  if (loading) {
    return (
      // Fills the screen while loading so the footer does not jump down when the day appears.
      <div className="min-h-screen">
        <div className="flex justify-center items-center h-64">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  if (error === 'failed' && !navigator.onLine) {
    return (
      <div className="max-w-3xl mx-auto" dir={direction}>
        <OfflineNotice onNavigate={onNavigate} onRetry={fetchTodayBundle} />
      </div>
    );
  }

  if (error) {
    const refresh = (
      <button
        onClick={fetchTodayBundle}
        className="mt-4 min-h-11 px-4 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors"
      >
        {t('home.refresh')}
      </button>
    );
    return (
      <div className="max-w-3xl mx-auto" dir={direction}>
        {error === 'missing' ? (
          <div role="status" className="text-center text-slate-600 dark:text-slate-300 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
            <p>{t('home.missing')}</p>
            {refresh}
          </div>
        ) : (
          <div role="alert" className="text-center text-red-600 dark:text-red-400 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
            <p>{t('home.failed')}</p>
            {refresh}
          </div>
        )}
      </div>
    );
  }

  if (!bundle || !content) {
    return (
      <div className="max-w-3xl mx-auto text-center text-slate-600 dark:text-slate-300 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
        <p>{t('home.noLanguageContent')}</p>
      </div>
    );
  }

  const date = contentDate || bundle.date;
  const hebrewDate = language === 'he' ? formatHebrewCalendarDate(date) : '';

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in motion-reduce:animate-none" dir={direction}>
      <div>
        <h2 data-testid="day-heading" className="text-read-2xl font-bold text-slate-800 dark:text-slate-100">
          {formatDayHeading(language, date)}
        </h2>
        {hebrewDate && <p className="mt-1 text-read-sm text-slate-600 dark:text-slate-400">{hebrewDate}</p>}
      </div>
      {latestDate && (
        <p
          role="status"
          data-testid="latest-available-note"
          className="text-sm text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 rounded-xl px-4 py-2"
        >
          {navigator.onLine
            ? t('home.latestAvailable', { date: formatDate(latestDate) })
            : t('home.latestOffline', { date: formatDate(latestDate) })}
        </p>
      )}
      <DayContent content={content} date={date} language={language} />
      <DayClosing earlierDay={latestDate !== null} />
    </div>
  );
};

export default Home;
