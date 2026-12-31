# Daily push notifications

One notification a day at about 08:00 in each subscriber's own time zone, in the language they use in the app, at most once per local day. Opt-in only. Setup steps: [setup.md, step 6](setup.md#6-daily-push-notifications).

```text
Browser (opt-in in the banner or Settings)
  ├─ Notification.requestPermission()
  ├─ Firebase Anonymous Auth ──────────────> uid
  ├─ FCM getToken(VAPID key, the app's own service worker) ──> token
  └─ Firestore pushSubscriptions/{uid} = { token, language, timeZone, createdAt, updatedAt, nextSendAt }

GitHub Actions, every hour (daily-push.yml ─> scripts/sendDailyPush.mjs, Firebase Admin SDK)
  ├─ query pushSubscriptions where nextSendAt <= now
  ├─ for each: 08:00-12:00 local and not sent today? ─> send; otherwise reschedule to the next 08:00
  ├─ write lastSentDate + nextSendAt BEFORE sending (never twice a day)
  ├─ FCM sendEach (data message, 500 per call)
  └─ delete subscriptions whose token is invalid or keeps failing

Service worker (service-worker.ts) ── push event ──> localized notification ── click ──> opens/focuses the app
```

## Pieces

| File | Role |
| --- | --- |
| `services/push.ts` | Small, always loaded: availability (configured, browser support, iOS Home Screen), opt-in/out, resync |
| `services/pushClient.ts` | Firebase SDK (Auth, Firestore lite, Messaging). A separate chunk downloaded only when push is used, and not precached |
| `hooks/usePushControls.ts`, `components/NotificationBanner.tsx`, `components/SettingsDialog.tsx` | The invitation banner and the on/off switch |
| `service-worker.ts` | `push` and `notificationclick` handlers. There is only one service worker (vite-plugin-pwa); no `firebase-messaging-sw.js` |
| `firestore.rules`, `firestore.indexes.json` | Security rules and index settings, deployed by `publish-site.yml` |
| `scripts/lib/push.mjs` | Scheduling and message rules (no I/O, unit tested) |
| `scripts/sendDailyPush.mjs` | The sender (Firestore queries, FCM, cleanup) |
| `.github/workflows/daily-push.yml` | Runs the sender at minute 7 of every hour |

## The subscription document

`pushSubscriptions/{uid}`, one per anonymous Firebase user (one browser or installed app):

| Field | Written by | Meaning |
| --- | --- | --- |
| `token` | app | FCM registration token (≤ 4096 characters) |
| `language` | app | `en` or `he` |
| `timeZone` | app | IANA time zone, for example `Asia/Jerusalem` |
| `createdAt`, `updatedAt` | app | server timestamps |
| `nextSendAt` | app (creation), then sender | when the sender next looks at this document; the sender only reads due documents |
| `lastSentDate` | sender | local date (`YYYY-MM-DD`) of the last notification |
| `sendFailures`, `failingSince` | sender | failed sends in a row and the time of the first one; removed again by the next successful send |

Nothing else is stored: no name, email, IP address or device details.

## Security rules

[`firestore.rules`](../firestore.rules) (tested against the emulator in `tests/rules/`):

- A signed-in (anonymous) user can get, create, update and delete only `pushSubscriptions/<their uid>`. Nobody can list the collection or read another document.
- Create must contain exactly the six fields above with valid values, and the three timestamps must be the server time of the request.
- Update may only change `token`, `language`, `timeZone` and `updatedAt`. The schedule (`nextSendAt`, `lastSentDate`) belongs to the sender, which uses the Admin SDK (the rules do not apply to it).
- At most one update a minute (`updatedAt` must be more than a minute old), so one user cannot spend the free daily write quota. Together with App Check ([setup.md 6.7](setup.md#67-app-check-and-a-usage-alert-recommended)) this keeps scripted clients out.
- Every other path is closed.

`firestore.indexes.json` turns off indexing of `token` (it is never queried). `nextSendAt` uses the automatic single-field index.

## Sending rules

- **Window**: a subscription is sent between 08:00 and 12:00 local time. GitHub's hourly schedule can be late or skip a run; the window lets a later run catch up, while a run after 12:00 waits for the next morning rather than notifying in the afternoon.
- **Once per local day**: `lastSentDate` and the next `nextSendAt` are written before the send. If FCM reports an error, they are rolled back so the subscription is tried again.
- **Retries**: a temporary FCM error (`server-unavailable`, `internal-error`, `unknown-error`, rate limits, network errors) is tried again by the next hourly run, still within the window. Any other error would only fail again, so the next try is the next morning's send.
- **Daylight saving time and odd offsets** (for example India, UTC+5:30) are handled with the IANA time zone database, see `nextSendTime()`.
- **Invalid tokens** (`registration-token-not-registered`, `invalid-registration-token`) delete the subscription, but only if the app has not saved a new token meanwhile. A subscription with an unknown time zone or no token is deleted too.
- **Tokens that keep failing** (a junk token FCM does not report as invalid, a broken push endpoint) are not retried for ever: the sender counts failed sends in a row (`sendFailures`, `failingSince`) and deletes the subscription, again only if the token is unchanged, after 3 failures in a row when the last error is not temporary, or after 7 days without any delivery (`MAX_SEND_FAILURES`, `MAX_FAILING_DAYS` in `scripts/lib/push.mjs`). One successful send resets the count. A long FCM outage would therefore remove subscriptions after a week; the app creates them again with a new token (below).
- **Message**: an FCM data message `{ type: 'daily', lang, date, topic }`, where `topic` is the title of the day's first fact in that language. The service worker writes the text from the app's dictionaries ("✨ Your daily knowledge is ready: <topic>" / Hebrew), so it is always in the subscriber's language and right-to-left for Hebrew. Web Push `Topic` and a 6-hour TTL make an undelivered older notification replaced or dropped instead of arriving late.
- **Concurrency**: the workflow's `concurrency` group never runs two senders at once.
- **Turned off during a run**: a subscription deleted after the sender read it is skipped (no notification, never recreated); the rest of the page is written one document at a time, so the run continues for everyone else.

The log shows only counts (due, sent per language, rescheduled, removed, removed after repeated failures, failed), never tokens. A run where every send failed fails the workflow, so the problem shows in the Actions tab.

## Keeping the subscription current

`syncPush()` runs on app start and on every language change. It updates the document when the language or time zone changed, at least every 7 days (FCM tokens can rotate), and deletes the subscription when the browser permission was revoked. An update refused because the last one was less than a minute ago (for example two language changes in a row) is tried once more after 65 seconds; if that fails too, the next app start or language change tries again. If the document is gone although notifications are on, the sender removed it because FCM refused the token: the app deletes that token, gets a new one and creates the document again, instead of storing the refused token a second time. Turning the switch off deletes the document, then deletes the FCM token.

## iOS

Safari on iPhone and iPad (iOS 16.4+) offers Web Push only to web apps added to the Home Screen. In the browser the app shows "add Knowlio to your Home Screen" instead of the switch.

## Testing

| Command | What it covers |
| --- | --- |
| `npm run test:scripts` | `scripts/tests/push.test.mjs`: window, DST, half-hour zones, message format, invalid-token detection, the retry limit, full runs on an in-memory database |
| `npm test` (e2e) | the built service worker receives an FCM-shaped push (DevTools protocol) and shows the Hebrew RTL notification |
| `npm run test:emulators` | needs **Java 25+** (firebase-tools 16, installed from its own lock file with `npm run tools:firebase`). Starts the Auth and Firestore emulators of the demo project `demo-knowlio`, then: rules tests (`tests/rules/`), the sender against the real emulator, and the whole browser flow (`tests/emulator-e2e/`: turn on from the banner, language change, sender run with a stand-in for FCM, turn off) using a build made with [`.env.emulator`](../.env.emulator) |

Manual checks against the real project:

- **Actions > Daily push > Run workflow** with **dry run**: FCM validates every due message without sending, and nothing in Firestore changes.
- Locally: `FIREBASE_SERVICE_ACCOUNT='<json>' node scripts/sendDailyPush.mjs --dry-run` (or `--now=2026-01-15T06:30:00Z` to simulate a time).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Settings says "Daily notifications are not available yet" | The build has no Firebase config: set the four `VITE_FIREBASE_*` variables and deploy |
| Switching on shows "Could not update notifications" | Open the browser console. `auth/operation-not-allowed`: enable Anonymous sign-in. `appCheck/...` or `permission-denied` right after enforcing App Check: check the reCAPTCHA domains and `VITE_FIREBASE_APP_CHECK_SITE_KEY`. `permission-denied`: the Firestore rules were not deployed (check the **Deploy Firestore rules and indexes** step). `messaging/token-subscribe-failed`: wrong VAPID key or the FCM API is disabled |
| The deploy step fails with 403 | The service account is missing **Firebase Rules Admin** or **Cloud Datastore Index Admin** |
| Daily push fails with `PERMISSION_DENIED` or `messaging/...-unauthorized` | Missing **Cloud Datastore User** or **Firebase Cloud Messaging API Admin** role |
| The banner never appears | It only appears when push is configured, the browser supports it, the permission was not denied and it was not dismissed ("Not now"). Settings always has the switch |
| No notification on iPhone | Add to Home Screen first (see iOS above) |
