import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { localDateKey, nextSendTime } from '../../scripts/lib/push.mjs';

// Runs inside `firebase emulators:exec` (npm run test:emulators): the real Firebase client SDK
// signs in anonymously and writes its subscription under firestore.rules; then the sender runs.
const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-knowlio';
const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'}`;
const DOCUMENTS = `${FIRESTORE}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

interface Subscription {
  name: string;
  fields: Record<string, { stringValue?: string; timestampValue?: string }>;
}

// "Bearer owner" bypasses the security rules (emulator only).
async function subscriptions(): Promise<Subscription[]> {
  const response = await fetch(`${DOCUMENTS}/pushSubscriptions`, { headers: { Authorization: 'Bearer owner' } });
  return ((await response.json()).documents ?? []) as Subscription[];
}

// Moves updatedAt two minutes back, past the minimum gap between two changes.
async function backdate(name: string): Promise<void> {
  const updatedAt = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const response = await fetch(`${FIRESTORE}/v1/${name}?updateMask.fieldPaths=updatedAt`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { updatedAt: { timestampValue: updatedAt } } }),
  });
  expect(response.ok).toBe(true);
}

test.beforeEach(async () => {
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
});

test('turn daily notifications on, follow a language change, receive the daily send and turn them off', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/');

  // The invitation banner (Hebrew device) turns notifications on.
  await page.getByRole('button', { name: 'הפעלה' }).click();
  await expect.poll(async () => (await subscriptions()).length).toBe(1);
  const [created] = await subscriptions();
  expect(created.fields.token.stringValue).toMatch(/^emulator-/);
  expect(created.fields.language.stringValue).toBe('he');
  expect(created.fields.timeZone.stringValue).toBe('Asia/Jerusalem');
  expect(created.fields.createdAt.timestampValue).toBe(created.fields.updatedAt.timestampValue);
  expect(created.fields.nextSendAt.timestampValue).toBe(created.fields.createdAt.timestampValue);
  await expect(page.getByRole('button', { name: 'הפעלה' })).toHaveCount(0);

  // The subscription follows the app language. firestore.rules allows one change a minute; the
  // app retries a refused change after that, so the test makes the subscription a minute older.
  await backdate(created.name);
  await page.getByLabel('בחירת שפה').selectOption('en');
  await expect.poll(async () => (await subscriptions())[0]?.fields.language.stringValue).toBe('en');
  const synced = (await subscriptions())[0].fields.updatedAt.timestampValue;

  // A ?lang= link only changes what is shown; the notifications keep the user's own language.
  await page.goto('/?lang=he');
  await expect(page.getByRole('button', { name: 'הגדרות' })).toBeVisible();
  await page.waitForTimeout(1500);
  const [kept] = await subscriptions();
  expect(kept.fields.language.stringValue).toBe('en');
  expect(kept.fields.updatedAt.timestampValue).toBe(synced);
  await page.goto('/');

  // The hourly sender, at 08:30 in Jerusalem, with a stand-in for FCM.
  const sendAt = new Date(nextSendTime(new Date(), 'Asia/Jerusalem').getTime() + 30 * 60 * 1000);
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['scripts/sendDailyPush.mjs', '--fake-messaging', `--now=${sendAt.toISOString()}`],
    { env: { ...process.env, GCLOUD_PROJECT: PROJECT_ID } },
  );
  expect(stdout).toContain('sent: 1 {"en":1}');
  const [sent] = await subscriptions();
  expect(sent.fields.lastSentDate.stringValue).toBe(localDateKey(sendAt, 'Asia/Jerusalem'));

  // Turning notifications off in Settings deletes the subscription.
  await page.getByRole('button', { name: 'Settings' }).click();
  const toggle = page.getByTestId('push-toggle');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect.poll(async () => (await subscriptions()).length).toBe(0);
});
