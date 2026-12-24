// Extracts sourced, short, self-contained English quotes from English Wikiquote wikitext.
// Pure functions only (no network), used by scripts/buildQuoteBank.mjs and its tests.
import { normalizeKey } from './content.mjs';

export const MAX_QUOTE_CHARS = 200;
export const MIN_QUOTE_CHARS = 25;
export const MIN_QUOTE_WORDS = 5;

// Level-2 sections that hold sourced quotes. Wikiquote uses "Quotes" (older pages: "Sourced"); some pages
// say "Quotes of X", "X Quotes" or "General". Quotes about the person are excluded below.
const isSourcedRoot = (title) =>
  !isExcludedHeading(title) && (/^(quotes|quotations|sourced|general)\b/i.test(title) || /\b(quotes|quotations)$/i.test(title));
// Any heading on the path that matches these excludes everything below it.
const EXCLUDED_HEADING = /attributed|unsourced|disputed|apocryph|unverified|dubious|doubtful|spurious|\babout\b|regarding|wrongly/i;
const EXCLUDED_HEADING_EXACT = /^(see also|external links|references|notes|sources|further reading|bibliography|criticism|footnotes)$/i;
const isExcludedHeading = (title) => EXCLUDED_HEADING.test(title) || EXCLUDED_HEADING_EXACT.test(title);
// A sub-line that casts doubt on the quote excludes the whole entry.
const DOUBT_NOTE =
  /misattribut|attributed|disputed|apocryph|unverified|unsourced|paraphras|not been found|cannot be found|could not be found|no source|wrongly|falsely|erroneous|doubtful|dubious|spurious|actually (said|written) by/i;
// Sub-lines that are not the citation (variants, notes, originals).
const NOT_A_CITATION = /^(variant|variation|alternat|another|other translation|original|translation|translated|literally|full quote|context|note|see also|cf\.|compare|also|reported|paraphrase)/i;
const CITATION_HINT =
  /\d|letter|speech|interview|lecture|address|essay|chapter|act\b|scene|line\b|poem|diary|journal|notebook|preface|introduction|quoted|published|magazine|newspaper|broadcast|article|conversation|autobiograph|book|novel|play\b|story|memoir|sermon|remarks|statement|ch\.|p\.|pp\./i;
const GENERIC_HEADING = /^(quotes|sourced|general|miscellaneous|misc|other|others|various|selected|uncategorized|undated|\d{3,4}s?|\d{3,4}\s*[-–]\s*\d{2,4}|(early|later|late) (life|years|works)|quotes (of|by|from) .*|.* quotes)$/i;

const EN_MARKERS = new Set(
  (
    'the and of to is that it you he she we they are was be not have with for his her but what who which this all one can ' +
    'will my your our their there from by as at or an if no so do more than when how been were has had would should could ' +
    'its me him them us only into about out up those these every man men life nothing never always must may own every ' +
    'world time people love good great things thing know make way being any most other some such very much'
  ).split(' '),
);
const NON_LATIN_SCRIPT = /[\u0370-\u03ff\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0900-\u097f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/;

// Topics kept out of an all-ages daily page (also checked again by the AI review).
const SENSITIVE =
  /\b(god|gods|goddess|lord|jesus|christ|christian|christians|christianity|church|bible|scripture|allah|islam|muslim|muslims|jew|jews|jewish|judaism|religion|religions|religious|pray|prayer|prayers|heaven|hell|devil|satan|sin|sins|sinner|kill|kills|killed|killing|killer|murder|murderer|blood|bloody|war|wars|warfare|weapon|weapons|gun|guns|bomb|bombs|army|soldier|soldiers|slaughter|sex|sexual|naked|nude|drunk|drunken|beer|wine|whisky|whiskey|liquor|alcohol|drug|drugs|suicide|rape|slave|slaves|slavery|negro|negroes|nazi|nazis|fascism|fascist|communism|communist|socialism|socialist|capitalism|capitalist|democrat|democrats|republican|republicans|abortion|damn|damned|shit|fuck|bastard|bitch|whore)\b/i;

const ENTITIES = {
  nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', mdash: '—', ndash: '–', hellip: '…',
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', thinsp: ' ', ensp: ' ', emsp: ' ',
};

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

function templateParams(body) {
  const parts = body.split('|').map((part) => part.trim());
  const name = parts.shift().toLowerCase();
  const positional = [];
  const named = {};
  for (const part of parts) {
    const match = /^([a-z0-9_-]+)\s*=\s*([\s\S]*)$/i.exec(part);
    if (match) named[match[1].toLowerCase()] = match[2].trim();
    else positional.push(part);
  }
  return { name, positional, named };
}

function renderTemplate(body) {
  const { name, positional, named } = templateParams(body);
  if (['w', 'wikipedia', 'wp'].includes(name)) return positional[1] ?? positional[0] ?? '';
  if (['lang', 'lang-x', 'transl'].includes(name)) return positional.at(-1) ?? '';
  if (['nowrap', 'nobr', 'small', 'smallcaps', 'sc', 'sic', 'em', 'strong', 'i', 'quote', 'centered'].includes(name)) {
    return positional[0] ?? named.text ?? '';
  }
  if (name === "'") return "'";
  if (name === 'ndash') return '–';
  if (name === 'mdash') return '—';
  if (name.startsWith('cite') || name === 'citation') {
    const year = named.year ?? named.date ?? '';
    const page = named.page ?? named.pages ?? '';
    const title = named.title ?? named.work ?? named.journal ?? named.newspaper ?? '';
    if (!title) return '';
    return `${title}${year ? ` (${year})` : ''}${page ? `, p. ${page}` : ''}`;
  }
  return '';
}

// Converts a fragment of wikitext to plain text. Returns null when the fragment cannot be a single
// plain-text line (line breaks, poems, tables).
export function cleanWikitext(raw) {
  let text = String(raw ?? '');
  if (/<br\s*\/?>|<poem|<\/poem>|\{\|/i.test(text)) return null;
  text = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '');

  for (let guard = 0; guard < 20 && /\{\{[^{}]*\}\}/.test(text); guard += 1) {
    text = text.replace(/\{\{([^{}]*)\}\}/g, (_, body) => renderTemplate(body));
  }
  for (let guard = 0; guard < 20 && /\[\[[^[\]]*\]\]/.test(text); guard += 1) {
    text = text.replace(/\[\[([^[\]]*)\]\]/g, (_, body) => {
      if (/^\s*(file|image|category|media):/i.test(body)) return '';
      const parts = body.split('|');
      const label = parts.length > 1 ? parts.at(-1) : parts[0].replace(/^:?(w|wikipedia|s|wikisource|wikt|wiktionary|en):/i, '').replace(/#.*$/, '');
      return label;
    });
  }
  text = text
    .replace(/\[(?:https?:)?\/\/[^\s\]]+\s+([^\]]+)\]/g, '$1')
    .replace(/\[(?:https?:)?\/\/[^\]]+\]/g, '')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(text) {
  return text.toLowerCase().match(/[a-z']+/g) ?? [];
}

export function looksEnglish(text) {
  if (!text || NON_LATIN_SCRIPT.test(text)) return false;
  const tokens = words(text);
  if (tokens.length === 0) return false;
  const markers = tokens.filter((token) => EN_MARKERS.has(token)).length;
  return markers >= Math.min(2, tokens.length) && markers / tokens.length >= 0.15;
}

function stripWrappingQuotes(text) {
  let result = text.trim();
  for (let guard = 0; guard < 3; guard += 1) {
    const match = /^["«](.*)["»]$/.exec(result);
    if (!match || /["«»]/.test(match[1])) break;
    result = match[1].trim();
  }
  return result;
}

// Returns the reason a quote text is not acceptable, or null when it is fine.
export function rejectReason(text) {
  if (!text) return 'empty';
  if (text.length > MAX_QUOTE_CHARS) return 'too long';
  if (text.length < MIN_QUOTE_CHARS || text.split(/\s+/).length < MIN_QUOTE_WORDS) return 'too short';
  if (!looksEnglish(text)) return 'not English';
  if (/\.\.\.|…/.test(text)) return 'elided';
  if (/[[\]{}<>|=_*#]|https?:/.test(text)) return 'markup or editorial brackets';
  if (/\s[-–—]\s|--/.test(text)) return 'spaced dash (clashes with "Quote - Author")';
  if (/\s\/\s/.test(text)) return 'verse line breaks';
  if (!/^["'(]?[A-Z0-9]/.test(text)) return 'does not start a sentence';
  if (!/[.!?]["')]?$/.test(text)) return 'does not end a sentence';
  if (/^(and|but|or|so|then|because|which|that is|this|these|those|such|thus|hence|therefore|yes|no,|oh|ah|here)\b/i.test(text)) {
    return 'depends on context';
  }
  if (/^[A-Z][\w .']{0,30}:\s/.test(text) || /\b(Q|A):\s/.test(text)) return 'dialogue or interview format';
  if ((text.match(/"/g) ?? []).length % 2 === 1) return 'unbalanced quotation marks';
  if ((text.match(/\(/g) ?? []).length !== (text.match(/\)/g) ?? []).length) return 'unbalanced parentheses';
  if (SENSITIVE.test(text)) return 'sensitive topic';
  return null;
}

function parseHeading(line) {
  const match = /^(={2,6})\s*(.+?)\s*\1\s*$/.exec(line);
  return match ? { level: match[1].length, title: cleanWikitext(match[2]) ?? '' } : null;
}

function parseBullet(line) {
  const match = /^([*#:]+)\s*(.*)$/.exec(line);
  if (!match) return null;
  const depth = match[1].replace(/:$/, '').length || 2;
  return { depth: match[1].startsWith(':') ? Math.max(2, depth) : depth, raw: match[2] };
}

// Groups a section's lines into entries: a top-level "*" line plus its nested sub-lines.
function collectEntries(lines) {
  const entries = [];
  let current = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    const bullet = parseBullet(line);
    if (!bullet) {
      current = null;
      continue;
    }
    if (bullet.depth === 1 && line.startsWith('*')) {
      current = { top: bullet.raw, children: [] };
      entries.push(current);
    } else if (current) {
      current.children.push(bullet);
    }
  }
  return entries;
}

function isOriginalLanguage(text) {
  return !looksEnglish(text) && text.split(/\s+/).length > 3 && !/\d/.test(text);
}

function citationFrom(children) {
  for (const child of children) {
    const text = cleanWikitext(child.raw);
    if (!text || NOT_A_CITATION.test(text) || isOriginalLanguage(text)) continue;
    if (/\{\{|\}\}|\[|\]/.test(text)) return null;
    if (looksEnglish(text) && !CITATION_HINT.test(text)) return null;
    return text.length <= 400 && CITATION_HINT.test(text) ? text : null;
  }
  return null;
}

// Wikiquote bolds the best-known quotes (or their best-known part).
const isHighlighted = (raw) => /'''/.test(raw);

// Turns one entry into { text, citation, highlighted } or a rejection reason.
function readEntry(entry) {
  const allRaw = [entry.top, ...entry.children.map((child) => child.raw)].join('\n');
  if (entry.children.some((child) => DOUBT_NOTE.test(cleanWikitext(child.raw) ?? child.raw))) {
    return { reason: 'marked as doubtful' };
  }
  const top = cleanWikitext(entry.top);
  if (top === null) return { reason: 'multi-line' };
  if (/<poem/i.test(allRaw)) return { reason: 'multi-line' };

  if (looksEnglish(top)) {
    return { text: stripWrappingQuotes(top), citation: citationFrom(entry.children), highlighted: isHighlighted(entry.top) };
  }

  // Original-language line first, English translation as the first English sub-line.
  const index = entry.children.findIndex((child) => {
    const text = cleanWikitext(child.raw);
    return child.depth === 2 && text && looksEnglish(text) && !NOT_A_CITATION.test(text);
  });
  if (index === -1) return { reason: 'no English text' };
  const translation = cleanWikitext(entry.children[index].raw);
  const rest = entry.children.slice(index + 1);
  const nested = [];
  for (const child of rest) {
    if (child.depth <= 2) break;
    nested.push(child);
  }
  const citation = citationFrom(nested) ?? citationFrom(rest.filter((child) => child.depth === 2));
  return { text: stripWrappingQuotes(translation), citation, highlighted: isHighlighted(entry.children[index].raw) };
}

function workTrail(headings) {
  return headings
    .slice(1)
    .map((heading) => heading.title)
    .filter((title) => title && !GENERIC_HEADING.test(title));
}

function joinSource(trail, citation) {
  const context = trail.join(', ');
  if (!citation) return context;
  if (!context || citation.toLowerCase().includes(trail.at(-1).toLowerCase())) return citation;
  return `${context}; ${citation}`;
}

// Returns { quotes: [{ text, source, score }], rejected: { reason: count } } for one Wikiquote page.
export function extractSourcedQuotes(wikitext) {
  const captions = imageCaptions(wikitext);
  const lines = String(wikitext ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/);
  const sections = [];
  let stack = [];
  let current = null;

  for (const line of lines) {
    const heading = parseHeading(line);
    if (heading) {
      stack = stack.filter((item) => item.level < heading.level);
      stack.push(heading);
      const root = stack[0];
      const allowed =
        root.level === 2 && isSourcedRoot(root.title) && !stack.slice(1).some((item) => isExcludedHeading(item.title));
      current = allowed ? { headings: [...stack], lines: [] } : null;
      if (current) sections.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }

  const quotes = [];
  const rejected = {};
  const reject = (reason) => {
    rejected[reason] = (rejected[reason] ?? 0) + 1;
  };

  for (const section of sections) {
    const trail = workTrail(section.headings);
    for (const entry of collectEntries(section.lines)) {
      const read = readEntry(entry);
      if (read.reason) {
        reject(read.reason);
        continue;
      }
      if (!read.citation && trail.length === 0) {
        reject('no citation');
        continue;
      }
      const reason = rejectReason(read.text);
      if (reason) {
        reject(reason);
        continue;
      }
      quotes.push({
        text: read.text,
        source: joinSource(trail, read.citation),
        score: qualityScore(read.text, {
          highlighted: read.highlighted,
          inCaption: captions.some((caption) => caption.includes(normalizeKey(read.text)) || normalizeKey(read.text).includes(caption)),
        }),
      });
    }
  }
  return { quotes, rejected };
}

// Captions of [[File:...|caption]] images. Wikiquote illustrates a page with its best-known quotes.
export function imageCaptions(wikitext) {
  const text = String(wikitext ?? '');
  const captions = [];
  const start = /\[\[(?:file|image):/gi;
  let match;
  while ((match = start.exec(text))) {
    let depth = 0;
    let end = match.index;
    for (; end < text.length - 1; end += 1) {
      if (text.startsWith('[[', end)) {
        depth += 1;
        end += 1;
      } else if (text.startsWith(']]', end)) {
        depth -= 1;
        end += 1;
        if (depth === 0) break;
      }
    }
    const inner = text.slice(match.index + 2, end - 1);
    const parts = [];
    let level = 0;
    let last = 0;
    for (let i = 0; i < inner.length; i += 1) {
      const pair = inner.slice(i, i + 2);
      if (pair === '[[' || pair === '{{') {
        level += 1;
        i += 1;
      } else if (pair === ']]' || pair === '}}') {
        level -= 1;
        i += 1;
      } else if (inner[i] === '|' && level === 0) {
        parts.push(inner.slice(last, i));
        last = i + 1;
      }
    }
    parts.push(inner.slice(last));
    const caption = cleanWikitext(parts.at(-1));
    if (caption && caption.length >= MIN_QUOTE_CHARS) captions.push(normalizeKey(caption));
    start.lastIndex = Math.max(start.lastIndex, end);
  }
  return captions;
}

const WISDOM =
  /\b(life|live|love|learn|learning|knowledge|truth|wisdom|wise|happiness|happy|courage|mind|heart|world|future|imagination|kind|kindness|friend|friends|friendship|hope|dream|dreams|curiosity|curious|education|science|art|beauty|beautiful|nature|time|success|failure|mistake|mistakes|patience|freedom|peace|joy|character|honest|honesty|change|work|book|books|read|reading|think|thought|idea|ideas|question|questions|wonder)\b/i;

// Higher is better. Favors quotes Wikiquote itself marks as notable (bold text, image captions),
// short general statements, and penalizes narrative fragments that need their original context.
export function qualityScore(text, { highlighted = false, inCaption = false } = {}) {
  let score = 0;
  if (highlighted) score += 3;
  if (inCaption) score += 3;
  if (WISDOM.test(text)) score += 1;
  if (/\b(is|are)\b/i.test(text)) score += 1;
  if (text.length <= 140) score += 1;
  const names = text.match(/(?<![.!?:;"]\s)(?<!^)\b[A-Z][a-z]+\b/g) ?? [];
  score -= Math.min(names.length, 3);
  if (/^(he|she|they|it|you|i)\b[^.!?]*\b(was|were|had|did)\b/i.test(text)) score -= 1;
  if (text.includes('!')) score -= 1;
  return score;
}

export function wikiquoteUrl(title) {
  return `https://en.wikiquote.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2C/g, ',')}`;
}
