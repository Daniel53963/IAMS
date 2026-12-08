'use strict';
const auth = require('../auth');
const store = require('../store');
const { unauthorized, forbidden } = require('../utils/errors');

// Reads "Authorization: Bearer <token>", verifies it with Firebase, then loads OUR profile
// for that person. The role always comes from our database, never from the browser.
async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) throw unauthorized('Please sign in.');

  const { uid } = await auth.verifyToken(match[1]);
  const user = await store.get('users', uid);
  if (!user) throw forbidden('This account has no profile on IAMS. Contact your institution admin.');
  if (user.status !== 'ACTIVE') throw forbidden('This account is suspended.');

  if (user.institutionId) {
    const inst = await store.get('institutions', user.institutionId);
    if (!inst || inst.status !== 'ACTIVE') throw forbidden('This institution is not active.');
    req.institution = inst;
  }
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

module.exports = { authenticate, requireRole };
