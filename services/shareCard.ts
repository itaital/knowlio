import { APP_ICON, ICON_PATHS } from '../components/iconPaths';
import type { ContentItem, ItemType } from './contentItems';

// A branded 4:5 image of one quote, fact or person, drawn on a canvas on the device.

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

export interface ShareCardLabels {
  appName: string;
  typeLabel: string;
  dateLabel: string;
  siteLabel: string;
}

export interface ShareCardOptions {
  item: ContentItem;
  theme: 'light' | 'dark';
  dir: 'ltr' | 'rtl';
  labels: ShareCardLabels;
}

const FONT_FAMILY =
  '"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", "Noto Sans Hebrew", Arial, sans-serif';

interface Palette {
  bgFrom: string;
  bgTo: string;
  card: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  types: Record<ItemType, { fg: string; bg: string }>;
}

// The app's Tailwind colours (slate, indigo, amber, teal).
export const PALETTES: Record<ShareCardOptions['theme'], Palette> = {
  light: {
    bgFrom: '#e0e7ff',
    bgTo: '#f8fafc',
    card: '#ffffff',
    text: '#1e293b',
    muted: '#475569',
    accent: '#4f46e5',
    border: '#e2e8f0',
    types: {
      quote: { fg: '#4338ca', bg: '#e0e7ff' },
      fact: { fg: '#b45309', bg: '#fef3c7' },
      person: { fg: '#0f766e', bg: '#ccfbf1' },
    },
  },
  dark: {
    bgFrom: '#1e1b4b',
    bgTo: '#0f172a',
    card: '#1e293b',
    text: '#f1f5f9',
    muted: '#cbd5e1',
    accent: '#a5b4fc',
    border: '#334155',
    types: {
      quote: { fg: '#c7d2fe', bg: '#312e81' },
      fact: { fg: '#fde68a', bg: '#78350f' },
      person: { fg: '#99f6e4', bg: '#134e4a' },
    },
  },
};

const TYPE_ICONS: Record<ItemType, string> = { quote: 'quote', fact: 'lightbulb', person: 'person' };

const MARGIN = 56;
const PADDING = 80;
const LEFT = MARGIN + PADDING;
const RIGHT = CARD_WIDTH - MARGIN - PADDING;
const CONTENT_WIDTH = RIGHT - LEFT;
const HEADER_TOP = MARGIN + PADDING;
const LOGO_SIZE = 64;
const FOOTER_LINE = CARD_HEIGHT - MARGIN - PADDING - 70;
const BOX_TOP = HEADER_TOP + LOGO_SIZE + 64;
const BOX_BOTTOM = FOOTER_LINE - 56;

// The app icon's square at the start of the header.
export function logoBox(dir: ShareCardOptions['dir']): { x: number; y: number; size: number } {
  return { x: dir === 'rtl' ? RIGHT - LOGO_SIZE : LEFT, y: HEADER_TOP, size: LOGO_SIZE };
}

export function font(size: number, weight = 400, style: 'normal' | 'italic' = 'normal'): string {
  return `${style} ${weight} ${size}px ${FONT_FAMILY}`;
}

export function drawIcon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, color: string) {
  const path = new Path2D(ICON_PATHS[name]);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color;
  ctx.fill(path);
  ctx.restore();
}

// The app icon tile, the same in both themes (it is the home-screen icon).
export function drawAppIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / APP_ICON.size, size / APP_ICON.size);
  roundedRect(ctx, 0, 0, APP_ICON.size, APP_ICON.size, APP_ICON.radius);
  ctx.fillStyle = APP_ICON.tile;
  ctx.fill();
  ctx.fillStyle = APP_ICON.bulb;
  ctx.fill(new Path2D(APP_ICON.bulbPath));
  ctx.fillStyle = APP_ICON.glint;
  ctx.fill(new Path2D(APP_ICON.glintPath));
  ctx.restore();
}

export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Greedy word wrap with the current ctx.font.
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface TextBlock {
  lines: string[];
  size: number;
  lineHeight: number;
  weight: number;
  style: 'normal' | 'italic';
  height: number;
}

interface FitOptions {
  max: number;
  min: number;
  weight?: number;
  style?: 'normal' | 'italic';
  lineHeight: number;
}

// The largest font size at which the text fits the box; at the minimum size extra lines are cut.
export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  { max, min, weight = 400, style = 'normal', lineHeight }: FitOptions,
): TextBlock {
  for (let size = max; size >= min; size -= 2) {
    ctx.font = font(size, weight, style);
    const lines = wrapText(ctx, text, maxWidth);
    const height = lines.length * size * lineHeight;
    if (height <= maxHeight) return { lines, size, lineHeight, weight, style, height };
  }
  ctx.font = font(min, weight, style);
  let lines = wrapText(ctx, text, maxWidth);
  const maxLines = Math.max(1, Math.floor(maxHeight / (min * lineHeight)));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last.trimEnd()}…`;
  }
  return { lines, size: min, lineHeight, weight, style, height: lines.length * min * lineHeight };
}

export function drawBlock(
  ctx: CanvasRenderingContext2D,
  block: TextBlock,
  x: number,
  top: number,
  color: string,
  align: CanvasTextAlign,
): number {
  ctx.font = font(block.size, block.weight, block.style);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  let y = top;
  for (const line of block.lines) {
    ctx.fillText(line, x, y + (block.size * (block.lineHeight - 1)) / 2);
    y += block.size * block.lineHeight;
  }
  return y;
}

// The tinted type label with its icon ("Quote"), 56px high; `xFor` places it once its width is known.
export function drawTypePill(
  ctx: CanvasRenderingContext2D,
  type: ItemType,
  label: string,
  { fg, bg }: { fg: string; bg: string },
  rtl: boolean,
  y: number,
  xFor: (width: number) => number,
): void {
  ctx.font = font(28, 700);
  const iconSize = 28;
  const width = 24 + iconSize + 12 + ctx.measureText(label).width + 24;
  const height = 56;
  const x = xFor(width);
  roundedRect(ctx, x, y, width, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  const iconX = rtl ? x + width - 24 - iconSize : x + 24;
  drawIcon(ctx, TYPE_ICONS[type], iconX, y + (height - iconSize) / 2, iconSize, fg);
  ctx.fillStyle = fg;
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rtl ? iconX - 12 : iconX + iconSize + 12, y + height / 2 + 1);
}

export function drawShareCard(ctx: CanvasRenderingContext2D, { item, theme, dir, labels }: ShareCardOptions): void {
  const palette = PALETTES[theme];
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

  // Header: logo and name at the start, the item type at the end.
  const logo = logoBox(dir);
  drawAppIcon(ctx, logo.x, logo.y, logo.size);
  ctx.font = font(48, 700);
  ctx.fillStyle = palette.text;
  ctx.textAlign = startAlign;
  ctx.textBaseline = 'middle';
  ctx.fillText(labels.appName, rtl ? RIGHT - LOGO_SIZE - 20 : LEFT + LOGO_SIZE + 20, HEADER_TOP + LOGO_SIZE / 2 + 2);

  drawTypePill(ctx, item.type, labels.typeLabel, palette.types[item.type], rtl, HEADER_TOP + (LOGO_SIZE - 56) / 2, (width) =>
    rtl ? LEFT : RIGHT - width,
  );

  // Content, centred vertically in the box.
  const boxHeight = BOX_BOTTOM - BOX_TOP;
  if (item.type === 'quote') {
    const markSize = 72;
    const author = item.author ? `— ${item.author}` : '';
    const authorHeight = author ? 32 + 52 : 0;
    const quote = fitText(ctx, item.text, CONTENT_WIDTH, boxHeight - markSize - 32 - authorHeight, {
      max: 64,
      min: 30,
      weight: 500,
      // Hebrew has no true italics; slanted Hebrew is hard to read.
      style: rtl ? 'normal' : 'italic',
      lineHeight: 1.35,
    });
    const total = markSize + 32 + quote.height + authorHeight;
    let y = BOX_TOP + (boxHeight - total) / 2;
    ctx.save();
    if (rtl) {
      // Mirror the quote mark for right-to-left text.
      ctx.translate(RIGHT * 2 - markSize, 0);
      ctx.scale(-1, 1);
    }
    drawIcon(ctx, 'quote', rtl ? RIGHT - markSize : LEFT, y, markSize, palette.accent);
    ctx.restore();
    y += markSize + 32;
    y = drawBlock(ctx, quote, startX, y, palette.text, startAlign);
    if (author) {
      const authorBlock = fitText(ctx, author, CONTENT_WIDTH, 52, { max: 38, min: 26, weight: 700, lineHeight: 1.3 });
      drawBlock(ctx, authorBlock, endX, y + 32, palette.accent, endAlign);
    }
  } else {
    const heading = fitText(ctx, item.heading ?? '', CONTENT_WIDTH, 240, {
      max: 60,
      min: 38,
      weight: 700,
      lineHeight: 1.2,
    });
    const gap = heading.lines.length ? 32 : 0;
    const body = fitText(ctx, item.text, CONTENT_WIDTH, boxHeight - heading.height - gap, {
      max: 46,
      min: 26,
      lineHeight: 1.45,
    });
    let y = BOX_TOP + (boxHeight - (heading.height + gap + body.height)) / 2;
    y = drawBlock(ctx, heading, startX, y, palette.text, startAlign);
    drawBlock(ctx, body, startX, y + gap, palette.muted, startAlign);
  }

  // Footer: date at the start, site address at the end.
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LEFT, FOOTER_LINE);
  ctx.lineTo(RIGHT, FOOTER_LINE);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.font = font(30, 500);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = startAlign;
  ctx.fillText(labels.dateLabel, startX, FOOTER_LINE + 56);
  ctx.font = font(30, 700);
  ctx.fillStyle = palette.accent;
  ctx.textAlign = endAlign;
  ctx.direction = 'ltr';
  ctx.fillText(labels.siteLabel, endX, FOOTER_LINE + 56);
  ctx.direction = dir;
}

export async function createShareCard(options: ShareCardOptions): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  if (document.fonts?.ready) await document.fonts.ready;
  drawShareCard(ctx, options);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png');
  });
}
