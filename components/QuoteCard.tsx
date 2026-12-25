import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { ContentItem } from '../services/contentItems';
import { shareText } from '../services/share';
import { Icon } from './Icon';
import ItemActions from './ItemActions';
import { useToast } from './Toast';

interface QuoteCardProps {
  items: ContentItem[];
}

const QuoteCard: React.FC<QuoteCardProps> = ({ items }) => {
  const { t } = useI18n();
  const { showToast } = useToast();

  const handleShare = async () => {
    if (items.length === 0) return;
    const text = items
      .map((item) => `"${item.text}"\n– ${item.author || t('quotes.unknownAuthor')}`)
      .join('\n\n');
    const outcome = await shareText(t('quotes.shareTitle'), text);
    if (outcome === 'copied') showToast(t('quotes.copied'));
  };

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-3xl shadow-lg overflow-hidden p-6 md:p-8 transition-shadow hover:shadow-xl">
      <div className="flex justify-between items-start mb-4">
        <div className="flex items-center space-x-3 rtl:space-x-reverse">
          <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center">
            <Icon name="quote" className="w-6 h-6 text-indigo-500 dark:text-indigo-400" />
          </div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('quotes.title')}</h2>
        </div>
        <button
          onClick={handleShare}
          className="p-2 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          aria-label={t('quotes.share')}
          title={t('quotes.share')}
        >
          <Icon name="share" className="w-5 h-5" />
        </button>
      </div>
      <div className="space-y-6">
        {items.map((item) => (
          <div key={item.id} className="border-s-4 border-indigo-200 dark:border-indigo-800 ps-4" data-testid="quote">
            <p className="text-lg md:text-xl text-slate-600 dark:text-slate-300 italic">"{item.text}"</p>
            {item.author && (
              <p className="text-end text-sm font-medium text-indigo-600 dark:text-indigo-400 mt-2">– {item.author}</p>
            )}
            <ItemActions item={item} />
          </div>
        ))}
      </div>
    </section>
  );
};

export default QuoteCard;
