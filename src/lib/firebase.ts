import { initializeApp, type FirebaseApp } from 'firebase/app';
import { browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

import project from '../../firebase-project.json';

const env = import.meta.env;

// PayUp's Firebase web config. These values are public by design (every browser downloads
// them); access to data is controlled by firestore.rules. VITE_FIREBASE_* env vars override
// them, e.g. to point a fork at another project or the emulators at a demo project.
const DEFAULTS = {
  apiKey: 'AIzaSyDNSRbHToHBSJL4cyMwFXrBqgsxMoBUTUc',
  authDomain: 'payup-96c04.firebaseapp.com',
  projectId: project.projectId,
  storageBucket: 'payup-96c04.firebasestorage.app',
  messagingSenderId: '1047840204548',
  appId: '1:1047840204548:web:bd211d26ae5e8654e49251',
};

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || DEFAULTS.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || DEFAULTS.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || DEFAULTS.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || DEFAULTS.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || DEFAULTS.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || DEFAULTS.appId,
};

const useEmulator = env.VITE_USE_EMULATOR === 'true';

export const firebaseConfigured = Boolean(config.apiKey && config.projectId);

let app: FirebaseApp | null = null;
let _auth: Auth | null = null;
let _db: Firestore | null = null;

if (firebaseConfigured) {
  app = initializeApp(config);
  // Not getAuth(): on phones that loads Google's sign-in page and waits for it before anything
  // else can happen, even for people who never sign in. src/data/account.ts loads it when needed.
  _auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
  _db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (useEmulator) {
    const host = location.hostname;
    connectAuthEmulator(_auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(_db, host, 8080);
  }
}

export const auth = _auth as Auth;
export const db = _db as Firestore;
