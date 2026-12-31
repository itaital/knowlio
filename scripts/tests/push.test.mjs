import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildMessage,
  dailyTopic,
  isInvalidTokenError,
  localDateKey,
  nextSendTime,
  planDelivery,
  planRetry,
} from '../lib/push.mjs';
import { createFakeMessaging, runDailyPush } from '../sendDailyPush.mjs';

const sub = (overrides = {}) => ({ token: 'token-a', language: 'he', timeZone: 'Asia/Jerusalem', ...overrides });

test('sends between 08:00 and 12:00 local time, once per local day', () => {
  // 06:30 UTC = 08:30 in Jerusalem (winter, UTC+2).
  const now = new Date('2026-12-25T06:30:00Z');
  const plan = planDelivery(sub(), now);
  assert.equal(plan.action, 'send');
  assert.equal(plan.localDate, '2026-12-25');
  assert.equal(plan.language, 'he');
  assert.equal(plan.nextSendAt.toISOString(), '2026-12-26T06:00:00.000Z');

  const again = planDelivery(sub({ lastSentDate: '2026-12-25' }), now);
  assert.equal(again.action, 'reschedule');
  assert.equal(again.nextSendAt.toISOString(), '2026-12-26T06:00:00.000Z');
});

test('before 08:00 waits for today; after the window waits for tomorrow', () => {
  const early = planDelivery(sub({ timeZone: 'America/New_York' }), new Date('2026-12-25T10:00:00Z')); // 05:00
  assert.deepEqual([early.action, early.nextSendAt.toISOString()], ['reschedule', '2026-12-25T13:00:00.000Z']);

  const late = planDelivery(sub({ timeZone: 'America/New_York' }), new Date('2026-12-25T20:00:00Z')); // 15:00
  assert.deepEqual([late.action, late.nextSendAt.toISOString()], ['reschedule', '2026-12-26T13:00:00.000Z']);
});

test('follows daylight saving time and half-hour time zones', () => {
  // New York switches to UTC-4 on 2027-03-14: 08:00 is 13:00 UTC before and 12:00 UTC after.
  assert.equal(nextSendTime(new Date('2027-03-13T14:00:00Z'), 'America/New_York').toISOString(), '2027-03-14T12:00:00.000Z');
  // Kolkata is UTC+5:30.
  assert.equal(nextSendTime(new Date('2026-12-25T00:00:00Z'), 'Asia/Kolkata').toISOString(), '2026-12-25T02:30:00.000Z');
  // Kiribati (UTC+14) is already on the next day.
  assert.equal(localDateKey(new Date('2026-12-25T19:00:00Z'), 'Pacific/Kiritimati'), '2026-12-26');
});

test('unusable subscriptions are deleted; unknown languages fall back to English', () => {
  const now = new Date('2026-12-25T06:30:00Z');
  assert.equal(planDelivery(sub({ timeZone: 'Mars/Olympus' }), now).action, 'delete');
  assert.equal(planDelivery(sub({ token: '' }), now).action, 'delete');
  assert.equal(planDelivery(sub({ language: 'fr' }), now).language, 'en');
});

test('message is a data message with a Web Push topic and TTL', () => {
  const bundle = { languages: { he: { interestingKnowledge: [{ title: '  הכרישים   עתיקים ' }] } } };
  const message = buildMessage({ token: 't', language: 'he', localDate: '2026-12-25', topic: dailyTopic(bundle, 'he') });
  assert.deepEqual(message.data, { type: 'daily', lang: 'he', date: '2026-12-25', topic: 'הכרישים עתיקים' });
  assert.equal(message.webpush.headers.Topic, 'knowlio-daily');
  assert.equal(message.webpush.headers.TTL, '21600');
  assert.equal(dailyTopic(null, 'en'), '');
});

test('only token errors count as invalid tokens', () => {
  assert.equal(isInvalidTokenError({ code: 'messaging/registration-token-not-registered' }), true);
  assert.equal(isInvalidTokenError({ code: 'messaging/invalid-argument', message: 'The registration token is not valid' }), true);
  assert.equal(isInvalidTokenError({ code: 'messaging/invalid-argument', message: 'Invalid TTL' }), false);
  assert.equal(isInvalidTokenError({ code: 'messaging/internal-error' }), false);
});

test('a failing send is retried, but not for ever', () => {
  const now = new Date('2026-12-25T06:30:00Z');
  const tomorrow = new Date('2026-12-26T06:00:00Z');
  const since = new Date('2026-12-23T06:30:00Z');
  const busy = { code: 'messaging/server-unavailable' };
  const refused = { code: 'messaging/third-party-auth-error' };

  // Temporary errors: the next hourly run tries again.
  assert.deepEqual(planRetry({}, busy, now, tomorrow), {
    action: 'retry',
    nextSendAt: new Date('2026-12-25T06:30:01Z'),
    sendFailures: 1,
    failingSince: now,
  });
  assert.equal(planRetry({ sendFailures: 8, failingSince: since }, busy, now, tomorrow).action, 'retry');
  // Other errors would fail again within the hour: tomorrow's send tries again, the third in a row gives up.
  assert.deepEqual(planRetry({}, refused, now, tomorrow), { action: 'retry', nextSendAt: tomorrow, sendFailures: 1, failingSince: now });
  assert.deepEqual(planRetry({ sendFailures: 1, failingSince: since }, refused, now, tomorrow).sendFailures, 2);
  assert.equal(planRetry({ sendFailures: 2, failingSince: { toDate: () => since } }, refused, now, tomorrow).action, 'drop');
  assert.equal(planRetry({ sendFailures: 2, failingSince: since }, undefined, now, tomorrow).action, 'drop');
  // Whatever the error: nothing delivered for a week.
  assert.equal(planRetry({ sendFailures: 3, failingSince: new Date('2026-12-18T06:30:00Z') }, busy, now, tomorrow).action, 'drop');
});

// What the Admin SDK throws when update() finds no document (gRPC status 5).
const notFound = (id) => Object.assign(new Error(`5 NOT_FOUND: no entity to update: ${id}`), { code: 5 });

// Minimal in-memory stand-in for the parts of the Admin SDK Firestore that runDailyPush uses.
// Like Firestore, update() needs the document to exist and a batch is all or nothing.
function fakeFirestore(docs) {
  const store = new Map(Object.entries(docs).map(([id, data]) => [id, { ...data }]));
  const DELETE = Symbol('delete');
  const ref = (id) => ({
    id,
    async delete() {
      store.delete(id);
    },
    async update(patch) {
      const current = store.get(id);
      if (!current) throw notFound(id);
      for (const [key, value] of Object.entries(patch)) {
        if (value === DELETE) delete current[key];
        else current[key] = value;
      }
    },
  });
  const snapshot = (id) => ({ id, ref: ref(id), exists: store.has(id), data: () => ({ ...store.get(id) }), get: (key) => store.get(id)?.[key] });
  const query = (limit = Infinity, after = null, cutoff = null) => ({
    where: (_field, _op, value) => query(limit, after, value),
    orderBy: () => query(limit, after, cutoff),
    limit: (n) => query(n, after, cutoff),
    startAfter: (cursor) => query(limit, cursor, cutoff),
    async get() {
      const ids = [...store.keys()]
        .filter((id) => store.get(id).nextSendAt <= cutoff)
        .sort((a, b) => store.get(a).nextSendAt - store.get(b).nextSendAt || a.localeCompare(b));
      const start = after ? ids.indexOf(after.id) + 1 : 0;
      const docsOut = ids.slice(start, start + limit).map(snapshot);
      return { empty: docsOut.length === 0, size: docsOut.length, docs: docsOut };
    },
  });
  return {
    store,
    FieldValue: { delete: () => DELETE },
    db: {
      collection: () => query(),
      batch() {
        const ops = [];
        return {
          update: (r, patch) => ops.push({ id: r.id, run: () => r.update(patch), mustExist: true }),
          delete: (r) => ops.push({ id: r.id, run: () => store.delete(r.id) }),
          commit: async () => {
            const missing = ops.find((op) => op.mustExist && !store.has(op.id));
            if (missing) throw notFound(missing.id);
            for (const op of ops) await op.run();
          },
        };
      },
      async runTransaction(fn) {
        return fn({ get: async (r) => snapshot(r.id), delete: (r) => store.delete(r.id) });
      },
    },
  };
}

test('runDailyPush sends due subscriptions, reschedules the rest and removes invalid tokens', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-push-'));
  fs.writeFileSync(
    path.join(dir, '2026-12-25.json'),
    JSON.stringify({ languages: { en: { interestingKnowledge: [{ title: 'Sharks Are Older Than Trees' }] } } }),
  );
  const now = new Date('2026-12-25T06:30:00Z');
  const past = new Date('2026-12-24T00:00:00Z');
  const { db, store, FieldValue } = fakeFirestore({
    jerusalem: { token: 'ok-1', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: past },
    newYork: { token: 'ok-2', language: 'he', timeZone: 'America/New_York', nextSendAt: past },
    gone: { token: 'invalid-1', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: past },
    broken: { token: 'ok-3', language: 'en', timeZone: 'Nowhere/City', nextSendAt: past },
    future: { token: 'ok-4', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: new Date('2026-12-26T06:00:00Z') },
  });
  const messaging = createFakeMessaging();

  const stats = await runDailyPush({ db, messaging, FieldValue, now, contentDir: dir, log: () => {} });

  assert.deepEqual(
    { due: stats.due, sent: stats.sent, rescheduled: stats.rescheduled, deleted: stats.deleted, invalid: stats.invalidTokens },
    { due: 4, sent: 1, rescheduled: 1, deleted: 1, invalid: 1 },
  );
  assert.deepEqual(messaging.sent.map((m) => m.token).sort(), ['invalid-1', 'ok-1']);
  assert.equal(messaging.sent.find((m) => m.token === 'ok-1').data.topic, 'Sharks Are Older Than Trees');
  assert.equal(store.get('jerusalem').lastSentDate, '2026-12-25');
  assert.equal(store.get('jerusalem').nextSendAt.toISOString(), '2026-12-26T06:00:00.000Z');
  assert.equal(store.get('newYork').nextSendAt.toISOString(), '2026-12-25T13:00:00.000Z');
  assert.equal(store.has('gone'), false);
  assert.equal(store.has('broken'), false);
  assert.equal(store.get('future').lastSentDate, undefined);

  // A second run in the same hour sends nothing.
  const second = await runDailyPush({ db, messaging, FieldValue, now, contentDir: dir, log: () => {} });
  assert.equal(second.sent, 0);
});

test('a token FCM keeps refusing is removed after the third morning; a temporary failure is retried within the hour', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-push-'));
  const past = new Date('2026-12-24T00:00:00Z');
  const subscription = (token) => ({ token, language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: past });
  const { db, store, FieldValue } = fakeFirestore({ junk: subscription('junk'), flaky: subscription('flaky') });
  let flakyFails = true;
  const sent = [];
  const messaging = {
    async sendEach(messages) {
      const fail = (message, code) => ({ success: false, error: Object.assign(new Error(message), { code }) });
      return {
        responses: messages.map(({ token }) => {
          sent.push(token);
          // A junk token FCM does not call an invalid registration token.
          if (token === 'junk') return fail('Request contains an invalid argument.', 'messaging/invalid-argument');
          return token === 'flaky' && flakyFails ? fail('busy', 'messaging/server-unavailable') : { success: true };
        }),
      };
    },
  };
  const run = (now) => runDailyPush({ db, messaging, FieldValue, now: new Date(now), contentDir: dir, log: () => {} });

  let stats = await run('2026-12-25T06:30:00Z'); // 08:30 in Jerusalem
  assert.deepEqual([stats.sent, stats.failed], [0, 2]);
  assert.equal(store.get('junk').nextSendAt.toISOString(), '2026-12-26T06:00:00.000Z');
  assert.equal(store.get('junk').lastSentDate, undefined);
  assert.equal(store.get('flaky').sendFailures, 1);

  flakyFails = false;
  stats = await run('2026-12-25T07:30:00Z');
  assert.deepEqual([stats.due, stats.sent, stats.failed], [1, 1, 0]);
  assert.equal(store.get('flaky').sendFailures, undefined);
  assert.equal(store.get('flaky').failingSince, undefined);

  stats = await run('2026-12-26T06:30:00Z');
  assert.deepEqual([stats.sent, stats.failed, store.get('junk').sendFailures], [1, 1, 2]);
  stats = await run('2026-12-27T06:30:00Z');
  assert.deepEqual([stats.sent, stats.failed, stats.gaveUp], [1, 0, 1]);
  assert.equal(store.has('junk'), false);
  assert.equal(sent.filter((token) => token === 'junk').length, 3);
  assert.equal(store.get('flaky').lastSentDate, '2026-12-27');
});

test('a subscription deleted during a run is skipped instead of stopping the run', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-push-'));
  const now = new Date('2026-12-25T06:30:00Z');
  const past = new Date('2026-12-24T00:00:00Z');
  const subscription = (token) => ({ token, language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: past });
  const { db, store, FieldValue } = fakeFirestore({ a: subscription('ok-a'), leaves: subscription('ok-leaves'), flaky: subscription('ok-flaky'), z: subscription('ok-z') });
  // "leaves" is deleted between the page read and the commit, "flaky" while FCM answers.
  const batch = db.batch;
  db.batch = () => {
    const real = batch();
    return { ...real, commit: async () => (store.delete('leaves'), real.commit()) };
  };
  const messaging = createFakeMessaging();
  const sendEach = messaging.sendEach.bind(messaging);
  messaging.sendEach = async (messages) => {
    const result = await sendEach(messages);
    store.delete('flaky');
    result.responses = result.responses.map((response, index) =>
      messages[index].token === 'ok-flaky' ? { success: false, error: Object.assign(new Error('busy'), { code: 'messaging/server-unavailable' }) } : response,
    );
    return result;
  };

  const stats = await runDailyPush({ db, messaging, FieldValue, now, contentDir: dir, log: () => {} });

  assert.deepEqual([stats.due, stats.sent, stats.unsubscribed, stats.failed], [4, 2, 1, 1]);
  assert.deepEqual(messaging.sent.map((m) => m.token).sort(), ['ok-a', 'ok-flaky', 'ok-z']);
  assert.equal(store.get('a').lastSentDate, '2026-12-25');
  assert.equal(store.get('z').lastSentDate, '2026-12-25');
  assert.equal(store.has('leaves'), false);
  assert.equal(store.has('flaky'), false);
});

test('errors other than a deleted subscription still stop the run', async () => {
  const past = new Date('2026-12-24T00:00:00Z');
  const { db, FieldValue } = fakeFirestore({ a: { token: 'ok-a', language: 'en', timeZone: 'Asia/Jerusalem', nextSendAt: past } });
  db.batch = () => ({ update() {}, delete() {}, commit: async () => { throw Object.assign(new Error('7 PERMISSION_DENIED'), { code: 7 }); } });
  await assert.rejects(
    runDailyPush({ db, messaging: createFakeMessaging(), FieldValue, now: new Date('2026-12-25T06:30:00Z'), contentDir: os.tmpdir(), log: () => {} }),
    /PERMISSION_DENIED/,
  );
});
