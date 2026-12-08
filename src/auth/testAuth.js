'use strict';
// Fake login. ONLY for automated tests (config blocks it in production).
// A token looks like "test:<uid>".
const crypto = require('crypto');
const { unauthorized, conflict } = require('../utils/errors');

function create() {
  const emails = new Map(); // email -> uid
  const disabled = new Set();
  return {
    async verifyToken(token) {
      if (!token || !token.startsWith('test:')) throw unauthorized();
      const uid = token.slice(5);
      if (disabled.has(uid)) throw unauthorized();
      return { uid, email: null };
    },
    async createUser({ email }) {
      const key = email.toLowerCase();
      if (emails.has(key)) throw conflict('That email is already registered.', 'EMAIL_EXISTS');
      const uid = 'u_' + crypto.randomBytes(6).toString('hex');
      emails.set(key, uid);
      return uid;
    },
    async setDisabled(uid, d) {
      if (d) disabled.add(uid);
      else disabled.delete(uid);
    },
    async deleteUser(uid) {
      for (const [k, v] of emails) if (v === uid) emails.delete(k);
    },
  };
}

module.exports = { create };
