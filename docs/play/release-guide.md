# Releasing Knowlio on Google Play

A step-by-step guide for publishing the Knowlio website as an Android app on Google Play. No Android programming is needed: [PWABuilder](https://www.pwabuilder.com) wraps the live site in a small Android app (a "Trusted Web Activity"), and every change to the website shows up in the app without a new release.

Plan for about three weeks: an hour or two to set things up, then a closed test that must run for 14 days, then Google's review of the production request (usually up to 7 days).

| Step | What | Who |
|---|---|---|
| 1 | [Create and verify a personal developer account](#1-create-the-developer-account) | You |
| 2 | [Choose the package name](#2-choose-the-package-name) | You |
| 3 | [Build the app with PWABuilder](#3-build-the-app-with-pwabuilder) and [back up the signing key](#4-back-up-the-signing-key) | You |
| 5 | [Publish assetlinks.json](#5-publish-assetlinksjson) | You (GitHub settings) |
| 6 | [Create the app in Play Console and fill in the listing and forms](#6-create-the-app-in-play-console) | You (texts are ready in this folder) |
| 7 | [Internal test](#7-internal-test) | You and 1-2 people |
| 8 | [Add the Play App Signing fingerprint](#8-add-the-play-app-signing-fingerprint) | You (GitHub settings) |
| 9 | [Closed test: 12 testers, 14 days](#9-closed-test-12-testers-for-14-days) | You and 12+ testers |
| 10 | [Apply for production and release](#10-apply-for-production-access-and-release) | You, then Google |
| 11 | [Updates and the yearly target-SDK update](#11-later-updates) | You |

## Decided

- **A new personal developer account.** Google requires new personal accounts to run a closed test with at least 12 testers for 14 days in a row before the app can go to production.
- **The app's address is `https://knowlio-app-97a42.web.app`, permanently.** The Android app is tied to one site address (its "host"):
  - The host is built into the app and into `assetlinks.json`; moving it later needs a new app version.
  - Readers' saved items, streak and settings live in the browser storage of that one address and would not move with it.
  - GitHub Pages can't be the host: Android looks for `/.well-known/assetlinks.json` at the root of the address, and the Pages copy lives under `/knowlio/`.
  - `knowlio-app-97a42.firebaseapp.com` is a different address: don't use it.
  - If a custom domain is ever added to Firebase Hosting, keep `knowlio-app-97a42.web.app` serving the app directly, **without a redirect** to the new domain, or the Android app will show a browser address bar.

Some company networks block `*.web.app`. Do the checks below at home or on the phone's mobile data.

## 1. Create the developer account

1. Use the Google account that should own the app for good (a dedicated one is fine). Go to [play.google.com/console/signup](https://play.google.com/console/signup).
2. Choose **Yourself** (a personal account).
3. Fill in:
   - **Developer name**: shown on Google Play under the app name, for example `Knowlio`. It can be changed later.
   - **Legal name and address**: from your Google payments profile; they must match your ID.
   - **Contact email and phone**: for Google only. Both are verified with a one-time code.
   - **Developer email address**: **shown publicly** on Google Play. Use the app's contact address (the one in the repository variable `VITE_CONTACT_EMAIL`).
   - Google shows your **legal name and country** on the app's page. Your full address is shown only to apps that earn money, which Knowlio doesn't.
4. Pay the one-time US$25 registration fee.
5. **Verify your identity**: Play Console shows a task on the **Home** page. Upload a government ID when asked. This can take a few days.
6. **Verify an Android device**: on the **Home** page, open the task "Verify that you have access to an Android mobile device" > **View details**, scan the QR code with an Android phone (Android 10 or newer, not rooted), install the **Play Console** app, sign in with the same Google account, select the developer account and tap **Verify**.

## 2. Choose the package name

The package name (PWABuilder calls it **Package ID**) is the app's permanent ID on Google Play and **can never be changed** once uploaded. Rules: lower-case letters, digits and underscores, at least two parts separated by dots, each part starting with a letter.

- PWABuilder suggests one from the site address, for example `app.web.knowlio_app_97a42.twa`. That works but looks technical.
- A shorter name of your own, for example `app.knowlio.daily`, is just as valid; it doesn't need a matching domain.

Check that the name isn't taken: open `https://play.google.com/store/apps/details?id=<package name>`; a "not found" page means it's free.

## 3. Build the app with PWABuilder

1. Open [www.pwabuilder.com](https://www.pwabuilder.com).
2. Type `https://knowlio-app-97a42.web.app` and click **Start**. Wait for the report card.
3. Click **Package For Stores**.
4. Under **Android**, click **Generate Package**.
5. Stay on the **Google Play** tab. Click **All Settings** (or **Show all settings**) to see every field, and fill them in:

   | Field | Value |
   |---|---|
   | Package ID | the package name from step 2 |
   | App name | `Knowlio - Daily Knowledge` (pre-filled from the site) |
   | Short name | `Knowlio` (shown under the icon on the phone) |
   | Include source code | off |
   | Host | `knowlio-app-97a42.web.app` |
   | Start URL | `/` |
   | App version | `1.0.0` |
   | App version code | `1` (add 1 for every later upload) |
   | Theme color, Theme dark color | `#4f46e5` (pre-filled) |
   | Background color | `#f8fafc` (pre-filled) |
   | Nav color, Nav dark color, Nav divider colors | leave the pre-filled values |
   | Icon URL | `https://knowlio-app-97a42.web.app/icons/icon-512.png` |
   | Maskable icon URL | `https://knowlio-app-97a42.web.app/icons/maskable-512.png` |
   | Monochrome icon URL | leave empty (see [notifications](#when-daily-notifications-are-switched-on)) |
   | Manifest URL | `https://knowlio-app-97a42.web.app/manifest.json` |
   | Splash fade out duration | leave the default |
   | Settings shortcut | on |
   | Display mode | `Standalone` |
   | Notification delegation | **on** (lets the daily notification work later without a new build) |
   | Location delegation | off |
   | Google Play billing | off |
   | Signing key | **New** (fill in your name and organisation `Knowlio`; PWABuilder generates the passwords) |
   | ChromeOS only | off |
   | Fallback behavior | `Custom Tabs` |

6. Click **Download Package** and save the `.zip`. It contains:
   - an `.aab` file: the app bundle you upload to Google Play;
   - an `.apk` file: for installing directly on a phone to try it out;
   - `assetlinks.json`: with your package name and the fingerprint of the new **upload key**;
   - `signing.keystore` and `signing-key-info.txt`: the upload key and its passwords. See the next step.

## 4. Back up the signing key

`signing.keystore` signs every future version of the app, and `signing-key-info.txt` holds its passwords and alias.

1. Save both files in a password manager (as attachments on one entry named "Knowlio Android upload key"), and a second copy offline, for example on a USB stick kept at home.
2. Never commit them to git, put them in a shared folder or send them by email. The repository's `.gitignore` already ignores `*.keystore`, `*.jks` and `signing-key-info.txt` as a safety net.
3. Delete the extracted copies from the Downloads folder once both backups exist (keep the `.aab` and `.apk` until the release is out).

Google Play keeps the real app signing key ("Play App Signing", used for every new app). If the upload key is ever lost, Play Console can reset it (App integrity > App signing > **Request upload key reset**), but that takes days and the new key's fingerprint must be added to `assetlinks.json` again.

## 5. Publish assetlinks.json

Android opens the app full screen, without a browser address bar, only when `https://knowlio-app-97a42.web.app/.well-known/assetlinks.json` lists the package name and the fingerprint of the key that signed the installed copy. The deploy writes this file from two repository variables (`scripts/assetLinks.mjs`); don't upload the file from the zip by hand.

1. Open the `assetlinks.json` from the zip in a text editor and copy the fingerprint: the value inside `sha256_cert_fingerprints`, 32 pairs like `AB:CD:...:EF`.
2. On GitHub: the repository > **Settings > Secrets and variables > Actions > Variables** tab > **New repository variable**:
   - `ANDROID_PACKAGE_NAME` = the package name.
   - `ANDROID_CERT_SHA256` = the fingerprint from the zip.
3. **Actions > Deploy Site > Run workflow** (branch `master`). When it is green, the step **Check the live Android asset links** has confirmed the live file.
4. Open `https://knowlio-app-97a42.web.app/.well-known/assetlinks.json` in a browser: it should show your package name and fingerprint.
5. Optional quick check: copy the `.apk` to an Android phone, open it and allow installing from that app when asked. Knowlio should open with no address bar at the top.

To preview the file locally: `node scripts/assetLinks.mjs --print --package=<package name> --fingerprints=<fingerprint>`.

## 6. Create the app in Play Console

1. Play Console > **Home > Create app**:
   - App name: `Knowlio: Daily Facts & Quotes`
   - Default language: **English (United States) - en-US**
   - App or game: **App**
   - Free or paid: **Free** (a free app can't be made paid later)
   - Tick the declarations, then **Create app**.
2. On the app's **Dashboard**, Play Console lists the setup tasks. Fill them in with the ready answers:
   - **Policy and programs > App content**: privacy policy `https://knowlio-app-97a42.web.app/privacy/`, App access, Ads, Content rating, Target audience, Data safety, Government apps, Financial features, Health, News apps: all in [data-safety.md](data-safety.md). Fix the [privacy policy gaps](data-safety.md#privacy-policy-gaps-to-fix-before-submitting) on the site first.
   - **Grow users > Store presence > Main store listing**: texts, icon, feature graphic and screenshots from [store-listing.md](store-listing.md), then **Manage translations > Hebrew (iw-IL)** for the Hebrew texts and graphics.
   - **Store settings**: category, tags and contact details from [store-listing.md](store-listing.md#category-tags-and-contact-details).

Can't find a page? Every Play Console page has a search box at the top: type its name ("App signing", "Data safety", "Internal testing").

## 7. Internal test

The internal test is instant and needs no review: use it to check the app on your own phone.

1. **Test and release > Testing > Internal testing**.
2. **Testers** tab > **Create email list**: name `Knowlio internal`, add your own Google account (and one or two others), **Save**, and tick the list.
3. **Releases** tab > **Create new release**.
4. If asked about app signing, keep **Use Google-generated key** (Play App Signing).
5. **Upload** the `.aab` from the zip. Release notes (English): `First release of Knowlio for Android.` Hebrew: `הגרסה הראשונה של Knowlio לאנדרואיד.`
6. **Next > Save and publish** (the wording may be **Start rollout to Internal testing**).
7. Back on the **Testers** tab, copy the **join link**, open it on your phone, accept, and install Knowlio from Google Play.

The copy from Google Play shows a browser address bar until step 8 is done: Google re-signs the app with its own key.

## 8. Add the Play App Signing fingerprint

1. Play Console > **Test and release > App integrity** (search "App signing") > **App signing** tab.
2. Copy the SHA-256 under **App signing key certificate**. The **Upload key certificate** SHA-256 on the same page is the one already in the variable.
3. GitHub > **Settings > Secrets and variables > Actions > Variables** > edit `ANDROID_CERT_SHA256` to hold **both** fingerprints, separated by a comma: `<app signing key fingerprint>,<upload key fingerprint>`. With both, the copy from Google Play and an `.apk` installed directly both open without an address bar.
4. **Actions > Deploy Site > Run workflow** and wait for green.
5. On the phone: close Knowlio, then **Settings > Apps > Knowlio > Storage > Clear storage** (Android caches the old answer), or uninstall and reinstall from Google Play. Open it: no address bar.

Still an address bar? Check that the package name and fingerprints in the live file match Play Console exactly, that the site doesn't redirect, and try again after a few minutes.

## 9. Closed test: 12 testers for 14 days

Google requires new personal accounts to run a closed test with **at least 12 testers who stay opted in for 14 days in a row**. Production stays locked until then.

1. Recruit **15 or more** testers (some always drop out): the friends beta group, family, colleagues. Each needs a Google account on an Android phone.
2. **Test and release > Testing > Closed testing** > the default track (**Alpha** or **Closed testing**) > **Manage track**.
3. **Countries/regions**: add the countries your testers are in (at least Israel).
4. **Testers**: **Create email list** with all testers' Google account emails (or use a Google Group), and fill in **Feedback URL or email address** with the contact address.
5. **Releases** > **Create new release** > **Add from library** > pick the bundle from the internal test > release notes as before > **Next > Save**.
6. Send the release for review: **Publishing overview > Send changes for review**. The first closed release can take a few days to approve.
7. When it is live, copy the **join link** from the **Testers** tab and send it to the testers with these instructions:
   - open the link on the Android phone, signed in with the account you gave me, and tap **Become a tester**;
   - install Knowlio from the Google Play link on that page;
   - **stay in the test for at least 14 days**: don't leave the program;
   - open the app a few times, try Today, History, Saved, sharing, reporting a mistake, dark mode, text size and both languages;
   - send feedback by message, or in Google Play (testers can leave private feedback).
8. The **Dashboard** shows how many testers are opted in and for how many days. Keep notes of the feedback and what you changed: the production application asks for them.

The website keeps updating during the test; no new app version is needed for changes to the site.

## 10. Apply for production access and release

1. After 14 days with 12+ testers, open the **Dashboard** > **Apply for production**. The form has three parts; answer honestly, in your own words:
   - **About your closed test**: how easy it was to recruit testers; whether they used every feature (Today, History, Saved, share, report, settings, both languages) and used it like real readers (a short read once a day); a summary of the feedback and how you collected it (messages, Play's testing feedback, the report form).
   - **About your app**: target audience, for example "Hebrew- and English-speaking adults and teenagers who want a short daily read"; the value, for example "one finished page a day in about 3 minutes: 3 quotes, short bios of the people behind them, and 5 facts, in Hebrew (right-to-left) and English; free, no ads, no accounts, works offline for days already opened"; an estimated install range for the first year.
   - **About your production readiness**: what you changed after the test, and how you decided it was ready (for example: no crashes in **Monitor and improve > Android vitals**, a clean pre-launch report, every App content form complete).
2. Google answers by email, usually within 7 days. If refused, the email says what to improve; continue the closed test and apply again.
3. Once approved: **Test and release > Production** > **Countries/regions** (add the countries to publish in; all countries is fine for a bilingual app) > **Create new release** > **Add from library** (the same bundle) > release notes > **Next > Save > Send changes for review** from **Publishing overview**.
4. After the review (a few hours to a few days) Knowlio is on Google Play. Its page: `https://play.google.com/store/apps/details?id=<package name>`.

## 11. Later updates

**Website changes need no app update**: the app shows the live site. A new app version is needed only to change the app's name, launcher icon, colors, notification delegation, or the target SDK. To build one:

1. PWABuilder as in [step 3](#3-build-the-app-with-pwabuilder), with a higher **App version** (for example `1.0.1`) and **App version code** (`2`, `3`, ...).
2. **Signing key**: choose **Mine** (or "Use mine"), upload `signing.keystore` and type the alias and passwords from `signing-key-info.txt`. The fingerprints don't change, so `assetlinks.json` stays as it is.
3. Play Console > **Test and release > Production > Create new release** > upload the new `.aab` > **Send changes for review**.

### Yearly target-SDK update

Google raises the required Android target version (target SDK) every year, usually with an August 31 deadline: new apps and updates must target a recent one (API level 36 since August 31, 2026). Play Console warns by email months ahead. Once a year, after the warning arrives, build a new version with PWABuilder as above (it always uses a current target SDK) and upload it. Apps that fall too far behind stop being shown to new users on newer phones.

### When daily notifications are switched on

The app is built with notification delegation, so notifications work without a new build once the Firebase settings are in place ([setup.md](../setup.md) section 6). At the same time:

- update the [Data safety answers](data-safety.md#once-daily-notifications-are-switched-on) and the [store listing](store-listing.md#when-notifications-are-switched-on);
- consider a monochrome icon (a white silhouette of the lightbulb on transparency) for the next build's **Monochrome icon URL**. Without one, Android shows the notification's small icon as a plain white square.

### Retaking the screenshots

The store graphics come from the real app. After visible UI changes:

1. `npm run build`
2. `npm run assets:screenshots -- --store` (add `--date=YYYY-MM-DD` to pick a day; the default is the newest published day up to today). It needs Google Chrome, or Microsoft Edge with the environment variable `CHROME_CHANNEL=msedge`.
3. Look at the images in [`graphics/`](graphics/), commit them, and upload the changed ones in **Main store listing**. Listing changes go through a short review.

## Checklist: only you can do these

- [ ] Create the personal developer account, pay the fee, verify your identity and an Android device ([step 1](#1-create-the-developer-account)).
- [ ] Choose the package name ([step 2](#2-choose-the-package-name)).
- [ ] Build the package with PWABuilder and back up `signing.keystore` and `signing-key-info.txt` in two places ([steps 3-4](#3-build-the-app-with-pwabuilder)).
- [ ] Set `ANDROID_PACKAGE_NAME` and `ANDROID_CERT_SHA256` on GitHub and run **Deploy Site** ([step 5](#5-publish-assetlinksjson)), then add the Play App Signing fingerprint ([step 8](#8-add-the-play-app-signing-fingerprint)).
- [ ] Fix the [privacy policy gaps](data-safety.md#privacy-policy-gaps-to-fix-before-submitting) (developer name, what a report sends, country from IP).
- [ ] Fill in the store listing, store settings and App content forms, and confirm each Data safety answer ([step 6](#6-create-the-app-in-play-console)).
- [ ] Recruit 15+ testers and keep 12+ opted in for 14 days ([step 9](#9-closed-test-12-testers-for-14-days)).
- [ ] Apply for production with your own notes on the test, then release ([step 10](#10-apply-for-production-access-and-release)).
- [ ] Once a year, build and upload a new version for the target-SDK deadline ([step 11](#yearly-target-sdk-update)).
