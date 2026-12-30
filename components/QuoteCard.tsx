import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { type ContentItem, quoted } from '../services/contentItems';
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
      .map((item) => `${quoted(item.text, item.language)}\n– ${item.author || t('quotes.unknownAuthor')}`)
      .join('\n\n');
    const outcome = await shareText(t('quotes.shareTitle'), text);
    if (outcome === 'copied') showToast(t('quotes.copied'));
    else if (outcome === 'failed') showToast(t('quotes.shareFailed'));
  };

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-3xl shadow-lg break-words p-6 md:p-8">
      {/* The share button never wraps under the title: the title wraps instead, and below 360px the button shows only its icon. */}
      <div className="flex justify-between items-center gap-3 mb-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="w-12 h-12 shrink-0 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center">
            <Icon name="quote" className="w-6 h-6 text-indigo-500 dark:text-indigo-400" />
          </div>
          <h2 className="min-w-0 text-xl font-bold text-slate-800 dark:text-slate-100">{t('quotes.title')}</h2>
        </div>
        <button
          type="button"
          onClick={handleShare}
          aria-label={t('quotes.shareAll')}
          title={t('quotes.shareAll')}
          className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 px-3 rounded-full text-sm font-medium whitespace-nowrap text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
        >
          <Icon name="share" className="w-4 h-4 shrink-0" />
          <span className="hidden min-[360px]:inline">{t('quotes.share')}</span>
        </button>
      </div>
      <div className="space-y-6">
        {items.map((item) => (
          <div key={item.id} className="border-s-4 border-indigo-200 dark:border-indigo-800 ps-4" data-testid="quote">
            <p className="text-read-lg md:text-read-xl text-slate-600 dark:text-slate-300 italic rtl:not-italic">{quoted(item.text, item.language)}</p>
            {item.author && (
              <p className="text-end text-read-sm font-medium text-slate-600 dark:text-slate-400 mt-2">– {item.author}</p>
            )}
            <ItemActions item={item} />
          </div>
        ))}
      </div>
    </section>
  );
};

export default QuoteCard;
