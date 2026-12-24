import React, { useState, useEffect, useCallback } from 'react';
import { getContentForDate } from '../services/factsService';
import type { DailyQuoteBundle } from '../types';
import { Language } from '../constants';
import QuoteCard from './QuoteCard';
import KnowledgeCard from './KnowledgeCard';
import WhoWereTheyCard from './WhoWereTheyCard';
import LoadingSpinner from './LoadingSpinner';
import { getContentDateKey } from '../services/dateUtils';

interface HomeProps {
  language: Language;
}

type LoadError = 'missing' | 'failed' | null;

const Home: React.FC<HomeProps> = ({ language }) => {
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

  const isHebrew = language === Language.HEBREW;
  const content = bundle?.languages[language];
  const direction = isHebrew ? 'rtl' : 'ltr';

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
        ? isHebrew ? 'לא נמצא תוכן להיום. נסה לרענן.' : 'No content found for today. Please try refreshing.'
        : isHebrew ? 'שגיאה בטעינת הנתונים.' : 'Failed to load data.';
    return (
      <div className="text-center text-red-500 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
        <p>{message}</p>
        <button
          onClick={fetchTodayBundle}
          className="mt-4 px-4 py-2 bg-indigo-500 text-white rounded-md hover:bg-indigo-600 transition-colors"
        >
          {isHebrew ? 'רענן' : 'Refresh'}
        </button>
      </div>
    );
  }

  if (!bundle || !content) {
    return (
        <div className="text-center text-slate-500 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
            <p>{isHebrew ? 'אין תוכן זמין עבור השפה שנבחרה.' : 'No content available for the selected language.'}</p>
        </div>
    );
  }

  const latestLabel = latestDate
    ? new Date(`${latestDate}T00:00:00`).toLocaleDateString(language, { year: 'numeric', month: 'long', day: 'numeric' })
    : '';

  return (
    <div className="space-y-6 animate-fade-in" dir={direction}>
      {latestDate && (
        <p
          role="status"
          data-testid="latest-available-note"
          className="text-sm text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 rounded-xl px-4 py-2"
        >
          {isHebrew
            ? `התוכן של היום עדיין לא פורסם. מוצג התוכן העדכני ביותר שזמין (${latestLabel}).`
            : `Today's content isn't published yet. Showing the latest available day (${latestLabel}).`}
        </p>
      )}
      <QuoteCard quotes={content.quoteOfTheDay} language={language} />
      <KnowledgeCard items={content.interestingKnowledge} language={language} />
      <WhoWereTheyCard people={content.whoWereThey} language={language} />
    </div>
  );
};

export default Home;
