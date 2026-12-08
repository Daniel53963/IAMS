'use strict';
// Tests run against the in-memory database and the fake login. Never against real Firebase.
process.env.STORE = 'memory';
process.env.AUTH_MODE = 'test';
process.env.NODE_ENV = 'test';

const store = require('../src/store');
const { createApp } = require('../src/app');

async function start() {
  const app = createApp();
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function call(method, path, { token, body, raw } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(token ? { authorization: `Bearer test:${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (raw) return res;
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  }
  return { call, close: () => new Promise((r) => server.close(r)), store };
}

// A face "descriptor" stand-in: 128 numbers. close() returns a slightly different copy of the same face.
const faceA = Array.from({ length: 128 }, (_, i) => Math.sin(i) * 0.2);
const faceB = Array.from({ length: 128 }, (_, i) => Math.cos(i * 1.7) * 0.2);
const close = (f, amount = 0.002) => f.map((n, i) => n + (i % 2 ? amount : -amount));

async function seedSuper(store) {
  await store.set('users', 'super1', { email: 'owner@iams.test', name: 'Owner', role: 'SUPER_ADMIN', institutionId: null, status: 'ACTIVE' });
}

// Builds a whole institution: admin, department, course, lecturer, enrolled students.
async function buildInstitution(api, name) {
  const inst = (await api.call('POST', '/superadmin/institutions', { token: 'super1', body: { name, type: 'UNIVERSITY' } })).body.data;
  const adminUser = (await api.call('POST', `/superadmin/institutions/${inst.id}/admins`, { token: 'super1', body: { email: `admin@${inst.id}.test`, name: 'Admin One' } })).body.data;
  const A = adminUser.id;
  const dep = (await api.call('POST', '/admin/departments', { token: A, body: { name: 'Computer Science' } })).body.data;
  const course = (await api.call('POST', '/admin/courses', { token: A, body: { departmentId: dep.id, code: 'CSC 101', title: 'Intro to Computing', semester: '2026-1', level: 100 } })).body.data;
  const lect = (await api.call('POST', '/admin/lecturers', { token: A, body: { email: `lect@${inst.id}.test`, name: 'Dr Lecturer', staffNo: 'S-1' } })).body.data;
  await api.call('PUT', `/admin/courses/${course.id}/lecturers`, { token: A, body: { lecturerIds: [lect.id] } });
  const students = [];
  for (const [i, n] of ['Ada', 'Bola', 'Chike'].entries()) {
    const s = (await api.call('POST', '/admin/students', { token: A, body: { email: `s${i}@${inst.id}.test`, name: n, matricNo: `MAT/${inst.id.slice(0, 4)}/${i}` } })).body.data;
    students.push(s);
  }
  await api.call('POST', `/admin/courses/${course.id}/enroll`, { token: A, body: { studentIds: students.map((s) => s.id) } });
  return { inst, admin: A, dep, course, lect: lect.id, students: students.map((s) => s.id) };
}

module.exports = { start, faceA, faceB, close, seedSuper, buildInstitution };
