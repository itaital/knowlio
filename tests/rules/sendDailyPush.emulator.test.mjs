// scripts/sendDailyPush.mjs against the real Firestore emulator (queries, batches, transactions
// and field deletes of the Admin SDK), with a stand-in for FCM. Run with: npm run test:emulators
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createFakeMessaging, runDailyPush } from '../../scripts/sendDailyPush.mjs';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-knowlio';
let app;
let db;

before(() => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'run with the Firestore emulator (npm run test:emulators)');
  app = initializeApp({ projectId: PROJECT_ID }, 'push-test');
  db = getFirestore(app);
});
after(() => deleteApp(app));

test('daily push run against the emulator', async () => {
  const collection = db.collection('pushSubscriptions');
  for (const doc of (await collection.get()).docs) await doc.ref.delete();

  const contentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-push-'));
  fs.writeFileSync(
    path.join(contentDir, '2026-12-25.json'),
    JSON.stringify({ languages: { he: { interestingKnowledge: [{ title: 'כרישים קדמו לעצים' }] } } }),
  );
  const now = new Date('2026-12-25T06:30:00Z'); // 08:30 in Jerusalem, 01:30 in New York
  const due = new Date('2026-12-25T06:00:00Z');
  await collection.doc('jerusalem').set({ token: 'ok-1', language: 'he', timeZone: 'Asia/Jerusalem', nextSendAt: due, lastSentDate: '2026-12-24' });
  await collection.doc('newyork').set({ token: 'ok-2', language: 'en', timeZone: 'America/New_York', nextSendAt: due });
  await collection.doc('expired').set({ token: 'invalid-1', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: due });
  await collection.doc('later').set({ token: 'ok-3', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: new Date('2026-12-26T06:00:00Z') });

  const messaging = createFakeMessaging();
  const stats = await runDailyPush({ db, messaging, FieldValue, now, contentDir, log: () => {} });
  assert.deepEqual([stats.due, stats.sent, stats.rescheduled, stats.invalidTokens], [3, 1, 1, 1]);

  const he = messaging.sent.find((message) => message.token === 'ok-1');
  assert.deepEqual(he.data, { type: 'daily', lang: 'he', date: '2026-12-25', topic: 'כרישים קדמו לעצים' });

  const jerusalem = (await collection.doc('jerusalem').get()).data();
  assert.equal(jerusalem.lastSentDate, '2026-12-25');
  assert.equal(jerusalem.nextSendAt.toDate().toISOString(), '2026-12-26T06:00:00.000Z');
  assert.equal((await collection.doc('newyork').get()).get('nextSendAt').toDate().toISOString(), '2026-12-25T13:00:00.000Z');
  assert.equal((await collection.doc('expired').get()).exists, false);
  assert.equal((await collection.doc('later').get()).get('lastSentDate'), undefined);

  // Temporary FCM failures are retried by the next run, and nobody gets two notifications a day.
  const failing = {
    sendEach: async (messages) => ({
      responses: messages.map(() => ({ success: false, error: Object.assign(new Error('busy'), { code: 'messaging/server-unavailable' }) })),
    }),
  };
  await collection.doc('retry').set({ token: 'ok-4', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: due });
  const failed = await runDailyPush({ db, messaging: failing, FieldValue, now, contentDir, log: () => {} });
  assert.equal(failed.failed, 1);
  const retry = (await collection.doc('retry').get()).data();
  assert.equal(retry.lastSentDate, undefined);

  const later = new Date('2026-12-25T07:30:00Z');
  const retried = await runDailyPush({ db, messaging, FieldValue, now: later, contentDir, log: () => {} });
  assert.equal(retried.sent, 1);
  const third = await runDailyPush({ db, messaging, FieldValue, now: later, contentDir, log: () => {} });
  assert.equal(third.sent, 0);
});

test('a subscription deleted during a run does not stop the run for the others', async () => {
  const collection = db.collection('pushSubscriptions');
  for (const doc of (await collection.get()).docs) await doc.ref.delete();
  const contentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-push-'));
  const now = new Date('2026-12-25T06:30:00Z');
  const due = new Date('2026-12-25T06:00:00Z');
  await collection.doc('stays').set({ token: 'ok-1', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: due });
  await collection.doc('leaves').set({ token: 'ok-2', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: due });
  await collection.doc('flaky').set({ token: 'ok-3', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: due });

  // The user of "leaves" turns notifications off between the read and the batch commit; the
  // user of "flaky" while FCM answers with a temporary error.
  const realBatch = db.batch.bind(db);
  const racingDb = Object.create(db, {
    batch: {
      value: () => {
        const batch = realBatch();
        const commit = batch.commit.bind(batch);
        batch.commit = async () => {
          await collection.doc('leaves').delete();
          return commit();
        };
        return batch;
      },
    },
  });
  const sent = [];
  const messaging = {
    async sendEach(messages) {
      sent.push(...messages.map((message) => message.token));
      await collection.doc('flaky').delete();
      return {
        responses: messages.map((message) =>
          message.token === 'ok-3'
            ? { success: false, error: Object.assign(new Error('busy'), { code: 'messaging/server-unavailable' }) }
            : { success: true },
        ),
      };
    },
  };
  const stats = await runDailyPush({ db: racingDb, messaging, FieldValue, now, contentDir, log: () => {} });
  assert.deepEqual([stats.due, stats.sent, stats.unsubscribed, stats.failed], [3, 1, 1, 1]);
  assert.deepEqual(sent.sort(), ['ok-1', 'ok-3']);
  assert.equal((await collection.doc('stays').get()).get('lastSentDate'), '2026-12-25');
  // Never brought back.
  assert.equal((await collection.doc('leaves').get()).exists, false);
  assert.equal((await collection.doc('flaky').get()).exists, false);
});
