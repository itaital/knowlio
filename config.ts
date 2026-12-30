// Build-time configuration. Every value comes from a VITE_* variable (repository variables in CI,
// .env.local when running locally); a feature whose variables are missing is turned off.
// See docs/setup.md.

const env = import.meta.env;

function clean(value: string | undefined): string {
  return (value ?? '').trim();
}

// Canonical public URL, without a trailing slash (SITE_URL, see vite.config.ts).
export const SITE_URL: string = __SITE_URL__;

export const GITHUB_REPO = 'itaital/knowlio';

// Google Form "pre-filled link" with the placeholders DATE, LANGUAGE, TYPE and TEXT (docs/setup.md).
// Empty: reports open a pre-filled GitHub issue instead.
export const REPORT_FORM_URL = clean(env.VITE_REPORT_FORM_URL);

// Shown on the About and Privacy pages. Empty: the pages point to GitHub issues instead.
export const CONTACT_EMAIL = clean(env.VITE_CONTACT_EMAIL);

export const FIREBASE_PROJECT_ID = clean(env.VITE_FIREBASE_PROJECT_ID) || 'knowlio-app-97a42';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
}

const apiKey = clean(env.VITE_FIREBASE_API_KEY);
const appId = clean(env.VITE_FIREBASE_APP_ID);
const messagingSenderId = clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID);

export const FIREBASE_CONFIG: FirebaseWebConfig | null =
  apiKey && appId && messagingSenderId
    ? {
        apiKey,
        authDomain: `${FIREBASE_PROJECT_ID}.firebaseapp.com`,
        projectId: FIREBASE_PROJECT_ID,
        messagingSenderId,
        appId,
      }
    : null;

export const FIREBASE_VAPID_KEY = clean(env.VITE_FIREBASE_VAPID_KEY);

// Optional Firebase App Check (reCAPTCHA v3 site key): Auth and Firestore requests then carry an
// App Check token, so the project can refuse scripted clients. Empty: App Check is not used.
export const FIREBASE_APP_CHECK_SITE_KEY = clean(env.VITE_FIREBASE_APP_CHECK_SITE_KEY);

// Local testing only: talk to the Auth and Firestore emulators and use a fake push token.
export const USE_FIREBASE_EMULATORS = clean(env.VITE_FIREBASE_EMULATORS) === 'true';

// Daily push notifications need the Firebase web config and the Web Push (VAPID) key.
export const PUSH_CONFIGURED = Boolean(FIREBASE_CONFIG && (FIREBASE_VAPID_KEY || USE_FIREBASE_EMULATORS));
