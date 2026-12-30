import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { ContentItem } from '../services/contentItems';
import PersonBio from './PersonBio';
import { Icon } from './Icon';
import ItemActions from './ItemActions';

interface WhoWereTheyCardProps {
  items: ContentItem[];
}

const WhoWereTheyCard: React.FC<WhoWereTheyCardProps> = ({ items }) => {
  const { t, locale } = useI18n();
  // Days without biographies show a few well-known people instead (without item actions).
  const people =
    items.length > 0
      ? items.map((item) => ({ key: item.id, name: item.heading ?? '', bio: item.text, item }))
      : locale.fallbackPeople.map((person, index) => ({ key: String(index), ...person, item: null }));

  if (people.length === 0) {
    return null;
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-3xl shadow-lg break-words p-6 md:p-8">
      <div className="flex items-center space-x-3 rtl:space-x-reverse mb-4">
        <div className="w-12 h-12 shrink-0 bg-teal-100 dark:bg-teal-900/50 rounded-full flex items-center justify-center">
          <Icon name="person" className="w-6 h-6 text-teal-500 dark:text-teal-400" />
        </div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('people.title')}</h2>
      </div>
      <div className="space-y-4">
        {people.map(({ key, name, bio, item }) => (
          <div key={key} className="border-b border-slate-200 dark:border-slate-700 pb-4 last:border-b-0" data-testid="person">
            <PersonBio name={name} bio={bio} />
            {item && <ItemActions item={item} />}
          </div>
        ))}
      </div>
    </section>
  );
};

export default WhoWereTheyCard;
