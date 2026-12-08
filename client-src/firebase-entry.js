// Bundled by esbuild into frontend/js/firebase-bundle.js (so the page loads nothing from outside).
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, browserSessionPersistence, signInWithEmailAndPassword,
  signOut as fbSignOut, onAuthStateChanged, sendPasswordResetEmail,
} from 'firebase/auth';

let auth = null;
let readyResolve;
const ready = new Promise((r) => { readyResolve = r; });

window.IAMSAuth = {
  init(config) {
    if (auth) return;
    const app = initializeApp(config);
    // No popup/redirect resolver on purpose: we only use email + password, and this keeps
    // the browser from loading any extra Google scripts.
    // Session persistence: the login ends when the tab/browser is closed (safer on shared devices).
    auth = initializeAuth(app, { persistence: browserSessionPersistence });
    onAuthStateChanged(auth, () => readyResolve());
  },
  async getToken() {
    await ready;
    return auth.currentUser ? auth.currentUser.getIdToken() : null;
  },
  async signIn(email, password) {
    await signInWithEmailAndPassword(auth, email, password);
  },
  async signOut() {
    await fbSignOut(auth);
  },
  async resetPassword(email) {
    await sendPasswordResetEmail(auth, email);
  },
};
