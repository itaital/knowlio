# Google Play store listing

Copy each block into Play Console > **Grow users > Store presence > Main store listing**. English is the default language; add Hebrew under **Manage translations > Add your own translations > Hebrew (iw-IL)**. Every text here describes what the app does today. Daily notifications are built but not switched on in production, so they are not mentioned (see [When notifications are switched on](#when-notifications-are-switched-on)).

Play's rules for these fields: no emojis, no ranking or price words ("best", "#1", "free", "new") in the name, no calls to action like "download now", and no lists of keywords.

## App details

| Field | English | Hebrew |
|---|---|---|
| App name (max 30) | `Knowlio: Daily Facts & Quotes` (29) | `Knowlio: ציטוט יומי וידע כללי` (29) |
| Short description (max 80) | see below (71) | see below (70) |
| Full description (max 4000) | see below (1,510) | see below (1,317) |

The name on the phone's home screen is the web manifest's short name, `Knowlio`, set when the app is packaged.

### Short description

English:

```text
3 minutes a day: 3 quotes, 3 people and 5 facts. In English and Hebrew.
```

Hebrew:

```text
3 דקות ביום: 3 ציטוטים, 3 דמויות ו-5 עובדות מעניינות. בעברית ובאנגלית.
```

### Full description: English

```text
Knowlio is a short read for every day: a quote of the day, the people behind the quotes and daily facts worth knowing. One page, about 3 minutes, and a new page is waiting tomorrow.

EVERY DAY
• Quotes of the day: three quotes from Wikiquote, each with a link to its source.
• Who were they: a short bio of each person behind the quotes.
• Interesting knowledge: five facts from science, space, nature, history, art, language and more.

Everyone sees the same page on the same day. It ends at the bottom: no endless feed.

ENGLISH AND HEBREW
Every day is written in both languages. Hebrew is fully right-to-left, with the Hebrew calendar date at the top of the page. Switch languages at any time.

ALSO IN THE APP
• History: go back to any earlier day.
• Saved: tap the heart to keep a quote, fact or person, grouped by date.
• Share as image: turn any item into a picture to send to friends.
• Listen: hear the day's page read aloud in your phone's own voice.
• Report a mistake: every item has a quick way to tell us something is wrong.
• Daily streak: how many days in a row you have opened Knowlio.
• Light or dark theme, and three text sizes.
• Days you have already opened work offline.

PRIVATE AND SIMPLE
No ads. No accounts. No tracking cookies. Your settings, saved items and streak stay on your device. Visits are counted with Cloudflare Web Analytics, which uses no cookies and does not identify you.

Quotes come from Wikiquote and are used under the CC BY-SA 4.0 license.
```

### Full description: Hebrew

```text
בכל יום עמוד אחד קצר: שלושה ציטוטים, האנשים שאמרו אותם וחמש עובדות מעניינות. במקום ציטוט יומי או עובדה יומית אחת, מנה קטנה של ידע כללי שנקראת בערך ב-3 דקות. מחר מחכה עמוד חדש.

מה יש בכל יום
• ציטוטים יומיים: שלושה ציטוטים מתוך Wikiquote, ולכל אחד קישור למקור (באנגלית).
• מי הם היו: ביוגרפיות קצרות של האנשים שאמרו אותם.
• פינת הידע: חמש עובדות מהמדע, החלל, הטבע, ההיסטוריה, האמנות, השפה ועוד.

כולם רואים את אותו עמוד באותו יום. העמוד נגמר בסוף, בלי פיד אינסופי.

עברית ואנגלית
כל יום כתוב בשתי השפות. העברית מוצגת מימין לשמאל, עם התאריך העברי בראש העמוד. אפשר לעבור בין השפות בכל רגע.

עוד באפליקציה
• היסטוריה: חוזרים לכל יום קודם.
• שמורים: הקשה על הלב שומרת ציטוט, עובדה או דמות ברשימה אחת, לפי תאריך.
• שיתוף כתמונה: כל פריט הופך לתמונה שאפשר לשלוח לחברים.
• האזנה: אפשר לשמוע את העמוד של היום בהקראה, בקול של הטלפון עצמו.
• דיווח על טעות: ליד כל פריט יש דרך מהירה לספר לנו שמשהו לא מדויק.
• רצף יומי: כמה ימים ברציפות האפליקציה נפתחה במכשיר.
• מצב בהיר או כהה, ושלושה גדלי טקסט.
• ימים שכבר נפתחו זמינים גם בלי אינטרנט.

פרטיות ופשטות
בלי פרסומות, בלי חשבונות ובלי קובצי Cookie למעקב. ההגדרות, הפריטים השמורים והרצף נשארים במכשיר. את הביקורים סופרים בעזרת Cloudflare Web Analytics, שלא משתמש בקובצי Cookie ולא מזהה אף אחד.

הציטוטים לקוחים מ-Wikiquote ומשמשים לפי רישיון CC BY-SA 4.0.
```

The Hebrew addresses no one by gender (PRODUCT.md): impersonal forms like "חוזרים", "אפשר לעבור" and "סופרים". It starts with a Hebrew word so the paragraph is right-to-left wherever it's shown.

## Search terms

Play has no keyword field: it reads the name, the short description and the full description. The texts above already contain the main terms in natural sentences; keep them there when editing, and don't add a list of keywords (Play treats that as spam).

| Term | Where it appears |
|---|---|
| daily facts | name ("Daily Facts"), full description |
| quote of the day | full description (first line, "Quotes of the day") |
| daily quotes, interesting facts, facts worth knowing | full description |
| famous people, short bio | full description ("Who were they") |
| Hebrew, English | short and full description |
| עובדה יומית | full description (first line) |
| ציטוט יומי | name, full description (first line) |
| ידע כללי | name |
| ציטוטים, עובדות מעניינות | short description, full description |
| ביוגרפיות, דמויות | short description, full description |

More terms people search for, to try in the texts later if the first ones don't bring visitors: "fun facts", "learn something new", "inspirational quotes", "general knowledge", "הידעת", "ציטוטים מעוררי השראה", "משפטי השראה", "ידע יומי". Play Console > **Grow users > Store performance** shows which search terms bring visitors once the app is live.

## Category, tags and contact details

- **App or game:** App.
- **Category:** Education. Books & Reference is the alternative if Education gets too few visitors; the category can be changed later.
- **Tags** (Store settings > Manage tags): pick up to five from Play's list that describe a daily reading or learning app.
- **Email address** (required, shown publicly on the listing): the same address as the site's contact setting `VITE_CONTACT_EMAIL`, or a separate address made for the app.
- **Website:** `https://knowlio-app-97a42.web.app/`
- **Phone:** leave empty.
- **Privacy policy** (App content > Privacy policy): `https://knowlio-app-97a42.web.app/privacy/`

## Graphics

All files are in [`graphics/`](graphics/). Rebuild them after UI changes with `npm run build`, then `npm run assets:screenshots -- --store` (see [the release guide](release-guide.md#retaking-the-screenshots)).

| Play field | File | Play's requirement |
|---|---|---|
| App icon | `graphics/icon-512.png` | 512 x 512, 32-bit PNG, up to 1 MB. A full square: Play rounds the corners itself. |
| Feature graphic | `graphics/feature-graphic-en.png`, `graphics/feature-graphic-he.png` | 1024 x 500, PNG or JPEG without transparency. |
| Phone screenshots | `graphics/screenshots/en/*.png`, `graphics/screenshots/he/*.png` | 2 to 8; at least 4 at 1080 x 1920 or larger for Play's recommendations; no transparency. |

Upload the English files on the default listing and the Hebrew files on the Hebrew translation. Upload screenshots in file-name order.

### Alt text

Play Console lets you add a short description for each image (up to 140 characters) for screen-reader users.

| File | English | Hebrew |
|---|---|---|
| feature-graphic | Knowlio: 3 minutes a day. 3 quotes, 3 people, 5 facts, in English and Hebrew. | Knowlio: 3 דקות ביום. 3 ציטוטים, 3 דמויות, 5 עובדות, בעברית ובאנגלית. |
| 01-today | Today's page opens with the date, a Listen button and the quotes of the day, each with its source. | העמוד של היום נפתח בתאריך, בכפתור האזנה ובציטוטים היומיים, ולכל ציטוט קישור למקור. |
| 02-facts | The facts section: five interesting facts, each with a heading and a short explanation. | פינת הידע: חמש עובדות מעניינות, לכל אחת כותרת והסבר קצר. |
| 03-people | Who were they: a short bio of each person quoted today. | מי הם היו: ביוגרפיה קצרה על כל אחד מהאנשים שצוטטו היום. |
| 04-saved | The Saved page with a saved quote and fact, grouped by date. | עמוד השמורים עם ציטוט ועובדה ששמרו, מסודרים לפי תאריך. |
| 05-streak | Dark theme: the end of the day's page with the daily streak. | מצב כהה: סוף העמוד היומי עם הרצף היומי. |

## When notifications are switched on

After the Firebase settings are configured and push notifications work in production, add this line to the "ALSO IN THE APP" list, and update the [Data safety answers](data-safety.md#once-daily-notifications-are-switched-on) at the same time:

```text
• An optional daily reminder at about 8 AM, in your time zone.
```

```text
• תזכורת יומית ב-8 בבוקר לפי אזור הזמן (לא חובה).
```
