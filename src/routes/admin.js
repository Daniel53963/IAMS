'use strict';
const express = require('express');
const S = require('../validators/schemas');
const { validate } = require('../middleware/validate');
const { adminWriteLimiter } = require('../middleware/rateLimit');
const users = require('../services/users');
const { describeIssue } = require('../utils/errors');
const courses = require('../services/courses');
const institutions = require('../services/institutions');
const reports = require('../services/reports');
const audit = require('../services/audit');
const { ok, created } = require('../utils/response');

const r = express.Router();
const inst = (req) => req.user.institutionId; // always taken from the signed-in user, never from the request

r.get('/departments', async (req, res) => ok(res, await courses.listDepartments(inst(req))));
r.post('/departments', adminWriteLimiter, validate({ body: S.department }), async (req, res) =>
  created(res, await courses.createDepartment(req.user, inst(req), req.valid.body.name)));

r.get('/courses', async (req, res) => ok(res, await courses.listCourses(inst(req))));
r.post('/courses', adminWriteLimiter, validate({ body: S.course }), async (req, res) =>
  created(res, await courses.createCourse(req.user, inst(req), req.valid.body)));
r.put('/courses/:id/lecturers', adminWriteLimiter, validate({ params: S.params.id, body: S.assignLecturers }), async (req, res) => {
  await courses.assignLecturers(req.user, inst(req), req.valid.params.id, req.valid.body.lecturerIds);
  ok(res, null, 'Lecturers assigned.');
});
r.get('/courses/:id/students', validate({ params: S.params.id }), async (req, res) => {
  await courses.getInInstitution(inst(req), req.valid.params.id);
  ok(res, (await courses.roster(inst(req), req.valid.params.id)).map(users.publicUser));
});
r.post('/courses/:id/enroll', adminWriteLimiter, validate({ params: S.params.id, body: S.enrollIds }), async (req, res) =>
  ok(res, await courses.enroll(req.user, inst(req), req.valid.params.id, req.valid.body.studentIds), 'Students enrolled.'));
r.post('/courses/:id/enroll-by-matric', adminWriteLimiter, validate({ params: S.params.id, body: S.enrollMatric }), async (req, res) =>
  ok(res, await courses.enrollByMatric(req.user, inst(req), req.valid.params.id, req.valid.body.matricNos), 'Enrolment finished.'));
r.delete('/courses/:id/students/:studentId', adminWriteLimiter, validate({ params: S.params.idAndStudent }), async (req, res) => {
  await courses.unenroll(req.user, inst(req), req.valid.params.id, req.valid.params.studentId);
  ok(res, null, 'Student removed from course.');
});
r.get('/courses/:id/report', validate({ params: S.params.id }), async (req, res) =>
  ok(res, await reports.courseReport(inst(req), req.valid.params.id)));
r.get('/courses/:id/report.csv', validate({ params: S.params.id }), async (req, res) => {
  const rep = await reports.courseReport(inst(req), req.valid.params.id);
  res.type('text/csv').attachment(`${rep.course.code}-attendance.csv`).send(reports.reportCsv(rep));
});

r.get('/lecturers', async (req, res) => ok(res, await users.listByRole(inst(req), 'LECTURER')));
r.post('/lecturers', adminWriteLimiter, validate({ body: S.lecturer }), async (req, res) =>
  created(res, users.publicUser(await users.createUser(req.user, { ...req.valid.body, institutionId: inst(req), role: 'LECTURER' })), 'Lecturer created. They can set a password with "Forgot password".'));

r.get('/students', async (req, res) => ok(res, await users.listByRole(inst(req), 'STUDENT')));
r.post('/students', adminWriteLimiter, validate({ body: S.student }), async (req, res) =>
  created(res, users.publicUser(await users.createUser(req.user, { ...req.valid.body, institutionId: inst(req), role: 'STUDENT' })), 'Student created. They can set a password with "Forgot password".'));
r.post('/students/bulk', adminWriteLimiter, validate({ body: S.studentBulk }), async (req, res) => {
  const result = { created: 0, failed: [] };
  for (const raw of req.valid.body.students) {
    const row = S.studentRow.safeParse(raw);
    if (!row.success) {
      result.failed.push({
        matricNo: String(raw && raw.matricNo || ''), email: String(raw && raw.email || ''),
        reason: row.error.issues.map(describeIssue).join(', '),
      });
      continue;
    }
    try {
      await users.createUser(req.user, { ...row.data, institutionId: inst(req), role: 'STUDENT' });
      result.created++;
    } catch (e) {
      result.failed.push({ matricNo: row.data.matricNo, email: row.data.email, reason: e.status ? e.message : 'Could not create this student.' });
    }
  }
  ok(res, result, `${result.created} student(s) created.`);
});
r.patch('/users/:id/status', adminWriteLimiter, validate({ params: S.params.id, body: S.userStatus }), async (req, res) => {
  await users.setStatus(req.user, inst(req), req.valid.params.id, req.valid.body.status);
  ok(res, null, 'Account updated.');
});
r.post('/students/:id/reset-face', adminWriteLimiter, validate({ params: S.params.id }), async (req, res) => {
  await users.resetFace(req.user, inst(req), req.valid.params.id);
  ok(res, null, 'Face data cleared. The student can enrol again.');
});

r.get('/settings', async (req, res) => ok(res, { attendanceThreshold: req.institution.attendanceThreshold }));
r.patch('/settings', adminWriteLimiter, validate({ body: S.settings }), async (req, res) => {
  await institutions.setThreshold(req.user, inst(req), req.valid.body.attendanceThreshold);
  ok(res, null, 'Settings saved.');
});
r.get('/audit-logs', async (req, res) => ok(res, await audit.list(inst(req))));

module.exports = r;
