import { formatDateKey, formatHebrewCalendarDate, getLocale, translate, type LanguageCode } from '../i18n/translate';
import type { LanguageContent } from '../types';
import { ITEM_TYPE_LABEL_KEYS, factItems, quoteItems } from './contentItems';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  PALETTES,
  drawAppIcon,
  drawBlock,
  drawTypePill,
  fitText,
  font,
  roundedRect,
} from './shareCard';

// The daily image for the WhatsApp/Telegram channels: the day's first quote and first fact, in the
// share card's style. Drawn in a headless browser by scripts/renderShareImages.mjs.

export interface DailyCardOptions {
  date: string;
  language: LanguageCode;
  content: LanguageContent;
  // The app's address without "https://".
  siteLabel: string;
  theme?: 'light' | 'dark';
}

const TAGLINES: Record<LanguageCode, string> = {
  en: 'Three short cards every day',
  he: 'שלושה כרטיסים קצרים בכל יום',
};

const MARGIN = 48;
const PADDING = 68;
const LEFT = MARGIN + PADDING;
const RIGHT = CARD_WIDTH - MARGIN - PADDING;
const WIDTH = RIGHT - LEFT;
const HEADER_TOP = MARGIN + 60;
const LOGO_SIZE = 72;
const BODY_TOP = HEADER_TOP + LOGO_SIZE + 44;
const FOOTER_LINE = CARD_HEIGHT - MARGIN - 164;
const BODY_BOTTOM = FOOTER_LINE - 36;
const PILL_HEIGHT = 56;

// Kept empty at the end of the footer for a Google Play badge (mirrored in Hebrew).
export const BADGE_SLOT = { width: 260, height: 80 };

export function drawDailyCard(ctx: CanvasRenderingContext2D, options: DailyCardOptions): void {
  const { date, language, content, siteLabel, theme = 'light' } = options;
  const quote = quoteItems(content, date, language)[0];
  const fact = factItems(content, date, language)[0];
  if (!quote || !fact) throw new Error(`No quote or fact for ${date} (${language})`);

  const palette = PALETTES[theme];
  const { dir } = getLocale(language);
  const rtl = dir === 'rtl';
  const startX = rtl ? RIGHT : LEFT;
  const endX = rtl ? LEFT : RIGHT;
  const startAlign: CanvasTextAlign = rtl ? 'right' : 'left';
  const endAlign: CanvasTextAlign = rtl ? 'left' : 'right';
  ctx.direction = dir;

  const background = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  background.addColorStop(0, palette.bgFrom);
  background.addColorStop(1, palette.bgTo);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.save();
  ctx.shadowColor = theme === 'dark' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 16;
  roundedRect(ctx, MARGIN, MARGIN, CARD_WIDTH - 2 * MARGIN, CARD_HEIGHT - 2 * MARGIN, 56);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.restore();

  // Header: logo and name at the start, the date (and in Hebrew the Hebrew date) at the end.
  drawAppIcon(ctx, rtl ? RIGHT - LOGO_SIZE : LEFT, HEADER_TOP, LOGO_SIZE);
  ctx.textBaseline = 'middle';
  ctx.textAlign = startAlign;
  ctx.font = font(52, 700);
  ctx.fillStyle = palette.text;
  ctx.fillText(translate(language, 'app.name'), rtl ? RIGHT - LOGO_SIZE - 22 : LEFT + LOGO_SIZE + 22, HEADER_TOP + LOGO_SIZE / 2 + 2);
  const hebrewDate = language === 'he' ? formatHebrewCalendarDate(date) : '';
  const dateLines = [formatDateKey(language, date), hebrewDate].filter(Boolean);
  ctx.textAlign = endAlign;
  ctx.fillStyle = palette.muted;
  dateLines.forEach((line, i) => {
    ctx.font = font(i === 0 ? 30 : 26, i === 0 ? 600 : 400);
    ctx.fillText(line, endX, HEADER_TOP + LOGO_SIZE / 2 + (i - (dateLines.length - 1) / 2) * 36);
  });

  // Quote, then fact, sized to share the space between header and footer.
  const author = quote.author ? `— ${quote.author}` : '';
  const authorHeight = author ? 20 + 48 : 0;
  const quoteText = fitText(ctx, quote.text, WIDTH, 300 - authorHeight, {
    max: 48,
    min: 28,
    weight: 500,
    // Hebrew has no true italics; slanted Hebrew is hard to read.
    style: rtl ? 'normal' : 'italic',
    lineHeight: 1.35,
  });
  const quoteHeight = PILL_HEIGHT + 24 + quoteText.height + authorHeight;
  const gap = 36;
  const dividerHeight = 2 * gap;
  const factRoom = BODY_BOTTOM - BODY_TOP - quoteHeight - dividerHeight - PILL_HEIGHT - 24;
  const heading = fitText(ctx, fact.heading ?? '', WIDTH, 120, { max: 42, min: 30, weight: 700, lineHeight: 1.25 });
  const body = fitText(ctx, fact.text, WIDTH, factRoom - heading.height - 16, { max: 36, min: 24, lineHeight: 1.45 });
  const factHeight = PILL_HEIGHT + 24 + heading.height + 16 + body.height;

  const total = quoteHeight + dividerHeight + factHeight;
  let y = BODY_TOP + Math.max(0, (BODY_BOTTOM - BODY_TOP - total) / 2);
  const pillAtStart = (width: number) => (rtl ? RIGHT - width : LEFT);

  drawTypePill(ctx, 'quote', translate(language, ITEM_TYPE_LABEL_KEYS.quote), palette.types.quote, rtl, y, pillAtStart);
  y += PILL_HEIGHT + 24;
  y = drawBlock(ctx, quoteText, startX, y, palette.text, startAlign);
  if (author) {
    const authorBlock = fitText(ctx, author, WIDTH, 48, { max: 34, min: 24, weight: 700, lineHeight: 1.3 });
    drawBlock(ctx, authorBlock, endX, y + 20, palette.accent, endAlign);
    y += authorHeight;
  }

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LEFT, y + gap);
  ctx.lineTo(RIGHT, y + gap);
  ctx.stroke();
  y += dividerHeight;

  drawTypePill(ctx, 'fact', translate(language, ITEM_TYPE_LABEL_KEYS.fact), palette.types.fact, rtl, y, pillAtStart);
  y += PILL_HEIGHT + 24;
  y = drawBlock(ctx, heading, startX, y, palette.text, startAlign);
  drawBlock(ctx, body, startX, y + 16, palette.muted, startAlign);

  // Footer: tagline and address at the start; the end stays free for the badge.
  ctx.beginPath();
  ctx.moveTo(LEFT, FOOTER_LINE);
  ctx.lineTo(RIGHT, FOOTER_LINE);
  ctx.stroke();
  const footerWidth = WIDTH - BADGE_SLOT.width - 24;
  const tagline = fitText(ctx, TAGLINES[language], footerWidth, 40, { max: 28, min: 20, lineHeight: 1.3 });
  drawBlock(ctx, tagline, startX, FOOTER_LINE + 30, palette.muted, startAlign);
  // The address is left-to-right in both languages.
  ctx.direction = 'ltr';
  const address = fitText(ctx, siteLabel, footerWidth, 46, { max: 34, min: 20, weight: 700, lineHeight: 1.3 });
  drawBlock(ctx, address, startX, FOOTER_LINE + 76, palette.accent, startAlign);
  ctx.direction = dir;
}

// The card as a PNG data URL (called from the renderer's headless page).
export async function createDailyCardDataUrl(options: DailyCardOptions): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  if (document.fonts?.ready) await document.fonts.ready;
  drawDailyCard(ctx, options);
  return canvas.toDataURL('image/png');
}
