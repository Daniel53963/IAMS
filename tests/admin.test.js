'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, seedSuper, buildInstitution } = require('./helpers');

let api, X;
before(async () => { api = await start(); await seedSuper(api.store); X = await buildInstitution(api, 'University X'); });
after(() => api.close());

test('bulk upload: good rows are added, bad rows are reported one by one', async () => {
  const r = await api.call('POST', '/admin/students/bulk', { token: X.admin, body: { students: [
    { matricNo: 'B/001', name: 'Good One', email: 'g1@x.test' },
    { matricNo: 'BAD LINE', name: '', email: '' },
    { matricNo: 'B/002', name: 'Good Two', email: 'g2@x.test' },
    { matricNo: 'B/001', name: 'Dup Matric', email: 'dup@x.test' },
    { matricNo: 'B/003', name: 'Dup Email', email: 'g1@x.test' },
    { matricNo: 'B/004', name: 'Sneaky', email: 's@x.test', role: 'SUPER_ADMIN' },
  ] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.created, 2);
  assert.equal(r.body.data.failed.length, 4);
  const reasons = r.body.data.failed.map((f) => f.reason).join(' | ');
  assert.match(reasons, /already registered/);
  assert.match(reasons, /name is too short/);
  assert.match(reasons, /email is not a valid email address/);
  assert.match(reasons, /role is not allowed/);
  assert.ok(!/expected string|Too small|Invalid email/.test(reasons));
  const all = (await api.call('GET', '/admin/students', { token: X.admin })).body.data;
  assert.ok(!all.some((s) => s.role === 'SUPER_ADMIN'));
  assert.equal(all.length, 5);
  // a failed row must not block a corrected retry
  const retry = await api.call('POST', '/admin/students/bulk', { token: X.admin, body: { students: [{ matricNo: 'B/003', name: 'Fixed Email', email: 'g3@x.test' }] } });
  assert.equal(retry.body.data.created, 1);
});

test('bulk upload: limit of 200 rows per request', async () => {
  const students = Array.from({ length: 201 }, (_, i) => ({ matricNo: `L/${i}`, name: 'Lots Of', email: `l${i}@x.test` }));
  assert.equal((await api.call('POST', '/admin/students/bulk', { token: X.admin, body: { students } })).status, 422);
});

test('validation errors explain what to fix in plain words', async () => {
  const r = await api.call('POST', '/admin/lecturers', { token: X.admin, body: { name: 'A', email: 'not-an-email' } });
  assert.equal(r.status, 422);
  assert.match(r.body.message, /^Please fix: /);
  assert.match(r.body.message, /email/);
});

test('enrol by matric number reports the ones it could not find', async () => {
  const r = await api.call('POST', `/admin/courses/${X.course.id}/enroll-by-matric`, { token: X.admin, body: { matricNos: ['B/001', 'b/002', 'NOPE/1'] } });
  assert.equal(r.body.data.added, 2);
  assert.deepEqual(r.body.data.missing, ['NOPE/1']);
  const again = await api.call('POST', `/admin/courses/${X.course.id}/enroll-by-matric`, { token: X.admin, body: { matricNos: ['B/001'] } });
  assert.equal(again.body.data.added, 0); // already enrolled: no duplicates
});
