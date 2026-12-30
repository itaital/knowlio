import React from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { getLocale, isLanguageCode } from '../i18n/languages';
import { ITEM_TYPE_LABEL_KEYS, type ItemType, quoted } from '../services/contentItems';
import { type FavoriteItem, sortFavorites, useFavorites } from '../services/favorites';
import { Icon } from './Icon';
import ItemActions from './ItemActions';
import PersonBio from './PersonBio';

const TYPE_STYLE: Record<ItemType, { icon: string; color: string }> = {
  quote: { icon: 'quote', color: 'text-indigo-600 dark:text-indigo-400' },
  fact: { icon: 'lightbulb', color: 'text-amber-700 dark:text-amber-400' },
  person: { icon: 'person', color: 'text-teal-700 dark:text-teal-400' },
};

const SavedItem: React.FC<{ item: FavoriteItem }> = ({ item }) => {
  const { t } = useI18n();
  const style = TYPE_STYLE[item.type];
  return (
    <li className="bg-white dark:bg-slate-800 rounded-2xl shadow-md p-5 md:p-6" data-testid="saved-item">
      <p className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wide ${style.color}`}>
        <Icon name={style.icon} className="w-4 h-4" />
        {t(ITEM_TYPE_LABEL_KEYS[item.type])}
      </p>
      {item.type === 'quote' ? (
        <>
          <p className="mt-3 text-read-lg text-slate-600 dark:text-slate-300 italic rtl:not-italic">{quoted(item.text, item.language)}</p>
          {item.author && (
            <p className="text-end text-read-sm font-medium text-slate-600 dark:text-slate-400 mt-2">– {item.author}</p>
          )}
        </>
      ) : item.type === 'person' ? (
        <div className="mt-3">
          <PersonBio name={item.heading ?? ''} bio={item.text} />
        </div>
      ) : (
        <>
          <h4 className="mt-3 text-read-lg font-semibold text-slate-700 dark:text-slate-200">{item.heading}</h4>
          <p className="text-read-base text-slate-600 dark:text-slate-300 mt-1">{item.text}</p>
        </>
      )}
      <ItemActions item={item} />
    </li>
  );
};

const Saved: React.FC = () => {
  const { t, language, locale, setLanguage, formatDate } = useI18n();
  const favorites = sortFavorites(useFavorites());
  const visible = favorites.filter((item) => item.language === language);

  const groups: { date: string; items: FavoriteItem[] }[] = [];
  for (const item of visible) {
    const last = groups.at(-1);
    if (last?.date === item.date) last.items.push(item);
    else groups.push({ date: item.date, items: [item] });
  }

  const otherLanguages = new Map<string, number>();
  for (const item of favorites) {
    if (item.language !== language) otherLanguages.set(item.language, (otherLanguages.get(item.language) ?? 0) + 1);
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto animate-fade-in motion-reduce:animate-none" dir={locale.dir}>
      <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('saved.title')}</h2>

      {visible.length === 0 && (
        <div className="text-center text-slate-600 dark:text-slate-300 p-8 bg-white dark:bg-slate-800 rounded-lg shadow-md">
          <Icon name="heart-outline" className="w-8 h-8 mx-auto mb-3 text-rose-600 dark:text-rose-400" />
          <p className="text-read-base">{t('saved.empty')}</p>
        </div>
      )}

      {[...otherLanguages].map(([code, count]) => {
        if (!isLanguageCode(code)) return null;
        const name = getLocale(code).nativeName;
        return (
          <p
            key={code}
            className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-200 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 rounded-xl px-4 py-2"
          >
            {count === 1
              ? t('saved.otherLanguageOne', { language: name })
              : t('saved.otherLanguage', { count, language: name })}
            <button
              type="button"
              onClick={() => setLanguage(code)}
              className="inline-flex items-center min-h-11 -my-2 font-medium text-indigo-700 dark:text-indigo-300 underline underline-offset-2"
            >
              {t('saved.showOtherLanguage', { language: name })}
            </button>
          </p>
        );
      })}

      {groups.map((group) => (
        <section key={group.date} className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{formatDate(group.date)}</h3>
          <ul className="space-y-4">
            {group.items.map((item) => (
              <SavedItem key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

export default Saved;
