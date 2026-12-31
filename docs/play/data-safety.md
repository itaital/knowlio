# Google Play: Data safety, content rating and other App content answers

Answers for Play Console > **Policy and programs > App content**, taken from the code and from the [privacy policy](https://knowlio-app-97a42.web.app/privacy/) (source: [`i18n/pages/en.ts`](../../i18n/pages/en.ts)) as of 2026-12-31. They describe production as it is configured today: Cloudflare Web Analytics and the Google Form are on, daily notifications are **not** configured (all `VITE_FIREBASE_*` repository variables are empty). When that changes, use [Once daily notifications are switched on](#once-daily-notifications-are-switched-on).

You alone are responsible for these declarations: read each answer against the app before submitting. Apps that are only on the **internal testing** track don't need the Data safety form; it is required from the closed test on.

## What leaves the device

| What | Where it goes | When | Code |
|---|---|---|---|
| Page views, page address, referrer, browser and device type, load-time measurements; the country, inferred by Cloudflare from the IP address | Cloudflare Web Analytics (a service provider). We see only totals: no cookies, no IDs, no per-person data. | Every visit, when `VITE_CF_ANALYTICS_TOKEN` is set (it is, in production) | `vite.config.ts` (`siteMetadata`, the `beacon.min.js` script) |
| "What is wrong?" text, and an email address if the reader chooses to give one | The owner's Google Form "Knowlio - report a mistake". The link pre-fills the date, language, item type and item text, which are the app's own content. | Only when the reader taps "Report a mistake" and submits the form | `services/report.ts` |
| Push token, Firebase installation ID, anonymous Firebase user ID, app language, time zone, created/updated/next-send times | Cloud Firestore and Firebase Cloud Messaging (Google, a service provider) | Only after the reader turns on the daily notification. **Not possible today**: Firebase is not configured. | `services/pushClient.ts` (`subscribe`, `unsubscribe`) |
| Requests for pages and daily content | Firebase Hosting (the app's own server). Standard server logs are not used to identify anyone. | Every visit | `services/factsService.ts` (same-site `content/*.json`) |

What never leaves the device: language, theme and text-size settings, saved items, the daily streak, the offline copy of opened days, and the "notifications on" flag (`localStorage`, IndexedDB and Cache Storage). "Share as image" creates the picture on the device and hands it to the app the reader picks; "Share" in the quotes card hands text to the system share sheet. Those are user-initiated transfers, not collection or sharing. Source links open Wikiquote, which is the open web.

## Data safety form

### Data collection and security

| Question | Answer | Why |
|---|---|---|
| Does your app collect or share any of the required user data types? | **Yes** | Analytics and the report form. |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | Everything is HTTPS: Firebase Hosting, Cloudflare, Google Forms, Firebase. |
| Do you provide a way for users to request that their data is deleted? | **Yes** | The privacy policy offers deletion by email within 30 days; turning notifications off deletes the subscription record. |
| Account creation (if the form asks) | **My app does not allow users to create an account** | There are no accounts. The anonymous Firebase sign-in used for notifications is invisible to the reader and has no name, email or password. |

### Data types

Select these, and nothing else:

| Category > data type | Collected / shared | Ephemeral? | Required or optional | Purposes | Why |
|---|---|---|---|---|---|
| **Location > Approximate location** | Collected, not shared | No | Required | Analytics | Cloudflare infers the country from the IP address and keeps country totals. Play: "Approximate location that is inferred, such as via IP address [...] must be disclosed". |
| **Personal info > Email address** | Collected, not shared | No | Optional | App functionality | The report form has an optional "Your email (only if you want a reply)" question. |
| **App activity > App interactions** | Collected, not shared | No | Required | Analytics | Page views counted by Cloudflare. |
| **App activity > Other user-generated content** | Collected, not shared | No | Optional | App functionality | The "What is wrong?" text in the report form. |
| **App info and performance > Diagnostics** | Collected, not shared | No | Required | Analytics | Cloudflare's beacon measures page load times. |

"Not shared": Cloudflare and Google process the data for us as service providers, which Play does not count as sharing. The report form counts as collection even though it opens in the browser, because the owner controls the form. If you link to a GitHub issue instead (when `VITE_REPORT_FORM_URL` is empty), the reader uses their own GitHub account on the open web: then the two report rows are not needed.

Not collected: precise location, name, user IDs, address, phone, other personal info, financial info, health and fitness, messages, photos and videos, audio, files and docs, calendar, contacts, in-app search history, installed apps, other actions, web browsing history, crash logs, other performance data, device or other IDs (until notifications are switched on).

### Once daily notifications are switched on

Change the form in the same release that switches Firebase on:

| Category > data type | Collected / shared | Required or optional | Purposes | Why |
|---|---|---|---|---|
| **Device or other IDs** | Collected, not shared | Optional | App functionality | Push token, Firebase installation ID and the anonymous Firebase user ID; only when the reader turns notifications on. |
| **Location > Approximate location** | (already declared) add the purpose **App functionality** | Required (because of analytics) | Analytics, App functionality | The stored time zone (for example `Asia/Jerusalem`) picks the 8 AM send time. |

If `VITE_FIREBASE_APP_CHECK_SITE_KEY` is set as well, reCAPTCHA v3 runs when notifications are turned on: also declare **App activity > App interactions** and **Device or other IDs** for **Fraud prevention, security, and compliance**, and mention reCAPTCHA in the privacy policy (see [`docs/setup.md`](../setup.md) section 6.7).

## Privacy policy gaps to fix before submitting

The privacy policy is the source the Data safety answers must match. These are missing:

1. **Developer name.** Play's User Data policy asks the privacy policy to say who the developer is. Add the developer name exactly as it appears on the Play listing (for a personal account, your name or the developer name you choose), to the intro or the Contact section.
2. **What we receive from a report.** The policy says the form is "handled under the Google privacy policy", but not that the owner receives the "What is wrong?" text and the optional email, uses them only to fix the item and to reply, and deletes the email on request.
3. **Country from the IP address.** The Analytics section lists "countries" among the totals; say that Cloudflare infers the country from the IP address, to match the Approximate location answer.
4. Before switching notifications on: name the **Firebase installation ID** next to the push token, and add **reCAPTCHA** if App Check is used.

The policy covers both languages (`i18n/pages/en.ts` and `he.ts`); change both.

## Content rating

Play Console > App content > **Content ratings** > Start questionnaire.

- **Email address:** the same contact address as the store listing.
- **Category:** **Reference, News, or Educational**. Knowlio publishes educational quotes, biographies and facts; it is not a game, a social app or a store.

Answer **No** to every content question (violence, blood, fear, sexual content, nudity, profanity, crude humour, drugs, alcohol, tobacco, gambling, hate symbols). Why: the quote bank leaves out quotes about religion, war and violence, politics, alcohol and drugs, and every day passes an AI review for sensitive content ("no current politics, contested religious claims, graphic violence or medical advice; suitable for all ages"); see [`docs/daily-content.md`](../daily-content.md). If a question is about educational or historical references (for example a war in a biography), answer from the actual days in `public/content/`; such references are rare and non-graphic.

Interactive elements:

| Question | Answer | Why |
|---|---|---|
| Users can interact or exchange content with each other | **No** | No chat, comments or profiles. Sharing goes through Android's share sheet to other apps. |
| Shares the user's location with other users | **No** | |
| Allows purchases of digital goods | **No** | Free, no in-app purchases. |
| Unrestricted internet access (a web browser) | **No** | The app shows its own pages; source and report links open in the browser like any app's links. |

Expected result: IARC 3+, PEGI 3, ESRB Everyone, USK 0. The ratings come from the questionnaire; this is not a promise.

## Target audience and content

| Question | Answer | Why |
|---|---|---|
| Target age groups | **13-15, 16-17, 18 and over** | Readers are adults and teenagers (PRODUCT.md). Any age under 13 brings the app under the Families policy: a separate review, rules for every SDK (Firebase, Cloudflare's beacon) and children's privacy law. PWABuilder notes that apps targeting children may not be eligible as TWAs. The content is safe for everyone, so a child who finds the app is not at risk. |
| Could your store listing unintentionally appeal to children? | **No** | Plain text design, no cartoon characters or games; the privacy policy says the app does not knowingly collect children's data. |

## Other App content declarations

| Declaration | Answer | Why |
|---|---|---|
| Privacy policy | `https://knowlio-app-97a42.web.app/privacy/` | English and Hebrew on one static page. |
| Ads | **No, my app does not contain ads** | |
| App access | **All functionality is available without any access restrictions** | No login. |
| Advertising ID | **No** | No ad or analytics SDK in the Android app. Check after the first upload: Play Console's **App bundle explorer** (use the Console search box) must not list `com.google.android.gms.permission.AD_ID` under permissions. |
| Government apps | **No** | |
| Financial features | **My app doesn't provide any financial features** | |
| Health | **My app does not have any health features** | |
| News apps | **No** | Daily facts and quotes, not news reporting. |
