import type { LegalPages } from './types';

const pages: LegalPages = {
  contactFallback: 'GitHub issues',
  about: {
    title: 'About Knowlio',
    description:
      'Knowlio is a free daily knowledge app in English and Hebrew: three quotes, the people behind them and five interesting facts every day.',
    intro: [
      'Knowlio gives you a short daily dose of knowledge: three quotes, short biographies of the people who said them, and five interesting facts. Everyone sees the same page on the same day, in English or Hebrew.',
    ],
    sections: [
      {
        heading: 'How the content is made',
        blocks: [
          'A new page is prepared every day, a few days ahead of time.',
          [
            'Quotes come from a curated bank of sourced quotes from English [Wikiquote](https://en.wikiquote.org), available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). When a quote has a recorded source, its "Source" link opens the Wikiquote page.',
            'The facts, the biographies and the Hebrew translations are written by Google Gemini, an AI model. Every day passes automatic checks and a second AI review for accuracy, language and suitability before it is published.',
            'AI can still make mistakes. If you find one, tap the flag on the item to report it.',
          ],
        ],
      },
      {
        heading: 'What you can do',
        blocks: [
          [
            'Read today\'s page, or earlier days in History. The app works offline for days you have already opened.',
            'Tap the heart to keep a quote, fact or person in Saved.',
            'Share any quote, fact or person as an image.',
            'Keep a daily streak: the number of days in a row you opened Knowlio.',
            'Turn on a daily notification at 8 AM in your time zone (optional).',
            'Choose light or dark mode and one of three text sizes.',
          ],
        ],
      },
      {
        heading: 'Free, with no ads',
        blocks: [
          'Knowlio is free. It has no ads, no accounts and no tracking cookies. The [privacy policy]({privacyUrl}) explains exactly what is stored.',
          'The source code is on [GitHub](https://github.com/itaital/knowlio).',
        ],
      },
      {
        heading: 'Contact',
        blocks: ['Questions, ideas or problems: {contact}.'],
      },
    ],
  },
  privacy: {
    title: 'Privacy policy',
    description:
      'What Knowlio stores and why: preferences on your device, an optional notification token, and cookieless analytics. No ads, no accounts.',
    intro: [
      'Knowlio ("the app") is a free daily knowledge app in English and Hebrew, available at {siteUrl} and as an app for Android. It has no ads and no user accounts. This policy explains exactly what data the app uses and why.',
    ],
    sections: [
      {
        heading: 'Summary',
        blocks: [
          [
            'We do not sell or share personal data, show ads, or use tracking cookies.',
            'Your preferences, saved items and streak stay on your device.',
            'Only if you turn on daily notifications do we store a notification token, your language and your time zone, so that we can send them.',
            'We count visits with Cloudflare Web Analytics, which uses no cookies and does not identify you.',
          ],
        ],
      },
      {
        heading: 'Data stored on your device',
        blocks: [
          'The app keeps the following in your browser\'s local storage. It stays on your device and is never sent to us:',
          [
            'your language, theme (light or dark) and text size',
            'the quotes, facts and people you save',
            'your daily streak: how many days in a row you opened the app, and the last date',
            'a copy of recently viewed daily pages, so the app works offline',
            'whether daily notifications are on, and whether you dismissed the invitation to turn them on',
          ],
          'You can delete this data at any time by clearing the site\'s data in your browser settings, or the app\'s storage on Android.',
        ],
      },
      {
        heading: 'Daily notifications (optional)',
        blocks: [
          'Notifications are off until you turn them on. When you turn them on, the app:',
          [
            'signs in to Google Firebase with an anonymous account: a random ID that is not linked to your name, email address or any other account',
            'gets a push token from Firebase Cloud Messaging: a random identifier that lets us send notifications to this browser or device',
            'stores in Cloud Firestore, a Google Firebase database: the push token, your app language, your time zone (for example Asia/Jerusalem), when the record was created and last updated, and the dates of the last and next notification',
          ],
          'This data is used only to send one notification a day at about 8 AM in your time zone, in your language. Security rules allow each anonymous account to access only its own record, and no one else can read it. When you turn notifications off, the record is deleted and the token is removed. A token that stops working (for example after the app is uninstalled) is deleted automatically.',
          'Google processes this data for us as described in [Privacy and Security in Firebase](https://firebase.google.com/support/privacy).',
        ],
      },
      {
        heading: 'Analytics',
        blocks: [
          'We use [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/) to count visits and see which pages are used. It does not use cookies, local storage or fingerprinting, does not follow you across websites, and only gives us totals such as page views, countries, browsers and device types. See the [Cloudflare privacy policy](https://www.cloudflare.com/privacypolicy/).',
        ],
      },
      {
        heading: 'Hosting',
        blocks: [
          'The app is served by Google Firebase Hosting and GitHub Pages. Like any website, these servers receive the technical information needed to deliver the pages, such as your IP address, browser type and the address requested, and may keep it in short-term logs for security and reliability. We do not use these logs to identify anyone.',
        ],
      },
      {
        heading: 'Where the content comes from',
        blocks: [
          'The daily facts, biographies and Hebrew translations are written in advance by Google Gemini, an AI model, and checked by a second automated AI review. Nothing you do in the app is sent to Gemini. Quotes come from English [Wikiquote](https://en.wikiquote.org) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) and link to their source when one is recorded. AI-written content can contain mistakes; please report them with the flag on each item.',
        ],
      },
      {
        heading: 'Reporting a mistake and sharing',
        blocks: [
          '"Report a mistake" opens a Google Form or a GitHub issue page, filled in with the item\'s date, language, type and text. Nothing is sent until you submit it there, and what you submit is handled under the [Google privacy policy](https://policies.google.com/privacy) or the [GitHub privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).',
          '"Share as image" creates the picture on your device. It is only sent to the app you choose to share it with.',
        ],
      },
      {
        heading: 'Children',
        blocks: [
          'Knowlio is suitable for a general audience. It does not ask for names, email addresses, location, contacts or photos, and does not knowingly collect personal information from children.',
        ],
      },
      {
        heading: 'Security and retention',
        blocks: [
          [
            'All connections use HTTPS.',
            'Notification records are kept while notifications are on, and deleted when you turn them off, when the token stops working, or when you ask us.',
            'Analytics are kept by Cloudflare only as totals.',
          ],
        ],
      },
      {
        heading: 'Your choices',
        blocks: [
          'You can turn notifications off at any time in Settings, which deletes the stored record. You can clear everything stored on your device from your browser or device settings. To ask about or delete any data, contact us at {contact}; we answer within 30 days.',
        ],
      },
      {
        heading: 'Changes to this policy',
        blocks: ['If this policy changes, we will update this page and its date.'],
      },
      {
        heading: 'Contact',
        blocks: ['{contact}'],
      },
    ],
  },
};

export default pages;
