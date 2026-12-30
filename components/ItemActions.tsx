import React, { useMemo, useRef, useState } from 'react';
import { SITE_URL } from '../config';
import { useI18n } from '../i18n/I18nProvider';
import { formatDateKey, getLocale, translate } from '../i18n/languages';
import { type ContentItem, ITEM_TYPE_LABEL_KEYS, quoted, safeSourceUrl } from '../services/contentItems';
import { favoritesStore, restoreFavorite, saveHintStore, toggleFavorite, useIsFavorite } from '../services/favorites';
import { buildReportUrl, reportFields } from '../services/report';
import { shareImageFile } from '../services/share';
import { createShareCard } from '../services/shareCard';
import { useStoredValue } from '../services/storage';
import { themeStore } from '../services/theme';
import { Icon } from './Icon';
import MoreMenu from './MoreMenu';
import { useToast } from './Toast';

const BUTTON_CLASS =
  'inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 transition-colors disabled:opacity-50';

export function shareTextFor(item: ContentItem): string {
  if (item.type === 'quote') return item.author ? `${quoted(item.text, item.language)} - ${item.author}` : quoted(item.text, item.language);
  return item.heading ?? item.text;
}

function siteHost(): string {
  try {
    return new URL(SITE_URL).host;
  } catch {
    return SITE_URL;
  }
}

// After the list re-renders, put focus back on an item's save button (a restored item has a new one).
function focusSaveButton(id: string) {
  setTimeout(() => {
    const buttons = document.querySelectorAll<HTMLButtonElement>('button[data-save-id]');
    [...buttons].find((button) => button.dataset.saveId === id)?.focus();
  }, 0);
}

// Save a quote, fact or person; share it as an image or report a mistake from the "⋯" menu.
const ItemActions: React.FC<{ item: ContentItem }> = ({ item }) => {
  const { t } = useI18n();
  const saved = useIsFavorite(item.id);
  const theme = useStoredValue(themeStore);
  const { showToast, focusAction } = useToast();
  const [sharing, setSharing] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);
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

  // Unsaving offers Undo; the very first save says where saved items are kept.
  const toggleSave = () => {
    const removed = favoritesStore.get().find((favorite) => favorite.id === item.id);
    if (toggleFavorite(item)) {
      if (!saveHintStore.get()) {
        saveHintStore.set(true);
        showToast(t('saved.firstSaveHint'));
      }
    } else if (removed) {
      showToast(t('saved.removed'), {
        label: t('saved.undo'),
        onClick: () => {
          restoreFavorite(removed);
          focusSaveButton(removed.id);
        },
      });
      // On the Saved page the item and this button go away; keep focus on Undo instead of losing it.
      setTimeout(() => {
        if (!saveRef.current?.isConnected) focusAction();
      }, 0);
    }
  };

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
    <div className="flex flex-wrap items-center justify-end gap-x-2 mt-2" data-testid="item-actions">
      {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={t('quotes.sourceTitle', { source: item.source?.source || item.source?.author || 'Wikiquote' })}
          className="me-auto inline-flex items-center gap-1 min-h-11 rounded-md px-2 text-xs font-medium whitespace-nowrap text-slate-600 dark:text-slate-300 underline-offset-2 hover:underline"
        >
          {t('quotes.source')}
          <Icon name="open-in-new" className="w-3.5 h-3.5" />
          <span className="sr-only">{t('common.opensInNewTab')}</span>
        </a>
      )}
      {/* Save stays visible; sharing and reporting are in the "⋯" menu. */}
      <div className="flex items-center gap-2">
        <button
          ref={saveRef}
          type="button"
          onClick={toggleSave}
          data-save-id={item.id}
          aria-pressed={saved}
          aria-label={t('item.save')}
          title={saved ? t('item.unsave') : t('item.save')}
          className={BUTTON_CLASS}
        >
          <Icon name={saved ? 'heart' : 'heart-outline'} className={`w-5 h-5 ${saved ? 'text-rose-600 dark:text-rose-400' : ''}`} />
        </button>
        <MoreMenu
          label={t('item.more')}
          busy={sharing}
          buttonClassName={BUTTON_CLASS}
          actions={[
            { kind: 'button', label: t('item.share'), icon: 'share', onSelect: share, disabled: sharing },
            { kind: 'link', label: t('item.report'), icon: 'flag', href: reportUrl, newTabLabel: t('common.opensInNewTab') },
          ]}
        />
      </div>
    </div>
  );
};

export default ItemActions;
