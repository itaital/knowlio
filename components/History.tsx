import React, { useState, useEffect } from 'react';
import { getBundle, listPublishedDates } from '../services/factsService';
import type { DailyQuoteBundle } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import type { View } from '../services/routes';
import DayContent from './DayContent';
import LoadingSpinner from './LoadingSpinner';
import OfflineNotice from './OfflineNotice';
import { Icon } from './Icon';
import { getContentDateKey } from '../services/dateUtils';

const STEP_BUTTON_CLASS =
  'inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-slate-800';

const History: React.FC<{ onNavigate: (view: View) => void }> = ({ onNavigate }) => {
  const { t, language, locale, formatDate } = useI18n();
  const [dates, setDates] = useState<string[]>([]);
  const [datesLoaded, setDatesLoaded] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [bundle, setBundle] = useState<DailyQuoteBundle | null>(null);
  // Starts true: the list of dates and then the newest day load before anything else is shown.
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [listAttempt, setListAttempt] = useState(0);
  // The list of days could not be downloaded and none are saved on this device.
  const [listFailed, setListFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (listAttempt > 0) setLoading(true);
    listPublishedDates(getContentDateKey()).then(({ dates: availableDates, failed: listDownloadFailed }) => {
      if (cancelled) return;
      setDates(availableDates);
      setDatesLoaded(true);
      setListFailed(listDownloadFailed && availableDates.length === 0);
      if (availableDates.length > 0) {
        setSelectedDate(availableDates[0]);
      } else {
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [listAttempt]);

  useEffect(() => {
    if (!selectedDate) return;
    let cancelled = false;
    const fetchBundleByDate = async () => {
      setLoading(true);
      setFailed(false);
      setBundle(null);
      try {
        const data = await getBundle(selectedDate);
        if (!cancelled) setBundle(data);
      } catch (err) {
        console.error(err);
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchBundleByDate();
    return () => {
      cancelled = true;
    };
  }, [selectedDate, attempt]);

  const content = bundle?.languages[language];
  const direction = locale.dir;
  // With no dates yet (e.g. offline on the first visit) the list itself is loaded again.
  const retry = () =>
    dates.length === 0 ? setListAttempt((previous) => previous + 1) : setAttempt((previous) => previous + 1);
  // Dates are newest first: the previous day is the next entry in the list.
  const index = dates.indexOf(selectedDate);
  const previousDate = index >= 0 ? dates[index + 1] : undefined;
  const nextDate = index > 0 ? dates[index - 1] : undefined;
  const offline = !navigator.onLine;

  return (
    <div className="max-w-3xl mx-auto space-y-6" dir={direction}>
      <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('history.title')}</h2>
      <div className="max-w-md mx-auto">
        <label htmlFor="date-select" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
          {t('history.selectDate')}
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => previousDate && setSelectedDate(previousDate)}
            disabled={!previousDate}
            aria-label={t('history.previousDay')}
            title={t('history.previousDay')}
            className={STEP_BUTTON_CLASS}
          >
            <Icon name="chevron-left" className="w-6 h-6 rtl:-scale-x-100" />
          </button>
          <div className="relative flex-1 min-w-0">
            <select
              id="date-select"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              disabled={dates.length === 0}
              className="w-full min-h-11 appearance-none bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md py-2 ps-3 pe-10 text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            >
              {dates.map((date) => (
                <option key={date} value={date}>
                  {formatDate(date)}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center px-2 text-slate-500">
              <Icon name="chevron-down" className="h-5 w-5" />
            </div>
          </div>
          <button
            type="button"
            onClick={() => nextDate && setSelectedDate(nextDate)}
            disabled={!nextDate}
            aria-label={t('history.nextDay')}
            title={t('history.nextDay')}
            className={STEP_BUTTON_CLASS}
          >
            <Icon name="chevron-right" className="w-6 h-6 rtl:-scale-x-100" />
          </button>
        </div>
      </div>

      {loading && (
        // Fills the screen while loading so the footer does not jump down when the day appears.
        <div className="min-h-screen">
          <div className="flex justify-center items-center h-64">
            <LoadingSpinner />
          </div>
        </div>
      )}

      {bundle && content && !loading && (
        <div className="space-y-6 animate-fade-in motion-reduce:animate-none">
          <DayContent content={content} date={selectedDate} language={language} />
        </div>
      )}

      {(failed || (datesLoaded && dates.length === 0)) && !loading && offline ? (
        <OfflineNotice onNavigate={onNavigate} onRetry={retry} showHistory={false} />
      ) : (
        <>
          {datesLoaded && dates.length === 0 && !listFailed && (
            <div className="text-center text-slate-600 dark:text-slate-300 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
              <p>{t('history.empty')}</p>
            </div>
          )}

          {(failed || listFailed) && !loading && (
            <div
              role="alert"
              className="text-center text-red-600 dark:text-red-400 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md"
            >
              <p>{t('home.failed')}</p>
              <button
                onClick={retry}
                className="mt-4 min-h-11 px-4 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors"
              >
                {t('home.refresh')}
              </button>
            </div>
          )}
        </>
      )}

      {!content && !loading && !failed && selectedDate && (
        <div className="text-center text-slate-600 dark:text-slate-300 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
          <p>{t('history.noContent')}</p>
        </div>
      )}
    </div>
  );
};

export default History;
