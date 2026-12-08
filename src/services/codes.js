'use strict';
const crypto = require('crypto');
const config = require('../config');

// A 6-digit code that changes every minute, derived from a per-session secret.
// The lecturer's screen shows it; students must type what they see in the room.
function codeForStep(secret, step) {
  const h = crypto.createHmac('sha256', secret).update(String(step)).digest();
  const n = h.readUInt32BE(0) % 1_000_000;
  return String(n).padStart(6, '0');
}

const currentStep = (now = Date.now()) => Math.floor(now / config.codeStepMs);

function currentCode(secret, now = Date.now()) {
  const step = currentStep(now);
  return { code: codeForStep(secret, step), expiresInSeconds: Math.ceil(((step + 1) * config.codeStepMs - now) / 1000) };
}

// Accepts this minute's code and the previous minute's (so a code typed at :59 still works).
function verifyCode(secret, input, now = Date.now()) {
  if (typeof input !== 'string' || !/^\d{6}$/.test(input)) return false;
  const step = currentStep(now);
  const given = Buffer.from(input);
  return [step, step - 1].some((s) => crypto.timingSafeEqual(Buffer.from(codeForStep(secret, s)), given));
}

const newSecret = () => crypto.randomBytes(32).toString('hex');

module.exports = { codeForStep, currentCode, verifyCode, newSecret };
