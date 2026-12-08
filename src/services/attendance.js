'use strict';
const store = require('../store');
const audit = require('./audit');
const codes = require('./codes');
const face = require('./face');
const sessions = require('./sessions');
const courses = require('./courses');
const config = require('../config');
const { badRequest, forbidden, conflict, notFound } = require('../utils/errors');

// Student marks themselves present: needs (1) enrolment, (2) the code from the room, (3) their own face.
async function markSelf(student, sessionId, { code, descriptor }) {
  if (!student.faceDescriptor) throw forbidden('Enrol your face first (Profile > Face enrolment).', 'FACE_NOT_ENROLLED');
  if (!face.isValidDescriptor(descriptor)) throw badRequest('Face data is invalid. Please try again.');

  const session = await sessions.getInInstitution(student.institutionId, sessionId);
  const enrolled = await store.get('enrollments', `${session.courseId}_${student.id}`);
  if (!enrolled) throw forbidden('You are not enrolled in this course.');
  if (!sessions.isLive(session)) throw conflict('This session is closed.', 'SESSION_CLOSED');

  // Same generic message for a wrong code, so nobody can learn anything from the reply.
  if (!codes.verifyCode(session.secret, code)) throw badRequest('Wrong or expired code. Check the screen and try again.', 'BAD_CODE');

  const result = face.compare(student.faceDescriptor, descriptor, config.faceMatchThreshold);
  if (!result.match) {
    await audit.log(student, 'FACE_MISMATCH', { sessionId });
    throw forbidden('Your face did not match the enrolled face. Try again in good light.', 'FACE_MISMATCH');
  }

  const rec = {
    institutionId: student.institutionId,
    courseId: session.courseId,
    sessionId,
    studentId: student.id,
    method: 'FACE',
    distance: result.distance,
    markedAt: new Date().toISOString(),
  };
  try {
    await store.create('attendance', `${sessionId}_${student.id}`, rec); // one record per student per session
  } catch (e) {
    if (e.code === 'ALREADY_EXISTS') throw conflict('You are already marked present for this session.', 'ALREADY_MARKED');
    throw e;
  }
  return { markedAt: rec.markedAt };
}

// Lecturer fixes a record by hand (e.g. a student whose camera failed). Always audited.
async function manualMark(lecturer, sessionId, studentId, present) {
  const session = await sessions.getForLecturer(lecturer, sessionId);
  const enrolled = await store.get('enrollments', `${session.courseId}_${studentId}`);
  if (!enrolled) throw badRequest('That student is not enrolled in this course.');
  const id = `${sessionId}_${studentId}`;
  if (present) {
    await store.set('attendance', id, {
      institutionId: session.institutionId, courseId: session.courseId, sessionId, studentId,
      method: 'MANUAL', distance: null, markedAt: new Date().toISOString(), markedBy: lecturer.id,
    });
  } else {
    await store.remove('attendance', id);
  }
  await audit.log(lecturer, present ? 'MANUAL_PRESENT' : 'MANUAL_ABSENT', { sessionId, studentId });
}

// Live view for the lecturer: roster with present/absent for one session.
async function sessionSheet(lecturer, sessionId) {
  const session = await sessions.getForLecturer(lecturer, sessionId);
  const [roster, marks] = await Promise.all([
    courses.roster(session.institutionId, session.courseId),
    store.find('attendance', [['sessionId', '==', sessionId]]),
  ]);
  const byStudent = new Map(marks.map((m) => [m.studentId, m]));
  const rows = roster
    .map((s) => ({
      studentId: s.id, name: s.name, matricNo: s.matricNo,
      present: byStudent.has(s.id), method: byStudent.get(s.id)?.method || null, markedAt: byStudent.get(s.id)?.markedAt || null,
    }))
    .sort((a, b) => String(a.matricNo).localeCompare(String(b.matricNo)));
  return { session: sessions.publicSession(session), presentCount: rows.filter((r) => r.present).length, total: rows.length, rows };
}

// A student's own history with percentages per course.
async function myAttendance(student) {
  const myCourses = await courses.coursesForStudent(student);
  const inst = await store.get('institutions', student.institutionId);
  const threshold = inst?.attendanceThreshold ?? config.defaultAttendanceThreshold;
  const out = [];
  for (const c of myCourses) {
    const sess = await store.find('sessions', [['courseId', '==', c.id]]);
    const closedOrDone = sess.filter((s) => s.institutionId === student.institutionId);
    const marks = await store.find('attendance', [['courseId', '==', c.id], ['studentId', '==', student.id]]);
    const total = closedOrDone.length;
    const attended = marks.length;
    const percent = total === 0 ? 100 : Math.round((attended / total) * 100);
    out.push({ courseId: c.id, code: c.code, title: c.title, attended, total, percent, belowThreshold: percent < threshold, threshold });
  }
  return out;
}

module.exports = { markSelf, manualMark, sessionSheet, myAttendance };
