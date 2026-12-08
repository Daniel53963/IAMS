'use strict';

// Every success response has the same shape: { success, data, message }
function ok(res, data = null, message = 'OK', status = 200) {
  return res.status(status).json({ success: true, data, message });
}
const created = (res, data, message = 'Created') => ok(res, data, message, 201);

module.exports = { ok, created };
