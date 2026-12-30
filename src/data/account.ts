import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  type AuthError,
  type PopupRedirectResolver,
  type User,
} from 'firebase/auth';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { prefs } from '../lib/prefs';
import { restoreMembership } from './api';

/**
 * Optional accounts. Everyone starts as an anonymous device. Signing in with Google or
 * email either *links* that anonymous user (same uid, nothing moves) or, if the account
 * already exists (made on another device), signs into it and moves this device's groups
 * across by re-joining them and re-claiming the same members.
 */

// One shared copy of Firebase's pop-up helper, so it can be loaded ahead of the tap: iPhones block
// a pop-up that opens too long after the tap. (Firebase makes its copy with `new`, which returns ours.)
type PopupHelper = { _initialize: (a: typeof auth) => Promise<unknown> };
const popupHelper = new (browserPopupRedirectResolver as unknown as new () => PopupHelper)();
const popups = function () {
  return popupHelper;
} as unknown as PopupRedirectResolver;
// Firebase checks `instanceof` the second time it's used
(popups as unknown as { prototype: object }).prototype = Object.getPrototypeOf(popupHelper) as object;

/** Get Google sign-in ready in the background; call it when a "Continue with Google" button is shown. */
export function prepareGoogleSignIn() {
  popupHelper._initialize(auth).catch(() => {});
}

export interface Membership {
  groupId: string;
  inviteCode: string;
  memberId: string;
}

export type AccountResult = { ok: true; moved: number; failed: number } | { ok: false; error: string };

function message(e: unknown): string {
  const code = (e as AuthError)?.code ?? '';
  switch (code) {
    case 'auth/invalid-email':
      return 'That email address doesn’t look right.';
    case 'auth/missing-password':
    case 'auth/weak-password':
      return 'Use a password with at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return 'Wrong email or password.';
    case 'auth/too-many-requests':
      return 'Too many tries. Wait a minute and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return 'You’re offline. Signing in needs a connection.';
    case 'auth/unauthorized-domain':
      return 'This website isn’t on the Firebase authorised domains list yet.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method isn’t turned on in Firebase yet.';
    case 'auth/requires-recent-login':
      return 'Please sign out and in again, then retry.';
    default:
      return (e as Error)?.message || 'Something went wrong.';
  }
}

/** Move this device's groups to the account we just signed into. */
async function moveMemberships(list: Membership[]): Promise<{ moved: number; failed: number }> {
  let moved = 0;
  let failed = 0;
  const uid = auth.currentUser?.uid;
  for (const m of list) {
    try {
      // if the account already has someone claimed in this group, keep that
      const mine = uid ? await getDocs(query(collection(db, 'groups', m.groupId, 'members'), where('claimedBy', '==', uid), limit(1))).catch(() => null) : null;
      if (mine && !mine.empty) continue;
      await restoreMembership(m.groupId, m.inviteCode, m.memberId);
      moved++;
    } catch (e) {
      console.error('move membership', m, e);
      failed++;
    }
  }
  return { moved, failed };
}

function afterSignIn(user: User | null) {
  if (user?.displayName && !prefs.getName()) prefs.setName(user.displayName.split(' ')[0]);
}

export async function signInWithGoogle(memberships: Membership[]): Promise<AccountResult> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cur = auth.currentUser;
  try {
    if (cur?.isAnonymous) {
      try {
        const r = await linkWithPopup(cur, provider, popups);
        afterSignIn(r.user);
        return { ok: true, moved: 0, failed: 0 };
      } catch (e) {
        const code = (e as AuthError).code;
        if (code !== 'auth/credential-already-in-use' && code !== 'auth/email-already-in-use') throw e;
        // this Google account is already used on another device: switch to it and bring groups along
        const cred = GoogleAuthProvider.credentialFromError(e as AuthError);
        const r = cred ? await signInWithCredential(auth, cred) : await signInWithPopup(auth, provider, popups);
        afterSignIn(r.user);
        return { ok: true, ...(await moveMemberships(memberships)) };
      }
    }
    const r = await signInWithPopup(auth, provider, popups);
    afterSignIn(r.user);
    return { ok: true, ...(await moveMemberships(memberships)) };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

/** Create an email account. An anonymous device keeps its uid (and groups). */
export async function createEmailAccount(email: string, password: string): Promise<AccountResult> {
  const cur = auth.currentUser;
  try {
    const cred = EmailAuthProvider.credential(email.trim(), password);
    const r = cur?.isAnonymous ? await linkWithCredential(cur, cred) : await createUserWithEmailAndPassword(auth, email.trim(), password);
    sendEmailVerification(r.user).catch(() => undefined);
    return { ok: true, moved: 0, failed: 0 };
  } catch (e) {
    if ((e as AuthError).code === 'auth/email-already-in-use' || (e as AuthError).code === 'auth/credential-already-in-use') {
      return { ok: false, error: 'There’s already an account with that email. Choose “Sign in” instead.' };
    }
    return { ok: false, error: message(e) };
  }
}

/** Sign in to an existing email account and bring this device's groups along. */
export async function signInWithEmail(email: string, password: string, memberships: Membership[]): Promise<AccountResult> {
  try {
    const r = await signInWithEmailAndPassword(auth, email.trim(), password);
    afterSignIn(r.user);
    return { ok: true, ...(await moveMemberships(memberships)) };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function resetPassword(email: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

/** Sign out. The app then continues as a fresh anonymous device with no groups. */
export async function signOut() {
  prefs.setRecoveryMap({});
  await fbSignOut(auth);
}
