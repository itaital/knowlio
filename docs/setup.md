# Production setup checklist

Everything the repository owner does by hand, in order. Steps 1 to 3 are already described in the README and in [hosting.md](hosting.md); the rest turn on the v1 features that need an account or a key. Each feature stays off (and the app keeps working) until its settings exist, so the steps can be done one at a time.

All GitHub settings below are in **itaital/knowlio > Settings > Secrets and variables > Actions**. **Variables** are on the **Variables** tab, **secrets** on the **Secrets** tab. After changing variables, run **Actions > Deploy Site > Run workflow** (on `master`) so the next build picks them up.

| # | Step | GitHub setting it creates |
| --- | --- | --- |
| 1 | Gemini key and daily content ([README](../README.md#one-time-setup-repository-owner)) | secret `GEMINI_API_KEY` |
| 2 | Firebase Hosting deploy ([hosting.md](hosting.md#set-up-the-firebase-deploy-once)) | secret `FIREBASE_SERVICE_ACCOUNT` |
| 3 | Contact email | variable `VITE_CONTACT_EMAIL` |
| 4 | "Report a mistake" Google Form | variable `VITE_REPORT_FORM_URL` |
| 5 | Cloudflare Web Analytics | variable `VITE_CF_ANALYTICS_TOKEN` |
| 6 | Daily push notifications (Firebase console, IAM roles) | variables `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`; optional `VITE_FIREBASE_APP_CHECK_SITE_KEY` (6.7) |
| 7 | Deploy and test | - |
| 8 | Later: Google Play listing | - |
| 9 | Alerts: Dependabot and the site monitor | repository settings under **Code security**; nothing to add for the monitor |
| 10 | Daily share image and Telegram channel | secrets `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |

Why variables and not committed values: none of these values is secret (they all end up in the public JavaScript or HTML), but keeping them in repository variables means no code change is needed to set or change them, and a fork can use its own Firebase project. For local runs, copy [`.env.example`](../.env.example) to `.env.local` and fill in what you need.

## 3. Contact email

The About and Privacy pages show a contact address. Google Play requires one for the privacy policy.

1. Choose an address you read (a dedicated one such as `knowlio.app@gmail.com` is fine).
2. Add the variable `VITE_CONTACT_EMAIL` with that address.

Until it is set, the pages point to the repository's GitHub issues instead.

## 4. "Report a mistake" Google Form

"Report a mistake" in the "⋯" menu of every quote, fact and person opens a form already filled in with the day, language, item type and text. Until the form exists, it opens a pre-filled GitHub issue in `itaital/knowlio` instead (the reporter needs a GitHub account).

1. Open [Google Forms](https://forms.google.com/) and create a **Blank form**. Title: `Knowlio - report a mistake`.
2. Add these questions, in this order, with exactly these types:

   | Question | Type | Required |
   | --- | --- | --- |
   | Date | Short answer | No |
   | Language | Short answer | No |
   | Item type | Short answer | No |
   | Item text | Paragraph | No |
   | What is wrong? | Paragraph | **Yes** |
   | Your email (optional, only if you want a reply) | Short answer | No |

   Optional: add the Hebrew wording to each title, for example `What is wrong? / מה לא נכון?`.
3. Open the **Settings** tab, then **Responses**: set **Collect email addresses** to **Do not collect**, and make sure **Limit to 1 response** is off (so no Google sign-in is needed).
4. Click the **⋮** menu at the top right, then **Get pre-filled link**. Type these placeholders, in capitals, into the first four questions and leave the others empty:

   | Question | Type this |
   | --- | --- |
   | Date | `DATE` |
   | Language | `LANGUAGE` |
   | Item type | `TYPE` |
   | Item text | `TEXT` |

5. Click **Get link**, then **Copy link**. It looks like
   `https://docs.google.com/forms/d/e/1FAIpQLSe.../viewform?usp=pp_url&entry.1534939278=DATE&entry.991234567=LANGUAGE&entry.554433221=TYPE&entry.778899001=TEXT`.
   The `entry.<number>` parts are the field IDs; the app replaces `DATE`, `LANGUAGE`, `TYPE` and `TEXT` with the real values, so you never need to copy the IDs separately. (To find an ID by hand, open the form, right-click a question's input, choose **Inspect**, and look for `name="entry.<number>"`.)
6. Add the variable `VITE_REPORT_FORM_URL` with the whole link.
7. In the form's **Responses** tab, click **Link to Sheets** to collect reports in a spreadsheet, and use **⋮ > Get email notifications for new responses**.

The app sends codes that are easy to filter: language `en` or `he`, type `quote`, `fact` or `person`. A link that is not `https://` or has none of the placeholders is ignored (the GitHub issue fallback is used).

## 5. Cloudflare Web Analytics

Cookieless visit counts, so no consent banner is needed. The script is only added to the build when the token is set.

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/) (a free account is enough; the site does not have to use Cloudflare DNS).
2. Open **Analytics & Logs > Web Analytics** and click **Add a site**.
3. Hostname: `knowlio-app-97a42.web.app` (or your custom domain later). Choose the **JavaScript snippet** setup (not automatic setup) and click **Done**.
4. In the snippet, copy the value of `token`, for example `data-cf-beacon='{"token": "0123456789abcdef0123456789abcdef"}'`: copy only `0123456789abcdef0123456789abcdef`.
5. Add the variable `VITE_CF_ANALYTICS_TOKEN` with that value.

The app is a single-page app; the snippet is configured to count every in-app page change. Visitors with ad blockers are not counted, so treat the numbers as approximate. To turn analytics off, delete the variable and deploy.

## 6. Daily push notifications

One notification a day at about 08:00 in each subscriber's time zone and language. Notifications use Firebase Cloud Messaging (free) and store each subscription in Cloud Firestore (free Spark quota: about one read and one write per subscriber per day). How it works: [push-notifications.md](push-notifications.md).

All steps in the [Firebase console](https://console.firebase.google.com/) of the project **knowlio-app-97a42**.

### 6.1 Create the Firestore database

1. **Build > Firestore Database > Create database**.
2. If asked for an edition, choose **Standard edition**.
3. **Location**: one close to most users, for example `me-west1 (Tel Aviv)` or `europe-west1 (Belgium)`. It cannot be changed later.
4. Choose **Start in production mode** and click **Create**. (The real security rules come from [`firestore.rules`](../firestore.rules) with the next deploy.)

### 6.2 Turn on anonymous sign-in

1. **Build > Authentication > Get started**.
2. **Sign-in method** tab, **Anonymous**, switch **Enable** on, **Save**.

Users never see a sign-in: the app uses a random anonymous ID only to protect each subscription.

### 6.3 Register the web app (config values)

1. Click the gear next to **Project Overview > Project settings**, **General** tab.
2. Under **Your apps**, click **Add app** and the web icon `</>`. Nickname: `Knowlio web`. Leave **Also set up Firebase Hosting** unticked. Click **Register app**.
3. The page shows a `firebaseConfig` block. Copy three values:

   | `firebaseConfig` field | GitHub variable |
   | --- | --- |
   | `apiKey` | `VITE_FIREBASE_API_KEY` |
   | `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |
   | `appId` | `VITE_FIREBASE_APP_ID` |

   (`authDomain` and `projectId` are derived from the project ID; you can find this block again later under **Project settings > General > Your apps**.)

### 6.4 Create the Web Push (VAPID) key

1. **Project settings > Cloud Messaging** tab.
2. Check that **Firebase Cloud Messaging API (V1)** shows **Enabled**. If not, click its **⋮ > Manage API in Google Cloud Console** and click **Enable**.
3. Under **Web configuration > Web Push certificates**, click **Generate key pair**.
4. Copy the **Key pair** value (a long string that starts with `B`). It goes into the variable `VITE_FIREBASE_VAPID_KEY`.

### 6.5 Give the deploy service account the extra roles

The `github-deploy` service account (created in [hosting.md](hosting.md#set-up-the-firebase-deploy-once)) also deploys the Firestore rules and runs the hourly sender.

1. Open [Google Cloud > IAM](https://console.cloud.google.com/iam-admin/iam?project=knowlio-app-97a42) and check that the project selector shows **knowlio-app-97a42**.
2. Find `github-deploy@knowlio-app-97a42.iam.gserviceaccount.com` and click the pencil (**Edit principal**).
3. Click **Add another role** for each of these, then **Save**:

   | Role | Used for |
   | --- | --- |
   | **Cloud Datastore User** | the sender reads and updates subscriptions |
   | **Firebase Cloud Messaging API Admin** | the sender sends the notifications |
   | **Firebase Rules Admin** | the deploy publishes `firestore.rules` |
   | **Cloud Datastore Index Admin** | the deploy publishes `firestore.indexes.json` |

   Keep the three existing roles (Firebase Hosting Admin, Service Usage Consumer, API Keys Viewer). The same JSON key keeps working; nothing changes in GitHub.

### 6.6 Add the GitHub variables

Add the four variables from 6.3 and 6.4: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`.

Optional hardening: the web API key is public by design (Firestore is protected by the security rules), but you can limit where it is used. In [Google Cloud > APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials?project=knowlio-app-97a42), open the **Browser key** that Firebase created, choose **Website restrictions** and add `https://knowlio-app-97a42.web.app/*`, `https://knowlio-app-97a42.firebaseapp.com/*`, `https://itaital.github.io/*`, `http://localhost/*` and your custom domain if you add one. Leave **API restrictions** as they are.

### 6.7 App Check and a usage alert (recommended)

Anyone can sign in anonymously with the public web config, and every subscription change is a Firestore write. [`firestore.rules`](../firestore.rules) allows one change a minute per subscription, but a script with many anonymous IDs could still use up the free daily write quota (20,000 writes on Spark), which would stop new subscriptions and the daily sender until the quota resets. Firebase App Check makes Auth and Firestore accept only requests from the real web app.

1. Create a reCAPTCHA v3 key at [google.com/recaptcha/admin/create](https://www.google.com/recaptcha/admin/create): label `Knowlio`, type **Score based (v3)**, domains `knowlio-app-97a42.web.app`, `knowlio-app-97a42.firebaseapp.com`, `itaital.github.io` and your custom domain if you add one (add `localhost` only while testing locally). Copy the **site key** and the **secret key**.
2. Firebase console: **Build > App Check > Apps**, open **Knowlio web**, choose **reCAPTCHA**, paste the **secret key**, keep the token time to live at 1 day, **Save**.
3. Add the GitHub variable `VITE_FIREBASE_APP_CHECK_SITE_KEY` with the **site key** and deploy (**Actions > Deploy Site > Run workflow**). The app loads the reCAPTCHA script only when the notification is turned on or kept in sync.
4. Turn the notification on in the deployed app, then wait a day or two and open **App Check > APIs**. When **Cloud Firestore** and **Authentication** show almost only **Verified requests**, click **Enforce** for each of them (Authentication may be listed as **Identity Platform** or **Authentication** depending on the console version). Before enforcing, requests without a token still work; after, they are refused.
5. Watch the quota: on Spark there is no bill, so check **Firestore Database > Usage** after the first weeks. If you later move to the Blaze plan, add a budget alert in [Google Cloud > Billing > Budgets & alerts](https://console.cloud.google.com/billing/budgets) (for example 1 USD, alerts at 50%, 90% and 100%) so unexpected writes cost an email, not money.

reCAPTCHA is a Google service: once the variable is set, mention it in the privacy policy (Google's [privacy policy](https://policies.google.com/privacy) and [terms](https://policies.google.com/terms) apply to the reCAPTCHA check).

To turn App Check off again, first click **Unenforce** in the console, then delete the variable and deploy.

## 7. Deploy and test

1. **Actions > Deploy Site > Run workflow** on `master`. In the **firebase** job you should see, in order: **Deploy Firestore rules and indexes**, **Deploy to Firebase Hosting**, **Check the live Firebase site** (all green).
2. Open `https://knowlio-app-97a42.web.app`:
   - **About** and **Privacy policy** (footer) show your contact email.
   - The flag on an item opens your Google Form, already filled in.
   - Settings (gear) > **Daily notification**: switch it on and allow notifications.
3. **Actions > Daily push > Run workflow**, tick **Only report what would be sent**. The log ends with a line like `[dry run] Due: 1, sent: 1 {"en":1}, ...` (or `rescheduled: 1` when it is not between 08:00 and 12:00 for you, which is also fine). The workflow then runs every hour by itself; the first real notification arrives the next morning at about 08:00.
4. Cloudflare **Web Analytics** shows the first visits after a few minutes.

On an iPhone or iPad (iOS 16.4 or later) Web Push only works for the installed app: in Safari tap **Share > Add to Home Screen**, open Knowlio from the Home Screen, then turn the notification on. The app explains this in Settings.

To stop all notifications, delete the variable `VITE_FIREBASE_APP_ID` (the hourly workflow then only prints a notice) and deploy.

## 8. Later: Google Play (TWA)

The privacy policy has a stable address for the store listing: `https://knowlio-app-97a42.web.app/privacy/` (English and Hebrew on one page; `?lang=he` opens the app version in Hebrew). The About page is `/about/`. Use your custom domain instead once it is live.

Suggested **Data safety** answers, matching [the privacy policy](../i18n/pages/en.ts) (review them before submitting):

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | Yes |
| Is all of the user data collected by your app encrypted in transit? | Yes |
| Do you provide a way for users to request that their data is deleted? | Yes (turning notifications off deletes the record; or by email) |
| **Device or other IDs** (push token and anonymous Firebase ID) | Collected, not shared. Optional (only when notifications are on). Purpose: **App functionality** |
| **App activity > App interactions** (page views counted by Cloudflare Web Analytics) | Collected, not shared. Not optional. Purpose: **Analytics**. Not linked to an identity |
| Location, personal info, messages, photos, contacts, financial, health | Not collected |

The time zone stored with a notification subscription (for example `Asia/Jerusalem`) is used only to pick the send time. It is coarser than Play's "approximate location"; if you prefer to be conservative, also declare **Location > Approximate location** for **App functionality**, optional.

Other store answers: no ads; target audience general (not designed for children); content rating questionnaire: reference/education, no user-generated content shared with others.

## 9. Alerts: Dependabot and the site monitor

Both report through GitHub, which emails you. Check that **[github.com/settings/notifications](https://github.com/settings/notifications)** sends **Participating, @mentions and custom** to **Email**, and that **Actions** notifications are on.

**Dependabot.** [`.github/dependabot.yml`](../.github/dependabot.yml) already asks for weekly version updates (Mondays): npm in the root and in `tools/firebase`, and the GitHub Actions in `.github/workflows`. Minor and patch updates come as one pull request per folder, each major update on its own, at most 5 open at a time for the root (2 for the other two), and only for releases at least a week old. Every pull request runs **Validate**; merge it when it is green. Alerts and security fixes are repository settings only you can turn on:

1. Open **itaital/knowlio > Settings > Code security** (older layout: **Code security and analysis**).
2. Under **Dependabot**, enable **Dependabot alerts**, **Dependabot security updates** and **Grouped security updates**.
3. Known vulnerabilities then appear under **Security > Dependabot** and are emailed to you; a security fix arrives as a pull request without waiting for the weekly run.

Two known advisories are handled by hand:

- `package.json` **overrides** `glob` to `^15.0.14` for `workbox-build` (the service-worker precache list; its latest version still asks for the vulnerable `glob` 11). It only calls `globSync` on the build output, and the precache list is identical with either version. Remove the override once `workbox-build` depends on a fixed `glob`.
- `tools/firebase`: `firebase-tools` 16.0.1, the latest, depends on a vulnerable `glob` 14 (moderate: ignore-pattern and pattern-parsing issues). The CLI only runs in CI on this repository's own files, so they cannot be exploited here; an override was not applied because the Hosting upload lists files with `glob` and the deploy cannot be tested outside production. Dependabot proposes the fixed `firebase-tools` when it is released.

**Site monitor.** [`monitor.yml`](../.github/workflows/monitor.yml) needs no setup: every four hours it checks both hosts and the content buffer, and opens an issue that mentions you when something is wrong. See [hosting.md](hosting.md#monitoring) for what it checks and how to read the issue. To try it, run **Actions > Monitor > Run workflow**.

## 10. Daily share image and Telegram channel

Every deploy draws an image (1080x1350) of the day's first quote and first fact, in English and Hebrew, into the site. Nothing is committed.

- Today: `https://knowlio-app-97a42.web.app/share/today-en.png` and `.../share/today-he.png`
- One day: `.../share/YYYY-MM-DD-en.png` (and `-he`), for yesterday to two days ahead

"Today" is the date in Israel (variable `SHARE_TIME_ZONE` to change it). A nightly deploy just after midnight moves it on; GitHub sometimes runs that late, so check the date printed on the image. Without the Firebase deploy, use `https://itaital.github.io/knowlio/share/today-en.png`.

**WhatsApp Channel (by hand):** WhatsApp has no posting API for channels. On your phone, open `/share/today-he.png` (or `-en`), save it, and post it to the channel with the app link.

### Telegram (automatic)

The **Telegram post** workflow posts both images in one post, with a short caption and links, at about 08:00 Israel time. Until the two secrets exist it only prints a notice.

1. **Create the bot:** in Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot`, and choose a name (for example `Knowlio Daily`) and a username ending in `bot`. Copy the token it replies with. Keep it private.
2. **Create the channel:** **New Channel**, name it, and make it **Public** with a link such as `t.me/knowlio_daily`.
3. **Add the bot as admin:** open the channel > **Administrators > Add Admin**, search for the bot's username, and leave **Post messages** on.
4. **Add the secrets** (Settings > Secrets and variables > Actions > **Secrets**):
   - `TELEGRAM_BOT_TOKEN`: the token from step 1
   - `TELEGRAM_CHAT_ID`: `@knowlio_daily` (your channel's link name). For a private channel, post any message in it, open `https://api.telegram.org/bot<token>/getUpdates` in a browser, and use the `"chat":{"id":-100...}` number.
5. **Test:** **Actions > Telegram post > Run workflow** with **dry run** ticked shows the caption in the log. Run it again without the tick to post now. That counts as today's post.

Optional variable `TELEGRAM_LANGUAGE`: `en` or `he` to post one language only (default `both`).

Each day is posted at most once, however many times the workflow runs: before sending, it creates the git ref `refs/telegram-posted/<date>`. If Telegram refuses a post (for example the bot is not an admin yet), the ref is removed and a later run retries. If a run fails with "may have been posted", look at the channel; only if the post is missing, delete the ref and run the workflow again:

```sh
gh api -X DELETE repos/itaital/knowlio/git/refs/telegram-posted/2027-01-02
```
