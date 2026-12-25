import React, { useMemo, useState } from 'react';
import { SITE_URL } from '../config';
import { useI18n } from '../i18n/I18nProvider';
import { formatDateKey, getLocale, translate } from '../i18n/languages';
import { type ContentItem, ITEM_TYPE_LABEL_KEYS, safeSourceUrl } from '../services/contentItems';
import { toggleFavorite, useIsFavorite } from '../services/favorites';
import { buildReportUrl, reportFields } from '../services/report';
import { shareImageFile } from '../services/share';
import { createShareCard } from '../services/shareCard';
import { useStoredValue } from '../services/storage';
import { themeStore } from '../services/theme';
import { Icon } from './Icon';
import { useToast } from './Toast';

const BUTTON_CLASS =
  'inline-flex items-center justify-center p-2 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 transition-colors disabled:opacity-50';

export function shareTextFor(item: ContentItem): string {
  if (item.type === 'quote') return item.author ? `"${item.text}" - ${item.author}` : `"${item.text}"`;
  return item.heading ?? item.text;
}

function siteHost(): string {
  try {
    return new URL(SITE_URL).host;
  } catch {
    return SITE_URL;
  }
}

// Save, share as image and report a mistake for one quote, fact or person.
const ItemActions: React.FC<{ item: ContentItem }> = ({ item }) => {
  const { t } = useI18n();
  const saved = useIsFavorite(item.id);
  const theme = useStoredValue(themeStore);
  const { showToast } = useToast();
  const [sharing, setSharing] = useState(false);
  const sourceUrl = safeSourceUrl(item.source);

  // Reports are written in the item's language.
  const reportUrl = useMemo(
    () =>
      buildReportUrl(reportFields(item), (fields, pageUrl) => {
        const params = {
          date: fields.date,
          language: getLocale(item.language).nativeName,
          type: translate(item.language, ITEM_TYPE_LABEL_KEYS[item.type]),
          text: fields.text,
          pageUrl,
        };
        return {
          title: translate(item.language, 'report.issueTitle', params),
          body: translate(item.language, 'report.issueBody', params),
        };
      }),
    [item],
  );

  const share = async () => {
    setSharing(true);
    try {
      const blob = await createShareCard({
        item,
        theme,
        dir: getLocale(item.language).dir,
        labels: {
          appName: translate(item.language, 'app.name'),
          typeLabel: translate(item.language, ITEM_TYPE_LABEL_KEYS[item.type]),
          dateLabel: formatDateKey(item.language, item.date),
          siteLabel: siteHost(),
        },
      });
      const fileName = `knowlio-${item.date}-${item.type}-${item.index + 1}.png`;
      const outcome = await shareImageFile(blob, fileName, t('app.name'), `${shareTextFor(item)}\n\n${SITE_URL}/`);
      if (outcome === 'downloaded') showToast(t('share.downloaded'));
      else if (outcome === 'copied') showToast(t('share.copied'));
      else if (outcome === 'failed') showToast(t('share.failed'));
    } catch (error) {
      console.error('Sharing failed', error);
      showToast(t('share.failed'));
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1 mt-2" data-testid="item-actions">
      {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={t('quotes.sourceTitle', { source: item.source?.source || item.source?.author || 'Wikiquote' })}
          className="me-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 underline-offset-2 hover:underline"
        >
          {t('quotes.source')}
          <Icon name="open-in-new" className="w-3.5 h-3.5" />
          <span className="sr-only">{t('common.opensInNewTab')}</span>
        </a>
      )}
      <button
        type="button"
        onClick={() => toggleFavorite(item)}
        aria-pressed={saved}
        aria-label={t('item.save')}
        title={saved ? t('item.unsave') : t('item.save')}
        className={BUTTON_CLASS}
      >
        <Icon name={saved ? 'heart' : 'heart-outline'} className={`w-5 h-5 ${saved ? 'text-rose-600 dark:text-rose-400' : ''}`} />
      </button>
      <button
        type="button"
        onClick={share}
        disabled={sharing}
        aria-busy={sharing}
        aria-label={t('item.share')}
        title={t('item.share')}
        className={BUTTON_CLASS}
      >
        <Icon name="share" className="w-5 h-5" />
      </button>
      <a
        href={reportUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${t('item.report')} ${t('common.opensInNewTab')}`}
        title={t('item.report')}
        className={BUTTON_CLASS}
      >
        <Icon name="flag" className="w-5 h-5" />
      </a>
    </div>
  );
};

export default ItemActions;
