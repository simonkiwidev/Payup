// Security-rules tests against the local emulators. Run with: npm run test:rules
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously, signOut } from 'firebase/auth';
import { arrayUnion, connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJECT = 'demo-payup';
const apps: FirebaseApp[] = [];

async function user(name: string, signedIn = true): Promise<{ db: Firestore; uid: string }> {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, name + Math.random());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const cred = await signInAnonymously(auth);
  if (!signedIn) await signOut(auth);
  return { db, uid: cred.user.uid };
}

const ok = (p: Promise<unknown>) => expect(p).resolves.not.toThrow();
const denied = async (p: Promise<unknown>) => {
  await expect(p).rejects.toMatchObject({ code: 'permission-denied' });
};

let alice: { db: Firestore; uid: string };
let bob: { db: Firestore; uid: string };
let gid = '';

beforeAll(async () => {
  alice = await user('alice');
  bob = await user('bob');
});
afterAll(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
});
beforeEach(async () => {
  gid = 'g' + Math.random().toString(36).slice(2);
  const b = writeBatch(alice.db);
  b.set(doc(alice.db, 'groups', gid), { name: 'Trip', createdBy: alice.uid, memberUids: [alice.uid], inviteCode: 'abcdefghij', currency: 'SGD', simplifyDebts: true, archived: false });
  b.set(doc(alice.db, 'groups', gid, 'members', 'm1'), { name: 'Alice', claimedBy: alice.uid });
  await b.commit(); // creating a group with members in one batch must work
});

describe('firestore rules', () => {
  it('blocks signed-out users', async () => {
    const anon = await user('anon', false);
    await denied(getDoc(doc(anon.db, 'groups', gid)));
  });
  it('hides groups from non-members', async () => {
    await denied(getDoc(doc(bob.db, 'groups', gid)));
    await denied(getDoc(doc(bob.db, 'groups', gid, 'members', 'm1')));
    await denied(setDoc(doc(bob.db, 'groups', gid, 'expenses', 'e1'), { amount: 1 }));
  });
  it('lets members read and write subcollections', async () => {
    await ok(setDoc(doc(alice.db, 'groups', gid, 'expenses', 'e1'), { amount: 100, deleted: false }));
    await ok(getDoc(doc(alice.db, 'groups', gid, 'expenses', 'e1')));
    await ok(updateDoc(doc(alice.db, 'groups', gid, 'expenses', 'e1'), { deleted: true }));
  });
  it('lets someone join with the right invite code', async () => {
    const b = writeBatch(bob.db);
    b.set(doc(bob.db, 'joins', `${gid}_${bob.uid}`), { groupId: gid, uid: bob.uid, code: 'abcdefghij' });
    b.update(doc(bob.db, 'groups', gid), { memberUids: arrayUnion(bob.uid) });
    await ok(b.commit());
    await ok(getDoc(doc(bob.db, 'groups', gid, 'members', 'm1')));
  });
  it('refuses a wrong invite code', async () => {
    const b = writeBatch(bob.db);
    b.set(doc(bob.db, 'joins', `${gid}_${bob.uid}`), { groupId: gid, uid: bob.uid, code: 'WRONGWRONG' });
    b.update(doc(bob.db, 'groups', gid), { memberUids: arrayUnion(bob.uid) });
    await denied(b.commit());
  });
  it('refuses joining without proof, or adding someone else', async () => {
    await denied(updateDoc(doc(bob.db, 'groups', gid), { memberUids: arrayUnion(bob.uid) }));
    const b = writeBatch(bob.db);
    b.set(doc(bob.db, 'joins', `${gid}_${bob.uid}`), { groupId: gid, uid: bob.uid, code: 'abcdefghij' });
    b.update(doc(bob.db, 'groups', gid), { memberUids: arrayUnion(bob.uid, 'carol') });
    await denied(b.commit());
  });
  it('stops members changing the invite code or removing others', async () => {
    await denied(updateDoc(doc(alice.db, 'groups', gid), { inviteCode: 'zzzzzzzzzz' }));
    await denied(updateDoc(doc(alice.db, 'groups', gid), { memberUids: [] }));
    await ok(updateDoc(doc(alice.db, 'groups', gid), { name: 'New name' }));
  });
});
