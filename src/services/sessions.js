'use strict';
const store = require('../store');
const audit = require('./audit');
const codes = require('./codes');
const courses = require('./courses');
const { notFound, conflict, forbidden } = require('../utils/errors');

const MAX_OPEN_MS = 3 * 60 * 60 * 1000; // a session closes itself after 3 hours

const isLive = (s, now = Date.now()) => s.status === 'OPEN' && now < new Date(s.expiresAt).getTime();

// The secret never leaves the server.
function publicSession(s) {
  const { secret, ...rest } = s;
  return { ...rest, status: isLive(s) ? 'OPEN' : 'CLOSED' };
}

async function open(lecturer, { courseId, title }) {
  const course = await courses.getForLecturer(lecturer, courseId);
  const existing = await store.find('sessions', [['courseId', '==', courseId], ['status', '==', 'OPEN']]);
  if (existing.some((s) => isLive(s))) throw conflict('This course already has an open session. Close it first.', 'SESSION_OPEN');

  const now = Date.now();
  const id = store.newId();
  const doc = {
    institutionId: lecturer.institutionId,
    courseId,
    courseCode: course.code,
    lecturerId: lecturer.id,
    title,
    status: 'OPEN',
    secret: codes.newSecret(),
    openedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + MAX_OPEN_MS).toISOString(),
    closedAt: null,
  };
  await store.create('sessions', id, doc);
  await audit.log(lecturer, 'SESSION_OPENED', { sessionId: id, courseId });
  return publicSession({ ...doc, id });
}

// Loads a session, making sure it belongs to this institution.
async function getInInstitution(institutionId, id) {
  const s = await store.get('sessions', id);
  if (!s || s.institutionId !== institutionId) throw notFound('Session not found.');
  return s;
}

async function getForLecturer(lecturer, id) {
  const s = await getInInstitution(lecturer.institutionId, id);
  await courses.getForLecturer(lecturer, s.courseId); // must still be assigned to the course
  return s;
}

async function close(lecturer, id) {
  const s = await getForLecturer(lecturer, id);
  if (s.status === 'CLOSED') return;
  await store.update('sessions', id, { status: 'CLOSED', closedAt: new Date().toISOString() });
  await audit.log(lecturer, 'SESSION_CLOSED', { sessionId: id });
}

async function liveCode(lecturer, id) {
  const s = await getForLecturer(lecturer, id);
  if (!isLive(s)) throw conflict('This session is closed.', 'SESSION_CLOSED');
  return codes.currentCode(s.secret);
}

async function listForCourse(lecturer, courseId) {
  await courses.getForLecturer(lecturer, courseId);
  const rows = await store.find('sessions', [['courseId', '==', courseId]]);
  return rows.map(publicSession).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}

// Open sessions a student could mark right now (their enrolled courses only).
async function openForStudent(student) {
  const myCourses = await courses.coursesForStudent(student);
  const out = [];
  for (const c of myCourses) {
    const rows = await store.find('sessions', [['courseId', '==', c.id], ['status', '==', 'OPEN']]);
    for (const s of rows) {
      if (isLive(s) && s.institutionId === student.institutionId) {
        const already = await store.get('attendance', `${s.id}_${student.id}`);
        out.push({ ...publicSession(s), courseTitle: c.title, alreadyMarked: !!already });
      }
    }
  }
  return out;
}

module.exports = { open, close, liveCode, listForCourse, openForStudent, getInInstitution, getForLecturer, isLive, publicSession };
