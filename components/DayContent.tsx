import React from 'react';
import type { LanguageCode } from '../i18n/languages';
import { factItems, personItems, quoteItems } from '../services/contentItems';
import type { LanguageContent } from '../types';
import KnowledgeCard from './KnowledgeCard';
import ListenButton from './ListenButton';
import QuoteCard from './QuoteCard';
import WhoWereTheyCard from './WhoWereTheyCard';

// The three cards of one day, used by Today and History, with the button that reads the day aloud.
const DayContent: React.FC<{ content: LanguageContent; date: string; language: LanguageCode }> = ({
  content,
  date,
  language,
}) => (
  <>
    <ListenButton content={content} date={date} language={language} />
    <QuoteCard items={quoteItems(content, date, language)} />
    <KnowledgeCard items={factItems(content, date, language)} />
    <WhoWereTheyCard items={personItems(content, date, language)} />
  </>
);

export default DayContent;
