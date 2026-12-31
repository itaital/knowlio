import React, { useEffect, useMemo } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { LanguageCode } from '../i18n/languages';
import { daySpeechSegments } from '../services/daySpeech';
import { speak, stop, useCanSpeak, useIsSpeaking } from '../services/speech';
import type { LanguageContent } from '../types';
import { Icon } from './Icon';

const BASE_CLASS =
  'inline-flex items-center justify-center gap-2 min-h-11 min-w-11 px-4 rounded-full text-sm font-medium whitespace-nowrap transition-colors';
const IDLE_CLASS = 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600';
// Indigo marks the one active control, like the current page in the navigation.
const PLAYING_CLASS = 'text-white bg-indigo-600 hover:bg-indigo-700';

// Reads the day aloud with the voice built into the device, in the language of the page. It is a
// toggle (aria-pressed, with a name that does not change, like the Save heart) and it is hidden
// when the device has no voice for the language: some devices have no Hebrew voice.
const ListenButton: React.FC<{ content: LanguageContent; date: string; language: LanguageCode }> = ({
  content,
  date,
  language,
}) => {
  const { t } = useI18n();
  const canSpeak = useCanSpeak(language);
  const speaking = useIsSpeaking();
  const segments = useMemo(() => daySpeechSegments(content, date, language), [content, date, language]);
  // The reading belongs to the text, so a fresh copy of the same day (a refetch) does not interrupt it.
  const script = segments.join('\n');

  // Another day or language, or leaving the page, ends the reading.
  useEffect(() => stop, [script]);
  // With no usable voice the button disappears, so the reading must not go on without a Stop button.
  useEffect(() => {
    if (!canSpeak) stop();
  }, [canSpeak]);

  if (!canSpeak || segments.length === 0) return null;

  const toggle = () => {
    if (speaking) stop();
    else speak(segments, language);
  };

  return (
    <div className="flex">
      <button
        type="button"
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && speaking) {
            event.preventDefault();
            stop();
          }
        }}
        aria-pressed={speaking}
        aria-label={t('listen.start')}
        title={speaking ? t('listen.stop') : t('listen.start')}
        className={`${BASE_CLASS} ${speaking ? PLAYING_CLASS : IDLE_CLASS}`}
      >
        <Icon name={speaking ? 'stop' : 'volume-up'} className="w-5 h-5 shrink-0" />
        {t('listen.label')}
      </button>
    </div>
  );
};

export default ListenButton;
