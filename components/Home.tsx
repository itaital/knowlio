import React, { useState, useEffect, useCallback } from 'react';
import { getContentForDate } from '../services/factsService';
import type { DailyQuoteBundle } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import QuoteCard from './QuoteCard';
import KnowledgeCard from './KnowledgeCard';
import WhoWereTheyCard from './WhoWereTheyCard';
import LoadingSpinner from './LoadingSpinner';
import { getContentDateKey } from '../services/dateUtils';

type LoadError = 'missing' | 'failed' | null;

const Home: React.FC = () => {
  const { t, language, locale, formatDate } = useI18n();
  const [bundle, setBundle] = useState<DailyQuoteBundle | null>(null);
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

  const content = bundle?.languages[language];
  const direction = locale.dir;

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    const message =
      error === 'missing'
        ? t('home.missing')
        : t('home.failed');
    return (
      <div className="text-center text-red-500 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
        <p>{message}</p>
        <button
          onClick={fetchTodayBundle}
          className="mt-4 px-4 py-2 bg-indigo-500 text-white rounded-md hover:bg-indigo-600 transition-colors"
        >
          {t('home.refresh')}
        </button>
      </div>
    );
  }

  if (!bundle || !content) {
    return (
        <div className="text-center text-slate-500 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
            <p>{t('home.noLanguageContent')}</p>
        </div>
    );
  }

  const latestLabel = latestDate ? formatDate(latestDate) : '';

  return (
    <div className="space-y-6 animate-fade-in" dir={direction}>
      {latestDate && (
        <p
          role="status"
          data-testid="latest-available-note"
          className="text-sm text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 rounded-xl px-4 py-2"
        >
          {t('home.latestAvailable', { date: latestLabel })}
        </p>
      )}
      <QuoteCard quotes={content.quoteOfTheDay} />
      <KnowledgeCard items={content.interestingKnowledge} />
      <WhoWereTheyCard people={content.whoWereThey} />
    </div>
  );
};

export default Home;
