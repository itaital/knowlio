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
