// Sends the daily push notification to every subscriber whose local time is now between 08:00
// and 12:00 and who has not had one today. Run hourly by .github/workflows/daily-push.yml.
//
//   node scripts/sendDailyPush.mjs [--dry-run] [--now=ISO-8601] [--content-dir=public/content]
//
// Credentials (first match wins):
//   FIRESTORE_EMULATOR_HOST         local Firestore emulator; add --fake-messaging (no real FCM)
//   FIREBASE_SERVICE_ACCOUNT        JSON key of a service account (the GitHub secret)
//   GOOGLE_APPLICATION_CREDENTIALS  path to a JSON key
// Without any of them the script prints a notice and exits successfully.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  SUBSCRIPTIONS_COLLECTION,
  buildMessage,
  dailyTopic,
  isInvalidTokenError,
  planDelivery,
  planRetry,
} from './lib/push.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PROJECT_ID = 'knowlio-app-97a42';
const PAGE_SIZE = 300;
const FCM_BATCH = 500;

function parseArgs(argv) {
  const options = { dryRun: false, fakeMessaging: false, now: new Date(), contentDir: path.join(root, 'public', 'content') };
  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--fake-messaging') options.fakeMessaging = true;
    else if (arg.startsWith('--now=')) options.now = new Date(arg.slice('--now='.length));
    else if (arg.startsWith('--content-dir=')) options.contentDir = path.resolve(arg.slice('--content-dir='.length));
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (Number.isNaN(options.now.getTime())) throw new Error('--now is not a valid date');
  return options;
}

function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function createTopicReader(contentDir) {
  const cache = new Map();
  return async (date, language) => {
    if (!cache.has(date)) {
      cache.set(
        date,
        fs
          .readFile(path.join(contentDir, `${date}.json`), 'utf8')
          .then((text) => JSON.parse(text))
          .catch(() => null),
      );
    }
    return dailyTopic(await cache.get(date), language);
  };
}

// Stand-in for FCM when testing with the emulator: tokens containing "invalid" are rejected
// as unregistered, every other token succeeds.
export function createFakeMessaging(sent = []) {
  return {
    sent,
    async sendEach(messages) {
      const responses = messages.map((message) => {
        sent.push(message);
        if (message.token.includes('invalid')) {
          const error = new Error('Requested entity was not found.');
          error.code = 'messaging/registration-token-not-registered';
          return { success: false, error };
        }
        return { success: true, messageId: `fake-${sent.length}` };
      });
      const successCount = responses.filter((response) => response.success).length;
      return { responses, successCount, failureCount: responses.length - successCount };
    },
  };
}

// gRPC NOT_FOUND: the document was deleted (the user turned notifications off) after it was read.
function isNotFound(error) {
  return error?.code === 5 || error?.code === 'not-found' || /\bNOT_FOUND\b/.test(String(error?.message ?? ''));
}

// Updates the document unless it no longer exists. Never set() with merge: that would bring back
// a subscription the user just deleted. Returns false when the document is gone.
async function updateIfExists(ref, patch) {
  try {
    await ref.update(patch);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

// Writes one page's changes in one batch. A batch is atomic, so a single subscription deleted since
// the page was read fails all of it with NOT_FOUND; then each change is written on its own and the
// deleted subscriptions are skipped. Returns the ids of the documents that are gone.
async function commitPage(db, writes) {
  const batch = db.batch();
  for (const write of writes) {
    if (write.patch) batch.update(write.ref, write.patch);
    else batch.delete(write.ref);
  }
  try {
    await batch.commit();
    return new Set();
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  const gone = new Set();
  for (const write of writes) {
    if (!write.patch) await write.ref.delete();
    else if (!(await updateIfExists(write.ref, write.patch))) gone.add(write.ref.id);
  }
  return gone;
}

// Deletes the subscription unless the app has stored a new token since it was read.
async function deleteIfSameToken(db, ref, token) {
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(ref);
    if (current.exists && current.get('token') === token) transaction.delete(ref);
  });
}

// Processes every due subscription. `db` is an Admin SDK Firestore, `messaging` anything with
// sendEach(messages, dryRun). Returns counts (never tokens) for the log.
export async function runDailyPush({ db, messaging, FieldValue, now = new Date(), contentDir, dryRun = false, log = console.log }) {
  const stats = { due: 0, sent: 0, rescheduled: 0, deleted: 0, invalidTokens: 0, gaveUp: 0, failed: 0, unsubscribed: 0, byLanguage: {} };
  const topicFor = createTopicReader(contentDir);
  const collection = db.collection(SUBSCRIPTIONS_COLLECTION);
  let cursor = null;

  for (;;) {
    let query = collection.where('nextSendAt', '<=', now).orderBy('nextSendAt').limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;
    cursor = page.docs.at(-1);
    stats.due += page.size;

    let deliveries = [];
    const writes = [];
    for (const doc of page.docs) {
      const data = doc.data();
      const plan = planDelivery(data, now);
      if (plan.action === 'delete') {
        stats.deleted++;
        writes.push({ ref: doc.ref });
      } else if (plan.action === 'reschedule') {
        stats.rescheduled++;
        writes.push({ ref: doc.ref, patch: { nextSendAt: plan.nextSendAt } });
      } else {
        // Marked before sending: at most one notification per local day, even if a run is retried.
        const patch = { lastSentDate: plan.localDate, nextSendAt: plan.nextSendAt };
        // Earlier failures are forgotten once a send goes through (a failure below writes them again).
        if (data.sendFailures !== undefined || data.failingSince !== undefined) {
          Object.assign(patch, { sendFailures: FieldValue.delete(), failingSince: FieldValue.delete() });
        }
        writes.push({ ref: doc.ref, patch });
        const topic = await topicFor(plan.localDate, plan.language);
        deliveries.push({ doc, data, plan, message: buildMessage({ token: data.token, ...plan, topic }) });
      }
    }
    if (!dryRun) {
      const gone = await commitPage(db, writes);
      if (gone.size) {
        // Turned off during the run: no notification.
        stats.unsubscribed += gone.size;
        deliveries = deliveries.filter((delivery) => !gone.has(delivery.doc.id));
      }
    }

    for (const group of chunk(deliveries, FCM_BATCH)) {
      const result = await messaging.sendEach(
        group.map((delivery) => delivery.message),
        dryRun,
      );
      for (const [index, response] of result.responses.entries()) {
        const { doc, data, plan } = group[index];
        if (response.success) {
          stats.sent++;
          stats.byLanguage[plan.language] = (stats.byLanguage[plan.language] ?? 0) + 1;
          continue;
        }
        if (isInvalidTokenError(response.error)) {
          stats.invalidTokens++;
          // Only if the app has not stored a new token meanwhile.
          if (!dryRun) await deleteIfSameToken(db, doc.ref, data.token);
          continue;
        }
        const code = response.error?.code ?? 'unknown error';
        const retry = planRetry(data, response.error, now, plan.nextSendAt);
        if (retry.action === 'drop') {
          stats.gaveUp++;
          log(`Send failed (${code}); removing the subscription: ${retry.reason}.`);
          if (!dryRun) await deleteIfSameToken(db, doc.ref, data.token);
          continue;
        }
        stats.failed++;
        log(`Send failed (${code}, ${retry.sendFailures} in a row); will retry ${retry.nextSendAt === plan.nextSendAt ? 'tomorrow' : 'next run'}.`);
        if (!dryRun) {
          await updateIfExists(doc.ref, {
            lastSentDate: data.lastSentDate ?? FieldValue.delete(),
            nextSendAt: retry.nextSendAt,
            sendFailures: retry.sendFailures,
            failingSince: retry.failingSince,
          });
        }
      }
    }
    if (page.size < PAGE_SIZE) break;
  }
  return stats;
}

async function initFirebase(options) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || DEFAULT_PROJECT_ID;
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!emulator && !serviceAccount && !keyFile) return null;

  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const { getMessaging } = await import('firebase-admin/messaging');

  let app;
  if (emulator) {
    app = initializeApp({ projectId });
  } else if (serviceAccount) {
    let parsed;
    try {
      parsed = JSON.parse(serviceAccount);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON (paste the whole key file).');
    }
    app = initializeApp({ credential: cert(parsed), projectId: parsed.project_id || projectId });
  } else {
    app = initializeApp({ credential: applicationDefault(), projectId });
  }

  if (options.fakeMessaging && !emulator) throw new Error('--fake-messaging only works with the Firestore emulator');
  const messaging = options.fakeMessaging ? createFakeMessaging() : getMessaging(app);
  return { db: getFirestore(app), messaging, FieldValue };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const firebase = await initFirebase(options);
  if (!firebase) {
    console.log('::notice::No Firebase credentials (FIREBASE_SERVICE_ACCOUNT); skipping daily push notifications.');
    return;
  }
  const stats = await runDailyPush({ ...firebase, now: options.now, contentDir: options.contentDir, dryRun: options.dryRun });
  console.log(
    `${options.dryRun ? '[dry run] ' : ''}Due: ${stats.due}, sent: ${stats.sent} ${JSON.stringify(stats.byLanguage)}, ` +
      `rescheduled: ${stats.rescheduled}, removed invalid: ${stats.deleted + stats.invalidTokens}, ` +
      `removed after repeated failures: ${stats.gaveUp}, failed: ${stats.failed}`,
  );
  if (stats.failed > 0 && stats.sent === 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
