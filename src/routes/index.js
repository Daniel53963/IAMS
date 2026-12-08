'use strict';
const express = require('express');
const config = require('../config');
const { authenticate, requireRole } = require('../middleware/auth');
const users = require('../services/users');
const { ok } = require('../utils/response');

const router = express.Router();

// Public: the Firebase "web config" is meant to be public (it only identifies the project).
router.get('/config', (req, res) => ok(res, { firebase: config.firebaseWeb, faceMatchThreshold: config.faceMatchThreshold }));
router.get('/health', (req, res) => ok(res, { status: 'up' }));

// Everything below needs a signed-in, active user.
router.use(authenticate);
router.get('/me', (req, res) => ok(res, { user: users.publicUser(req.user), institution: req.institution ? { id: req.institution.id, name: req.institution.name, attendanceThreshold: req.institution.attendanceThreshold } : null }));

router.use('/superadmin', requireRole('SUPER_ADMIN'), require('./superadmin'));
router.use('/admin', requireRole('INSTITUTION_ADMIN'), require('./admin'));
router.use('/lecturer', requireRole('LECTURER'), require('./lecturer'));
router.use('/student', requireRole('STUDENT'), require('./student'));

module.exports = router;
