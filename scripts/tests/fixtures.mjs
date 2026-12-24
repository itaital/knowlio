import crypto from 'node:crypto';
// Synthetic content for tests. Clearly fake on purpose; never ships to the site.

function padWords(prefix, total, filler) {
  const words = prefix.split(' ');
  while (words.length < total) words.push(filler[words.length % filler.length]);
  return words.join(' ');
}

const EN_FILLER = ['placeholder', 'text', 'that', 'only', 'exists', 'to', 'exercise', 'layout', 'and', 'validation', 'rules'];
const HE_FILLER = ['טקסט', 'דמה', 'שנועד', 'רק', 'לבדיקת', 'הפריסה', 'וכללי', 'האימות', 'בלבד'];

export function makeLanguage(lang, seed) {
  const he = lang === 'he';
  const filler = he ? HE_FILLER : EN_FILLER;
  const author = (i) => (he ? `מחבר בדיקה ${seed}${i}` : `Test Author ${seed}-${i}`);

  return {
    quoteOfTheDay: [1, 2, 3].map(
      (i) => `${he ? 'ציטוט בדיקה' : 'Synthetic quote'} ${seed}-${i} for testing - ${author(i)}`,
    ),
    whoWereThey: [1, 2, 3].map((i) => ({
      name: author(i),
      bio: padWords(`${he ? 'דמות בדיקה' : 'Synthetic person'} ${seed}-${i}`, 20, filler),
    })),
    interestingKnowledge: [1, 2, 3, 4, 5].map((i) => ({
      title: `${he ? 'עובדת בדיקה' : 'Sample fact'} ${seed}-${i}`,
      text: padWords(`${he ? 'עובדה' : 'Fact'} ${seed}-${i}`, 45, filler),
    })),
  };
}

export function makeBundle(date, seed = date.replaceAll('-', '')) {
  return { date, languages: { en: makeLanguage('en', seed), he: makeLanguage('he', seed) } };
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// --- contentVersion 2 helpers -------------------------------------------------------------------

const SYLLABLES = ['ka', 'lo', 'mi', 'ten', 'ru', 'vas', 'pel', 'dor', 'fin', 'gu', 'zar', 'bel', 'nox', 'tri', 'sem', 'hap'];
const HE_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת';

// Distinct pseudo-words per seed, so facts of different days are never near duplicates of each other.
function uniqueWords(seed, count, hebrew = false) {
  const words = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = crypto.createHash('sha1').update(`${seed}:${i}`).digest();
    words.push(
      hebrew
        ? Array.from({ length: 4 }, (_, j) => HE_LETTERS[bytes[j] % HE_LETTERS.length]).join('')
        : Array.from({ length: 4 }, (_, j) => SYLLABLES[bytes[j] % SYLLABLES.length]).join(''),
    );
  }
  return words.join(' ');
}

const heName = (author) => `שם ${uniqueWords(author, 2, true)}`;

// What a well-behaved model returns for a generateDay request.
export function fakeAnswer({ date, quotes, categories }) {
  const facts = (hebrew) =>
    categories.map((category, i) => ({
      title: hebrew ? `עובדה ${uniqueWords(`${date}${i}t`, 3, true)}` : `Fact ${uniqueWords(`${date}${i}t`, 3)}`,
      text: hebrew ? `עובדה ${uniqueWords(`${date}${i}x`, 44, true)}` : `About ${category} ${uniqueWords(`${date}${i}x`, 43)}`,
    }));
  return {
    languages: {
      en: {
        quoteOfTheDay: quotes.map((quote) => `${quote.text} - ${quote.author}`),
        whoWereThey: quotes.map((quote) => ({ name: quote.author, bio: `${quote.author} ${uniqueWords(quote.author, 20)}` })),
        interestingKnowledge: facts(false),
      },
      he: {
        quoteOfTheDay: quotes.map((quote) => `ציטוט ${uniqueWords(quote.text, 6, true)} - ${heName(quote.author)}`),
        whoWereThey: quotes.map((quote) => ({ name: heName(quote.author), bio: `ביוגרפיה ${uniqueWords(quote.author, 20, true)}` })),
        interestingKnowledge: facts(true),
      },
    },
  };
}

// A small quote bank in the real file format, with `authors` authors of `perAuthor` quotes each.
export function makeBankData({ authors = 12, perAuthor = 2, fields = ['science', 'literature', 'arts'] } = {}, quoteId) {
  const data = { authors: [], quotes: [] };
  for (let a = 0; a < authors; a += 1) {
    const name = `Bank Author ${String.fromCharCode(65 + (a % 26))}${a >= 26 ? a : ''}`;
    const url = `https://en.wikiquote.org/wiki/Bank_Author_${a}`;
    data.authors.push({ name, page: name, field: fields[a % fields.length], url, revision: 1, quotes: perAuthor });
    for (let q = 0; q < perAuthor; q += 1) {
      const text = `Sourced test quote number ${q} by author ${a} about learning.`;
      data.quotes.push({ id: quoteId(name, text), author: name, text, source: `Test book ${a} (1900), p. ${q}`, url, score: perAuthor - q });
    }
  }
  return data;
}
