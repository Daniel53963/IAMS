'use strict';
const express = require('express');
const S = require('../validators/schemas');
const { validate } = require('../middleware/validate');
const courses = require('../services/courses');
const sessions = require('../services/sessions');
const attendance = require('../services/attendance');
const reports = require('../services/reports');
const { ok, created } = require('../utils/response');

const r = express.Router();

r.get('/courses', async (req, res) => ok(res, await courses.listForLecturer(req.user)));
r.get('/courses/:id/sessions', validate({ params: S.params.id }), async (req, res) =>
  ok(res, await sessions.listForCourse(req.user, req.valid.params.id)));
r.get('/courses/:id/report', validate({ params: S.params.id }), async (req, res) => {
  await courses.getForLecturer(req.user, req.valid.params.id);
  ok(res, await reports.courseReport(req.user.institutionId, req.valid.params.id));
});
r.get('/courses/:id/report.csv', validate({ params: S.params.id }), async (req, res) => {
  await courses.getForLecturer(req.user, req.valid.params.id);
  const rep = await reports.courseReport(req.user.institutionId, req.valid.params.id);
  res.type('text/csv').attachment(`${rep.course.code}-attendance.csv`).send(reports.reportCsv(rep));
});

r.post('/sessions', validate({ body: S.openSession }), async (req, res) =>
  created(res, await sessions.open(req.user, req.valid.body), 'Session opened.'));
r.get('/sessions/:id', validate({ params: S.params.id }), async (req, res) =>
  ok(res, await attendance.sessionSheet(req.user, req.valid.params.id)));
r.get('/sessions/:id/code', validate({ params: S.params.id }), async (req, res) =>
  ok(res, await sessions.liveCode(req.user, req.valid.params.id)));
r.post('/sessions/:id/close', validate({ params: S.params.id }), async (req, res) => {
  await sessions.close(req.user, req.valid.params.id);
  ok(res, null, 'Session closed.');
});
r.put('/sessions/:id/students/:studentId', validate({ params: S.params.idAndStudent, body: S.manualMark }), async (req, res) => {
  await attendance.manualMark(req.user, req.valid.params.id, req.valid.params.studentId, req.valid.body.present);
  ok(res, null, 'Attendance updated.');
});

module.exports = r;
