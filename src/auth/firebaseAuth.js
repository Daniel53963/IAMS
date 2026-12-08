'use strict';
const crypto = require('crypto');
const { getAdmin } = require('../firebaseAdmin');
const { unauthorized, conflict } = require('../utils/errors');

function create() {
  const auth = getAdmin().auth();
  return {
    // Suspension is enforced on EVERY request by src/middleware/auth.js (profile status), so old tokens
    // of a suspended user are refused immediately without an extra Firebase call per request.
    async verifyToken(idToken) {
      try {
        const t = await auth.verifyIdToken(idToken);
        return { uid: t.uid, email: t.email || null };
      } catch (e) {
        throw unauthorized();
      }
    },
    // Creates the login account with a random password nobody sees.
    // The person sets their own password through "Forgot password".
    async createUser({ email, name }) {
      try {
        const u = await auth.createUser({
          email,
          displayName: name,
          password: crypto.randomBytes(24).toString('base64url'),
          emailVerified: false,
        });
        return u.uid;
      } catch (e) {
        if (e.code === 'auth/email-already-exists') throw conflict('That email is already registered.', 'EMAIL_EXISTS');
        throw e;
      }
    },
    async setDisabled(uid, disabled) {
      await auth.updateUser(uid, { disabled });
      if (disabled) await auth.revokeRefreshTokens(uid);
    },
    async deleteUser(uid) {
      await auth.deleteUser(uid).catch(() => {});
    },
  };
}

module.exports = { create };
