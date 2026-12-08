'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, seedSuper, buildInstitution, faceA, faceB, close } = require('./helpers');
const codes = require('../src/services/codes');

let api, X, session;
before(async () => {
  api = await start();
  await seedSuper(api.store);
  X = await buildInstitution(api, 'University X');
  // Ada (students[0]) and Bola (students[1]) enrol their faces. Chike does not.
  await api.call('POST', '/student/face/enroll', { token: X.students[0], body: { descriptor: faceA, consent: true } });
  await api.call('POST', '/student/face/enroll', { token: X.students[1], body: { descriptor: faceB, consent: true } });
  session = (await api.call('POST', '/lecturer/sessions', { token: X.lect, body: { courseId: X.course.id, title: 'Week 1' } })).body.data;
});
after(() => api.close());

const liveCode = async () => (await api.call('GET', `/lecturer/sessions/${session.id}/code`, { token: X.lect })).body.data.code;
const mark = (token, code, descriptor, id = session.id) => api.call('POST', `/student/sessions/${id}/mark`, { token, body: { code, descriptor } });

test('rotating code: right code accepted, previous minute accepted, old/wrong rejected', () => {
  const secret = 'a'.repeat(64);
  const now = Date.now();
  const { code } = codes.currentCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(codes.verifyCode(secret, code, now), true);
  assert.equal(codes.verifyCode(secret, code, now + 61_000), true);   // one minute later: grace period
  assert.equal(codes.verifyCode(secret, code, now + 125_000), false); // two+ minutes later: expired
  assert.equal(codes.verifyCode(secret, '000000x', now), false);
  assert.equal(codes.verifyCode(secret, 123456, now), false);
  assert.equal(codes.verifyCode('b'.repeat(64), code, now), false);   // another session's secret
});

test('enrolment rules: consent required, one face per student, invalid data refused', async () => {
  const noConsent = await api.call('POST', '/student/face/enroll', { token: X.students[2], body: { descriptor: faceA, consent: false } });
  assert.equal(noConsent.status, 422);
  const short = await api.call('POST', '/student/face/enroll', { token: X.students[2], body: { descriptor: [1, 2, 3], consent: true } });
  assert.equal(short.status, 422);
  const twice = await api.call('POST', '/student/face/enroll', { token: X.students[0], body: { descriptor: faceB, consent: true } });
  assert.equal(twice.status, 409); // cannot overwrite an enrolled face (stops someone replacing it)
  const absurd = await api.call('POST', '/student/face/enroll', { token: X.students[2], body: { descriptor: Array(128).fill(99), consent: true } });
  assert.equal(absurd.status, 400);
});

test('happy path: right student + right code + own face = present', async () => {
  const r = await mark(X.students[0], await liveCode(), close(faceA));
  assert.equal(r.status, 200);
  const sheet = (await api.call('GET', `/lecturer/sessions/${session.id}`, { token: X.lect })).body.data;
  assert.equal(sheet.presentCount, 1);
  assert.equal(sheet.rows.find((x) => x.studentId === X.students[0]).method, 'FACE');
});

test('cannot be marked twice (409)', async () => {
  const r = await mark(X.students[0], await liveCode(), close(faceA));
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'ALREADY_MARKED');
});

test('wrong code is refused', async () => {
  const r = await mark(X.students[1], '000000', close(faceB, 0.001));
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'BAD_CODE');
});

test('PROXY ATTENDANCE: a friend\'s face cannot mark you present', async () => {
  // Bola tries to mark himself with Ada's face (and Ada tries with Bola's) - must fail.
  const wrongFace = await mark(X.students[1], await liveCode(), close(faceA));
  assert.equal(wrongFace.status, 403);
  assert.equal(wrongFace.body.error, 'FACE_MISMATCH');
  const sheet = (await api.call('GET', `/lecturer/sessions/${session.id}`, { token: X.lect })).body.data;
  assert.equal(sheet.rows.find((x) => x.studentId === X.students[1]).present, false);
});

test('a student without an enrolled face cannot mark', async () => {
  const r = await mark(X.students[2], await liveCode(), faceA);
  assert.equal(r.status, 403);
  assert.equal(r.body.error, 'FACE_NOT_ENROLLED');
});

test('a student not enrolled in the course cannot mark', async () => {
  const other = (await api.call('POST', '/admin/students', { token: X.admin, body: { email: 'out@x.test', name: 'Outsider', matricNo: 'MAT/OUT/1' } })).body.data;
  await api.store.update('users', other.id, { faceDescriptor: faceA });
  const r = await mark(other.id, await liveCode(), faceA);
  assert.equal(r.status, 403);
});

test('wrong-code guessing is rate limited', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await mark(X.students[1], String(100000 + i), close(faceB));
  assert.equal(last.status, 429);
});

test('lecturer manual marking works, is audited, and can be undone', async () => {
  const m = await api.call('PUT', `/lecturer/sessions/${session.id}/students/${X.students[2]}`, { token: X.lect, body: { present: true } });
  assert.equal(m.status, 200);
  let sheet = (await api.call('GET', `/lecturer/sessions/${session.id}`, { token: X.lect })).body.data;
  assert.equal(sheet.rows.find((x) => x.studentId === X.students[2]).method, 'MANUAL');
  await api.call('PUT', `/lecturer/sessions/${session.id}/students/${X.students[2]}`, { token: X.lect, body: { present: false } });
  sheet = (await api.call('GET', `/lecturer/sessions/${session.id}`, { token: X.lect })).body.data;
  assert.equal(sheet.rows.find((x) => x.studentId === X.students[2]).present, false);
  const logs = (await api.call('GET', '/admin/audit-logs', { token: X.admin })).body.data;
  assert.ok(logs.some((l) => l.action === 'MANUAL_PRESENT'));
  assert.ok(logs.some((l) => l.action === 'FACE_MISMATCH'));
});

test('students cannot use lecturer routes to mark anyone', async () => {
  const r = await api.call('PUT', `/lecturer/sessions/${session.id}/students/${X.students[1]}`, { token: X.students[1], body: { present: true } });
  assert.equal(r.status, 403);
});

test('closing a session stops marking; a second open session is allowed afterwards', async () => {
  assert.equal((await api.call('POST', '/lecturer/sessions', { token: X.lect, body: { courseId: X.course.id, title: 'Dup' } })).status, 409); // one open at a time
  assert.equal((await api.call('POST', `/lecturer/sessions/${session.id}/close`, { token: X.lect })).status, 200);
  const late = await mark(X.students[0], '123456', close(faceA)); // Ada (Bola is rate-limited from the earlier guessing test)
  assert.equal(late.status, 409);
  assert.equal((await api.call('GET', `/lecturer/sessions/${session.id}/code`, { token: X.lect })).status, 409);
  assert.equal((await api.call('POST', '/lecturer/sessions', { token: X.lect, body: { courseId: X.course.id, title: 'Week 2' } })).status, 201);
});

test('expired (3h+) sessions count as closed even if never closed by hand', async () => {
  const open = (await api.call('GET', '/student/sessions/open', { token: X.students[0] })).body.data;
  assert.equal(open.length, 1);
  await api.store.update('sessions', open[0].id, { expiresAt: new Date(Date.now() - 1000).toISOString() });
  assert.equal((await api.call('GET', '/student/sessions/open', { token: X.students[0] })).body.data.length, 0);
});

test('percentages and eligibility are computed correctly, CSV is safe', async () => {
  // 2 sessions exist; Ada attended session 1 only => 50% (< 75 threshold).
  const mine = (await api.call('GET', '/student/attendance', { token: X.students[0] })).body.data[0];
  assert.deepEqual([mine.attended, mine.total, mine.percent, mine.belowThreshold], [1, 2, 50, true]);

  await api.call('PATCH', '/admin/settings', { token: X.admin, body: { attendanceThreshold: 40 } });
  const rep = (await api.call('GET', `/lecturer/courses/${X.course.id}/report`, { token: X.lect })).body.data;
  assert.equal(rep.totalSessions, 2);
  assert.equal(rep.rows.find((r) => r.studentId === X.students[0]).eligible, true);
  assert.equal(rep.rows.find((r) => r.studentId === X.students[1]).eligible, false);

  // A name that starts with "=" must not turn into a spreadsheet formula.
  await api.store.update('users', X.students[1], { name: '=HYPERLINK("http://evil")' });
  const csv = await (await api.call('GET', `/admin/courses/${X.course.id}/report.csv`, { token: X.admin, raw: true })).text();
  assert.match(csv, /'=HYPERLINK/);
  assert.ok(!/,=HYPERLINK/.test(csv));
});

test('settings: threshold must be 0-100', async () => {
  assert.equal((await api.call('PATCH', '/admin/settings', { token: X.admin, body: { attendanceThreshold: 150 } })).status, 422);
});
