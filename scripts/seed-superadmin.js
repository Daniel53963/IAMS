'use strict';
// Run ONCE:  npm run seed:superadmin
// Creates the platform-owner login (you). Then use "Forgot password" on the login page to set your password.
require('dotenv').config();
const crypto = require('crypto');
const { getAdmin } = require('../src/firebaseAdmin');

(async () => {
  const email = (process.env.SUPERADMIN_EMAIL || '').toLowerCase();
  const name = process.env.SUPERADMIN_NAME || 'Platform Owner';
  if (!email) throw new Error('Set SUPERADMIN_EMAIL in your .env file first.');

  const admin = getAdmin();
  let uid;
  try {
    uid = (await admin.auth().getUserByEmail(email)).uid;
    console.log('Login account already exists, reusing it.');
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    uid = (await admin.auth().createUser({ email, displayName: name, password: crypto.randomBytes(24).toString('base64url') })).uid;
    console.log('Login account created.');
  }
  await admin.firestore().collection('users').doc(uid).set({
    email, name, role: 'SUPER_ADMIN', institutionId: null, status: 'ACTIVE',
    faceDescriptor: null, createdAt: new Date().toISOString(),
  }, { merge: true });
  console.log(`Done. ${email} is now the platform owner. Open the site, click "Forgot password", and set your password.`);
  process.exit(0);
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
