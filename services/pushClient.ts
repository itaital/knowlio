import { type FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { ReCaptchaV3Provider, initializeAppCheck } from 'firebase/app-check';
import {
  type Auth,
  type User,
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  signInAnonymously,
} from 'firebase/auth';
import {
  type Firestore,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore/lite';
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { FIREBASE_APP_CHECK_SITE_KEY, FIREBASE_CONFIG, FIREBASE_VAPID_KEY, USE_FIREBASE_EMULATORS } from '../config';

// Loaded on demand by services/push.ts. One document per anonymous Firebase user:
// pushSubscriptions/{uid} = { token, language, timeZone, createdAt, updatedAt, nextSendAt }.
// firestore.rules only lets a user create, update and delete their own document.

export const SUBSCRIPTIONS_COLLECTION = 'pushSubscriptions';

const EMULATOR_TOKEN_KEY = 'knowlio-push-emulator-token';
const SERVICE_WORKER_TIMEOUT_MS = 10_000;

interface Services {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let services: Services | null = null;

function getServices(): Services {
  if (services) return services;
  if (!FIREBASE_CONFIG) throw new Error('Firebase is not configured');
  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  // Before Auth and Firestore, so their first requests already carry a token (docs/setup.md 6.6).
  if (FIREBASE_APP_CHECK_SITE_KEY && !USE_FIREBASE_EMULATORS) {
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(FIREBASE_APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  const db = getFirestore(app);
  if (USE_FIREBASE_EMULATORS) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  services = { app, auth, db };
  return services;
}

async function signedInUser(auth: Auth): Promise<User> {
  await auth.authStateReady();
  return auth.currentUser ?? (await signInAnonymously(auth)).user;
}

// The app's own service worker (vite-plugin-pwa) also receives the pushes; there is no
// separate firebase-messaging-sw.js.
async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The service worker is not active')), SERVICE_WORKER_TIMEOUT_MS);
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Local emulator testing has no real FCM: a random stand-in token is used.
function emulatorToken(): string {
  let token = localStorage.getItem(EMULATOR_TOKEN_KEY);
  if (!token) {
    token = `emulator-${crypto.randomUUID()}`;
    localStorage.setItem(EMULATOR_TOKEN_KEY, token);
  }
  return token;
}

async function messagingToken(app: FirebaseApp): Promise<string> {
  if (USE_FIREBASE_EMULATORS) return emulatorToken();
  if (!(await isSupported())) throw new Error('Push messaging is not supported in this browser');
  return getToken(getMessaging(app), {
    vapidKey: FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: await serviceWorkerRegistration(),
  });
}

async function deleteMessagingToken(app: FirebaseApp, registration: ServiceWorkerRegistration): Promise<void> {
  // getToken first so the SDK uses this registration instead of looking for firebase-messaging-sw.js.
  const messaging = getMessaging(app);
  await getToken(messaging, { vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: registration });
  await deleteToken(messaging);
}

// The next messagingToken() is a new token instead of the cached one.
async function discardToken(app: FirebaseApp): Promise<void> {
  if (USE_FIREBASE_EMULATORS) {
    localStorage.removeItem(EMULATOR_TOKEN_KEY);
    return;
  }
  try {
    if (await isSupported()) await deleteMessagingToken(app, await serviceWorkerRegistration());
  } catch (error) {
    console.warn('Could not replace the push token', error);
  }
}

// renewIfRemoved: the caller had a subscription. If its document is gone, the sender deleted it
// because FCM refused the token or kept failing (scripts/sendDailyPush.mjs), so a new token is
// stored instead of the same one again.
export async function subscribe({
  language,
  timeZone,
  renewIfRemoved = false,
}: {
  language: string;
  timeZone: string;
  renewIfRemoved?: boolean;
}): Promise<void> {
  const { app, auth, db } = getServices();
  const user = await signedInUser(auth);
  const ref = doc(db, SUBSCRIPTIONS_COLLECTION, user.uid);
  const existing = await getDoc(ref);
  if (!existing.exists() && renewIfRemoved) await discardToken(app);
  const token = await messagingToken(app);
  if (existing.exists()) {
    const data = existing.data();
    if (data.token === token && data.language === language && data.timeZone === timeZone) return;
    await updateDoc(ref, { token, language, timeZone, updatedAt: serverTimestamp() });
  } else {
    await setDoc(ref, {
      token,
      language,
      timeZone,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      // Due at once; the sender sends only between 08:00 and 12:00 local time and
      // otherwise schedules the first notification for the next 08:00.
      nextSendAt: serverTimestamp(),
    });
  }
}

async function removeBrowserSubscription(app: FirebaseApp): Promise<void> {
  if (USE_FIREBASE_EMULATORS) {
    localStorage.removeItem(EMULATOR_TOKEN_KEY);
    return;
  }
  if (!(await isSupported())) return;
  const registration = await serviceWorkerRegistration();
  if (Notification.permission === 'granted') {
    await deleteMessagingToken(app, registration);
  } else {
    await (await registration.pushManager.getSubscription())?.unsubscribe();
  }
}

export async function unsubscribe(): Promise<void> {
  const { app, auth, db } = getServices();
  await auth.authStateReady();
  // Removing the document is what stops the notifications.
  if (auth.currentUser) await deleteDoc(doc(db, SUBSCRIPTIONS_COLLECTION, auth.currentUser.uid));
  try {
    await removeBrowserSubscription(app);
  } catch (error) {
    console.warn('Could not remove the browser push subscription', error);
  }
}
