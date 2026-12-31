# Product

<!-- impeccable:product-schema 1 -->

> Written by `/impeccable init` on 2026-12-29 without a live interview: the owner was unavailable, so the coordinator's brief served as the interview answers. Facts from that brief are confirmed. Anything marked **(inferred, pending user confirmation)** comes from the repository and still needs the owner's sign-off.

## Platform

web

Mobile-first PWA. A Google Play release is planned as a Trusted Web Activity (TWA) wrapper around the same site, so the design language stays web.

## Users

- **Primary:** Hebrew- and English-speaking readers who want a short daily dose of knowledge, usually as a quick read on a phone in the morning. Analytics show most visits between about 07:30 and 09:00.
- **Current audience:** a closed beta of about 10 friends of the owner.
- **Job:** open the app once a day, read today's page in a few minutes, and optionally save, share or report an item.

## Product Purpose

Knowlio is a free, ad-free daily knowledge app. Every day it shows one page with three quotes (from Wikiquote), three short biographies of the people behind them, and five interesting facts, in English and in Hebrew (full right-to-left). Everyone sees the same page on the same local date.

Success means readers come back every day (the app shows a daily streak) and trust what they read (every item can be reported as a mistake). **(Success measure inferred from the streak and report features, pending user confirmation.)**

## Positioning

- One identical, finite page per day for everyone: not a feed, nothing to scroll forever.
- Bilingual from the start, with Hebrew as a first-class right-to-left language rather than a translation layer.
- Quotes come from a sourced Wikiquote bank and every day passes an automated fact-check before it is published (see `docs/daily-content.md`).
- No backend, no accounts, no ads, no tracking cookies.

## Operating Context

- A morning ritual on a phone: open, read the three sections, close. Often installed to the home screen; works offline for days already opened and the next two days.
- Content is generated daily by a Gemini pipeline in GitHub Actions and committed as static JSON (`public/content/YYYY-MM-DD.json`). The app never calls an AI service.
- If today's file is not published yet, the app shows the latest earlier day with a note. History lists earlier days.
- An optional push notification at about 8 AM local time invites the reader back.
- Hosting: Firebase Hosting (production) and GitHub Pages (until cutover).

## Capabilities and Constraints

- **Today:** a dated heading (with the Hebrew-calendar date in Hebrew), quotes, facts and "Who were they" cards, then a "see you tomorrow" sign-off with the daily streak (a neutral "That's all for this day." under an earlier day shown because today's is not published yet); the "Share" button in the quotes card shares all quotes as text.
- **Per item:** save (heart, with Undo on removal and a one-time hint pointing to Saved) and a "⋯" menu with share as image (generated on the device) and report a mistake, plus a Wikiquote source link when the day records one.
- **Listen:** a "Listen" pill above the first card, on Today and History, reads the whole day aloud (heading, quotes with their authors, facts, bios) in the page's language with the device's own voice; tap again to stop. The app has no speech service of its own: local voices come first and work offline, and a browser's online voice is used only when the device has no local voice for the language (the browser, not the app, then sends the day's public text to its voice provider). It is not shown when the device has no voice for the language (some devices have no Hebrew voice), and it stops when the day, the language or the page changes.
- **History:** a "History" heading; opens on today; pick an earlier day or step with previous/next. **Saved:** saved items grouped by date, per language.
- **Settings:** three text sizes (they scale the reading text only), daily notification toggle, links to About and Privacy. Theme toggle and language switch (English / Hebrew) live in the header.
- **About** and **Privacy policy** pages in both languages, also served as static pages at `/about/` and `/privacy/` for the Play listing.
- **Daily streak:** days in a row the app was opened on this device, shown with a visible label at the end of Today.
- **Free, no ads.** No accounts. Data stays on the device except the optional push subscription in Cloud Firestore.
- **Privacy-first:** analytics are Cloudflare Web Analytics only (cookieless).
- **Report a mistake** opens a pre-filled Google Form (a pre-filled GitHub issue until the form URL is configured).
- **Wikiquote attribution** under CC BY-SA 4.0 must stay visible (footer credit).
- **Content decisions made by the owner, do not reintroduce:** About has no "how the content is made" section. Privacy shows no site URL and has no "content source" section.

## Brand Commitments

- Name: **Knowlio**. Tagline in metadata: "Knowlio - Daily Knowledge".
- Logo: the lightbulb mark on an indigo tile in `public/icon.svg`, also shown in the header and on the share image (`APP_ICON` in `components/iconPaths.ts`, drawn by `AppLogo` and the share card).
- Icons are Material Icons. Owner decisions: the light theme is represented by the **sun** icon (the owner likes it); the dark theme uses the Material `dark_mode` crescent **moon** (requested recently). The share icon is the full Material share path (just fixed).
- Hebrew UI copy addresses no gender: infinitive or impersonal forms ("מקישים", "אפשר לנסות", "הפעלה"), plural on the About and Privacy pages.
- Voice: short, plain, friendly sentences in both languages. **(Inferred from the UI copy, pending user confirmation.)**

## Evidence on Hand

- Real daily content: `public/content/*.json` (13 days at the time of writing) and the Wikiquote quote bank in `data/quoteBank.json`.
- Store screenshots: `public/screenshots/narrow-en.png`, `public/screenshots/narrow-he.png`; Open Graph image `public/og-image.png`.
- No testimonials, ratings, press or usage numbers beyond the beta notes above. Do not invent any.

## Product Principles

1. **A finite daily page.** Respect the reader's few morning minutes: one page, read and done.
2. **Two languages, equal footing.** Every screen must read naturally in Hebrew (RTL) and English (LTR).
3. **Trust over volume.** Sources stay visible and mistakes are easy to report.
4. **Private by default.** Nothing leaves the device unless the reader turns on notifications; no ads, no tracking cookies.
5. **Free and simple.** No accounts, no paywalls, no feature that needs a backend the product does not have.

## Accessibility & Inclusion

- Readers on phones, often one-handed, early in the morning: text size choice (three sizes) and light/dark themes are part of the product.
- Lighthouse accessibility is held at 100 in CI (`npm run test:lighthouse`).
- Full RTL support for Hebrew, including mixed Hebrew/Latin text.
- Required standard (for example Israeli IS 5568 / WCAG 2.0 AA) has not been stated. **(Pending user confirmation.)**
