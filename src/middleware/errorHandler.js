'use strict';
const { ZodError } = require('zod');
const { ApiError, describeIssue } = require('../utils/errors');
const config = require('../config');

function notFoundHandler(req, res) {
  res.status(404).json({ success: false, data: null, message: 'Route not found.', error: 'NOT_FOUND' });
}

// Central error handler: one place decides what the client is allowed to see.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    const issues = err.issues.map(describeIssue);
    // Spell out what is wrong in the message itself so the person using the website can fix it.
    return res.status(422).json({ success: false, data: null, message: 'Please fix: ' + issues.slice(0, 3).join('; '), error: 'VALIDATION' });
  }
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, data: null, message: err.message, error: err.code || 'ERROR' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, data: null, message: 'Request too large.', error: 'TOO_LARGE' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, data: null, message: 'Malformed JSON.', error: 'BAD_JSON' });
  }
  // Unknown error: log it for us, show nothing sensitive to the client.
  console.error('[error]', req.method, req.path, config.isProd ? err.message : err);
  res.status(500).json({ success: false, data: null, message: 'Something went wrong on our side.', error: 'INTERNAL' });
}

module.exports = { notFoundHandler, errorHandler };
