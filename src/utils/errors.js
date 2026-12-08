'use strict';

class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || null;
  }
}

const badRequest = (m, c) => new ApiError(400, m, c);
const unauthorized = (m = 'Please sign in again.') => new ApiError(401, m, 'UNAUTHORIZED');
const forbidden = (m = 'You are not allowed to do that.', c = 'FORBIDDEN') => new ApiError(403, m, c);
const notFound = (m = 'Not found.', c = 'NOT_FOUND') => new ApiError(404, m, c);
const conflict = (m, c) => new ApiError(409, m, c || 'CONFLICT');

// Turns a validation problem into a plain sentence a non-technical person can act on.
function describeIssue(issue) {
  const field = issue.path.join('.') || 'value';
  if (issue.code === 'invalid_type') return `${field} is missing`;
  if (issue.code === 'unrecognized_keys') return `${issue.keys.join(', ')} is not allowed`;
  if (issue.code === 'too_small' && issue.origin === 'string') return Number(issue.minimum) <= 1 ? `${field} is required` : `${field} is too short (at least ${issue.minimum} characters)`;
  if (issue.code === 'too_small') return `${field} must be at least ${issue.minimum}`;
  if (issue.code === 'too_big' && issue.origin === 'string') return `${field} is too long (at most ${issue.maximum} characters)`;
  if (issue.code === 'too_big') return `${field} must be at most ${issue.maximum}`;
  if (issue.code === 'invalid_format' && issue.format === 'email') return `${field} is not a valid email address`;
  return `${field}: ${issue.message}`;
}

module.exports = { describeIssue, ApiError, badRequest, unauthorized, forbidden, notFound, conflict };
