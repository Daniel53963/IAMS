'use strict';
const express = require('express');
const S = require('../validators/schemas');
const { validate } = require('../middleware/validate');
const { adminWriteLimiter } = require('../middleware/rateLimit');
const institutions = require('../services/institutions');
const users = require('../services/users');
const { ok, created } = require('../utils/response');

const r = express.Router();

r.get('/institutions', async (req, res) => ok(res, await institutions.list()));
r.post('/institutions', adminWriteLimiter, validate({ body: S.institution }), async (req, res) =>
  created(res, await institutions.create(req.user, req.valid.body), 'Institution created.'));
r.patch('/institutions/:id/status', adminWriteLimiter, validate({ params: S.params.id, body: S.institutionStatus }), async (req, res) => {
  await institutions.setStatus(req.user, req.valid.params.id, req.valid.body.status);
  ok(res, null, 'Institution updated.');
});
r.get('/institutions/:id/admins', validate({ params: S.params.id }), async (req, res) =>
  ok(res, await users.listByRole(req.valid.params.id, 'INSTITUTION_ADMIN')));
r.post('/institutions/:id/admins', adminWriteLimiter, validate({ params: S.params.id, body: S.admin }), async (req, res) =>
  created(res, await institutions.addAdmin(req.user, req.valid.params.id, req.valid.body), 'Admin created. They can set a password with "Forgot password".'));

module.exports = r;
