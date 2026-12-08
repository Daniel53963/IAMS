'use strict';
const express = require('express');
const S = require('../validators/schemas');
const { validate } = require('../middleware/validate');
const { markLimiter } = require('../middleware/rateLimit');
const courses = require('../services/courses');
const sessions = require('../services/sessions');
const attendance = require('../services/attendance');
const users = require('../services/users');
const { ok } = require('../utils/response');

const r = express.Router();

r.get('/courses', async (req, res) => ok(res, await courses.coursesForStudent(req.user)));
r.get('/attendance', async (req, res) => ok(res, await attendance.myAttendance(req.user)));
r.get('/sessions/open', async (req, res) => ok(res, await sessions.openForStudent(req.user)));

r.post('/face/enroll', markLimiter, validate({ body: S.faceEnroll }), async (req, res) => {
  await users.enrollFace(req.user, req.valid.body);
  ok(res, null, 'Face enrolled.');
});
r.post('/sessions/:id/mark', markLimiter, validate({ params: S.params.id, body: S.mark }), async (req, res) =>
  ok(res, await attendance.markSelf(req.user, req.valid.params.id, req.valid.body), 'Attendance marked.'));

module.exports = r;
