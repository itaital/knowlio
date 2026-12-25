import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { ContentItem } from '../services/contentItems';
import { Icon } from './Icon';
import ItemActions from './ItemActions';

interface KnowledgeCardProps {
  items: ContentItem[];
}

const KnowledgeCard: React.FC<KnowledgeCardProps> = ({ items }) => {
  const { t } = useI18n();

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-3xl shadow-lg overflow-hidden p-6 md:p-8 transition-shadow hover:shadow-xl">
      <div className="flex items-center space-x-3 rtl:space-x-reverse mb-4">
        <div className="w-12 h-12 bg-amber-100 dark:bg-amber-900/50 rounded-full flex items-center justify-center">
          <Icon name="lightbulb" className="w-6 h-6 text-amber-500 dark:text-amber-400" />
        </div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('knowledge.title')}</h2>
      </div>
      <div className="space-y-4">
        {items.map((item) => (
          <div key={item.id} className="border-b border-slate-200 dark:border-slate-700 pb-4 last:border-b-0" data-testid="fact">
            <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-200">{item.heading}</h3>
            <p className="text-slate-600 dark:text-slate-300 mt-1">{item.text}</p>
            <ItemActions item={item} />
          </div>
        ))}
      </div>
    </section>
  );
};

export default KnowledgeCard;
