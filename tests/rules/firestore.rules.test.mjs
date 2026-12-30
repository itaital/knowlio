// Firestore security rules tests. Run against the emulator:
//   npm run test:emulators      (starts the Auth and Firestore emulators, needs Java 21+)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-knowlio';
let env;

const subscription = (overrides = {}) => ({
  token: 'fcm-token-1',
  language: 'he',
  timeZone: 'Asia/Jerusalem',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  nextSendAt: serverTimestamp(),
  ...overrides,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

// Older than the one-minute gap firestore.rules requires between two updates.
const aWhileAgo = () => new Date(Date.now() - 2 * 60 * 1000);

const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const ref = (uid, id = uid) => doc(db(uid), 'pushSubscriptions', id);

async function seed(id, data) {
  await env.withSecurityRulesDisabled((context) =>
    setDoc(doc(context.firestore(), 'pushSubscriptions', id), {
      token: 'fcm-token-1',
      language: 'en',
      timeZone: 'Asia/Jerusalem',
      createdAt: aWhileAgo(),
      updatedAt: aWhileAgo(),
      nextSendAt: aWhileAgo(),
      ...data,
    }),
  );
}

async function backdate(id) {
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), 'pushSubscriptions', id), { updatedAt: aWhileAgo() }),
  );
}

test('a signed-in user creates, reads, updates and deletes their own subscription', async () => {
  await assertSucceeds(setDoc(ref('alice'), subscription()));
  await assertSucceeds(getDoc(ref('alice')));
  await backdate('alice');
  await assertSucceeds(updateDoc(ref('alice'), { token: 'fcm-token-2', language: 'en', timeZone: 'America/New_York', updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(ref('alice')));
});

test('signed-out users and other users have no access', async () => {
  await assertFails(setDoc(ref(null, 'alice'), subscription()));
  await assertFails(setDoc(ref('mallory', 'alice'), subscription()));
  await seed('alice', {});
  await assertFails(getDoc(ref(null, 'alice')));
  await assertFails(getDoc(ref('mallory', 'alice')));
  await assertFails(updateDoc(ref('mallory', 'alice'), { token: 'stolen', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(ref('mallory', 'alice')));
});

test('nobody can list subscriptions, not even their own', async () => {
  await seed('alice', {});
  await assertFails(getDocs(collection(db('alice'), 'pushSubscriptions')));
  await assertFails(getDocs(collection(db(null), 'pushSubscriptions')));
});

test('invalid fields are rejected on create', async () => {
  const invalid = [
    { language: 'fr' },
    { token: '' },
    { token: 'x'.repeat(4097) },
    { token: 42 },
    { timeZone: '../../etc' },
    { timeZone: 'A/'.repeat(40) },
    { createdAt: new Date('2020-01-01') },
    { nextSendAt: new Date('2020-01-01') },
    { updatedAt: new Date('2020-01-01') },
    { lastSentDate: '2099-01-01' },
    { extra: true },
  ];
  for (const overrides of invalid) {
    await assertFails(setDoc(ref('alice'), subscription(overrides)));
  }
  const withoutSchedule = subscription();
  delete withoutSchedule.nextSendAt;
  await assertFails(setDoc(ref('alice'), withoutSchedule));
  for (const [i, timeZone] of ['UTC', 'America/Argentina/Buenos_Aires', 'Etc/GMT+3', 'America/Port-au-Prince'].entries()) {
    await assertSucceeds(setDoc(ref(`user-${i}`), subscription({ timeZone })));
  }
});

test('the schedule belongs to the sender: users cannot change it', async () => {
  await seed('alice', { lastSentDate: '2026-12-24' });
  const now = serverTimestamp();
  await assertFails(updateDoc(ref('alice'), { nextSendAt: now, updatedAt: now }));
  await assertFails(updateDoc(ref('alice'), { lastSentDate: deleteField(), updatedAt: now }));
  await assertFails(updateDoc(ref('alice'), { createdAt: now, updatedAt: now }));
  await assertFails(updateDoc(ref('alice'), { language: 'he' }));
  await assertFails(updateDoc(ref('alice'), { language: 'xx', updatedAt: now }));
  await assertSucceeds(updateDoc(ref('alice'), { language: 'he', updatedAt: now }));
  let stored;
  await env.withSecurityRulesDisabled(async (context) => {
    stored = (await getDoc(doc(context.firestore(), 'pushSubscriptions', 'alice'))).data();
  });
  assert.equal(stored.lastSentDate, '2026-12-24');
  assert.equal(stored.language, 'he');
});

test('a subscription can change at most once a minute', async () => {
  await assertSucceeds(setDoc(ref('alice'), subscription()));
  // Right after creating it.
  await assertFails(updateDoc(ref('alice'), { language: 'en', updatedAt: serverTimestamp() }));
  await backdate('alice');
  await assertSucceeds(updateDoc(ref('alice'), { language: 'en', updatedAt: serverTimestamp() }));
  // Right after the previous change, whatever the field.
  await assertFails(updateDoc(ref('alice'), { language: 'he', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref('alice'), { token: 'fcm-token-2', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref('alice'), { timeZone: 'UTC', updatedAt: serverTimestamp() }));
  // 30 seconds is still too soon.
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), 'pushSubscriptions', 'alice'), { updatedAt: new Date(Date.now() - 30 * 1000) }),
  );
  await assertFails(updateDoc(ref('alice'), { language: 'he', updatedAt: serverTimestamp() }));
});

test('other collections are closed', async () => {
  await assertFails(setDoc(doc(db('alice'), 'content', '2026-12-25'), { text: 'hi' }));
  await assertFails(getDoc(doc(db('alice'), 'users', 'alice')));
});
