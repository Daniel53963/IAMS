'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, seedSuper, buildInstitution, faceA } = require('./helpers');

let api, X, Y;
before(async () => {
  api = await start();
  await seedSuper(api.store);
  X = await buildInstitution(api, 'University X');
  Y = await buildInstitution(api, 'Polytechnic Y');
});
after(() => api.close());

test('no token -> 401, garbage token -> 401', async () => {
  assert.equal((await api.call('GET', '/me')).status, 401);
  assert.equal((await api.call('GET', '/me', { token: '' })).status, 401);
  assert.equal((await api.call('GET', '/admin/students', { token: 'nobody' })).status, 403); // valid login but no profile
});

test('every role is blocked from other roles\' routes', async () => {
  const stu = X.students[0];
  assert.equal((await api.call('GET', '/admin/students', { token: stu })).status, 403);
  assert.equal((await api.call('GET', '/lecturer/courses', { token: stu })).status, 403);
  assert.equal((await api.call('GET', '/superadmin/institutions', { token: stu })).status, 403);
  assert.equal((await api.call('GET', '/admin/students', { token: X.lect })).status, 403);
  assert.equal((await api.call('GET', '/superadmin/institutions', { token: X.admin })).status, 403);
  assert.equal((await api.call('POST', '/student/face/enroll', { token: X.admin, body: { descriptor: faceA, consent: true } })).status, 403);
});

test('TENANT ISOLATION: admin of X cannot see or touch anything of Y', async () => {
  const list = (await api.call('GET', '/admin/students', { token: X.admin })).body.data;
  assert.ok(list.every((s) => s.institutionId === X.inst.id));
  assert.equal(list.length, 3);

  for (const [method, path, body] of [
    ['GET', `/admin/courses/${Y.course.id}/report`, null],
    ['GET', `/admin/courses/${Y.course.id}/students`, null],
    ['POST', `/admin/courses/${Y.course.id}/enroll`, { studentIds: X.students }],
    ['PUT', `/admin/courses/${Y.course.id}/lecturers`, { lecturerIds: [X.lect] }],
    ['PATCH', `/admin/users/${Y.students[0]}/status`, { status: 'SUSPENDED' }],
    ['POST', `/admin/students/${Y.students[0]}/reset-face`, null],
  ]) {
    const r = await api.call(method, path, { token: X.admin, body });
    assert.ok([400, 404].includes(r.status), `${method} ${path} should be 404/400, got ${r.status}`);
  }
  // Y's student is untouched.
  assert.equal((await api.store.get('users', Y.students[0])).status, 'ACTIVE');
});

test('TENANT ISOLATION: lecturer of X cannot use Y sessions or courses', async () => {
  const s = (await api.call('POST', '/lecturer/sessions', { token: Y.lect, body: { courseId: Y.course.id, title: 'Week 1' } })).body.data;
  assert.equal((await api.call('POST', '/lecturer/sessions', { token: X.lect, body: { courseId: Y.course.id, title: 'Sneaky' } })).status, 404);
  assert.equal((await api.call('GET', `/lecturer/sessions/${s.id}`, { token: X.lect })).status, 404);
  assert.equal((await api.call('GET', `/lecturer/sessions/${s.id}/code`, { token: X.lect })).status, 404);
  assert.equal((await api.call('POST', `/lecturer/sessions/${s.id}/close`, { token: X.lect })).status, 404);
});

test('a lecturer not assigned to a course (same institution) is blocked', async () => {
  const other = (await api.call('POST', '/admin/lecturers', { token: X.admin, body: { email: 'other@x.test', name: 'Other Lecturer' } })).body.data;
  const r = await api.call('POST', '/lecturer/sessions', { token: other.id, body: { courseId: X.course.id, title: 'sneaky' } });
  assert.equal(r.status, 403);
});

test('API responses never contain face data or session secrets', async () => {
  const stu = X.students[0];
  await api.call('POST', '/student/face/enroll', { token: stu, body: { descriptor: faceA, consent: true } });
  const me = await api.call('GET', '/me', { token: stu });
  assert.equal(me.body.data.user.faceEnrolled, true);
  assert.ok(!JSON.stringify(me.body).includes('faceDescriptor'));
  const list = await api.call('GET', '/admin/students', { token: X.admin });
  assert.ok(!JSON.stringify(list.body).includes('faceDescriptor'));
  const s = (await api.call('POST', '/lecturer/sessions', { token: X.lect, body: { courseId: X.course.id, title: 'Secrets' } })).body;
  assert.ok(!JSON.stringify(s).includes('secret'));
  const open = await api.call('GET', '/student/sessions/open', { token: stu });
  assert.ok(!JSON.stringify(open.body).includes('secret'));
  await api.call('POST', `/lecturer/sessions/${s.data.id}/close`, { token: X.lect });
});

test('suspended users and suspended institutions are locked out', async () => {
  const stu = X.students[2];
  // Suspending disables the login itself, so the token is refused outright (401).
  assert.equal((await api.call('PATCH', `/admin/users/${stu}/status`, { token: X.admin, body: { status: 'SUSPENDED' } })).status, 200);
  assert.equal((await api.call('GET', '/me', { token: stu })).status, 401);
  await api.call('PATCH', `/admin/users/${stu}/status`, { token: X.admin, body: { status: 'ACTIVE' } });
  assert.equal((await api.call('GET', '/me', { token: stu })).status, 200);

  // Second line of defence: even if the login were still valid, a suspended PROFILE is refused (403).
  await api.store.update('users', stu, { status: 'SUSPENDED' });
  assert.equal((await api.call('GET', '/me', { token: stu })).status, 403);
  await api.store.update('users', stu, { status: 'ACTIVE' });

  await api.call('PATCH', `/superadmin/institutions/${Y.inst.id}/status`, { token: 'super1', body: { status: 'SUSPENDED' } });
  assert.equal((await api.call('GET', '/me', { token: Y.admin })).status, 403);
  await api.call('PATCH', `/superadmin/institutions/${Y.inst.id}/status`, { token: 'super1', body: { status: 'ACTIVE' } });
});

test('an admin cannot suspend themselves', async () => {
  assert.equal((await api.call('PATCH', `/admin/users/${X.admin}/status`, { token: X.admin, body: { status: 'SUSPENDED' } })).status, 400);
});

test('input validation: unknown fields, bad emails, bad ids are rejected', async () => {
  const bad = (b) => api.call('POST', '/admin/students', { token: X.admin, body: b });
  assert.equal((await bad({ email: 'nope', name: 'A B', matricNo: 'MAT/1' })).status, 422);
  assert.equal((await bad({ email: 'a@b.com', name: 'A B', matricNo: 'MAT/1', role: 'SUPER_ADMIN' })).status, 422); // cannot sneak in a role
  assert.equal((await bad({ email: 'a@b.com', name: 'A B', matricNo: '<script>' })).status, 422);
  assert.equal((await api.call('GET', '/admin/courses/..%2F..%2Fx/report', { token: X.admin })).status, 422);
});

test('error responses use the standard shape and hide internals', async () => {
  const r = await api.call('GET', '/admin/courses/doesnotexist/report', { token: X.admin });
  assert.equal(r.status, 404);
  assert.deepEqual(Object.keys(r.body).sort(), ['data', 'error', 'message', 'success']);
  assert.equal(r.body.success, false);
});

test('security headers are present and the API is not cached', async () => {
  const r = await api.call('GET', '/health', { raw: true });
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(r.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('duplicate matric numbers and emails are refused (409)', async () => {
  const s = (await api.call('GET', '/admin/students', { token: X.admin })).body.data[0];
  const dupMatric = await api.call('POST', '/admin/students', { token: X.admin, body: { email: 'new1@x.test', name: 'New One', matricNo: s.matricNo } });
  assert.equal(dupMatric.status, 409);
  const dupEmail = await api.call('POST', '/admin/students', { token: X.admin, body: { email: s.email, name: 'New Two', matricNo: 'MAT/UNIQUE/9' } });
  assert.equal(dupEmail.status, 409);
  // and the failed attempt must not leave a half-created matric key behind
  const retry = await api.call('POST', '/admin/students', { token: X.admin, body: { email: 'fresh@x.test', name: 'New Two', matricNo: 'MAT/UNIQUE/9' } });
  assert.equal(retry.status, 201);
});
