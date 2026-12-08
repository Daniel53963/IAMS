'use strict';
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const json429 = (message) => ({ success: false, data: null, message, error: 'RATE_LIMITED' });

function make({ windowMs, limit, message, perUser = false }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: json429(message),
    keyGenerator: (req) => (perUser && req.user ? `u:${req.user.id}` : ipKeyGenerator(req.ip)),
  });
}

// Whole API, per IP.
const globalLimiter = make({ windowMs: 60_000, limit: 300, message: 'Too many requests. Please slow down.' });
// Face/code attempts, per signed-in user: stops guessing the 6-digit code.
const markLimiter = make({ windowMs: 60_000, limit: 8, message: 'Too many attempts. Wait a minute and try again.', perUser: true });
// Account creation and other heavy admin writes.
const adminWriteLimiter = make({ windowMs: 60_000, limit: 60, message: 'Too many changes too quickly. Please wait.', perUser: true });

module.exports = { globalLimiter, markLimiter, adminWriteLimiter };
