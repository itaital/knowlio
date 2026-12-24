import type { WhoPerson } from './types';

export enum Language {
    ENGLISH = 'en',
    HEBREW = 'he',
}

export const SUPPORTED_LANGUAGES = [
    { code: Language.ENGLISH, name: 'English', dir: 'ltr' },
    { code: Language.HEBREW, name: 'עברית', dir: 'rtl' },
];

export const FALLBACK_WHO_WERE_THEY: { [key in Language]: WhoPerson[] } = {
    [Language.ENGLISH]: [
        { name: 'Marie Curie', bio: 'A pioneer in radioactivity research, the first woman to win a Nobel Prize, and the only person to win the Nobel Prize in two different scientific fields.' },
        { name: 'Leonardo da Vinci', bio: 'An Italian polymath of the High Renaissance who is widely considered one of the most diversely talented individuals ever to have lived, known for works like the Mona Lisa and The Last Supper.' },
        { name: 'Isaac Newton', bio: 'An English mathematician, physicist, astronomer, and author who is widely recognised as one of the most influential scientists of all time and as a key figure in the scientific revolution.'}
    ],
    [Language.HEBREW]: [
        { name: 'מארי קירי', bio: 'חלוצה בחקר הרדיואקטיביות, האישה הראשונה שזכתה בפרס נובל, והאדם היחיד שזכה בפרס נובל בשני תחומים מדעיים שונים.' },
        { name: 'לאונרדו דה וינצ\'י', bio: 'איש רב-תחומי איטלקי בתקופת הרנסנס הגבוה, הנחשב לאחד האנשים המוכשרים ביותר שחיו אי פעם, ומוכר בזכות יצירות כמו המונה ליזה והסעודה האחרונה.' },
        { name: 'אייזק ניוטון', bio: 'מתמטיקאי, פיזיקאי, אסטרונום וסופר אנגלי, המוכר כאחד המדענים המשפיעים ביותר בכל הזמנים ודמות מפתח במהפכה המדעית.' }
    ],
};
