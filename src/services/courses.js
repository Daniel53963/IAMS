'use strict';
const store = require('../store');
const audit = require('./audit');
const { notFound, badRequest, conflict, forbidden } = require('../utils/errors');

async function createDepartment(actor, institutionId, name) {
  const id = store.newId();
  const doc = { institutionId, name, createdAt: new Date().toISOString() };
  await store.create('departments', id, doc);
  await audit.log(actor, 'DEPARTMENT_CREATED', { name });
  return { ...doc, id };
}

async function listDepartments(institutionId) {
  const rows = await store.find('departments', [['institutionId', '==', institutionId]]);
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

async function createCourse(actor, institutionId, { departmentId, code, title, level, semester }) {
  const dep = await store.get('departments', departmentId);
  if (!dep || dep.institutionId !== institutionId) throw badRequest('Unknown department.');
  code = code.toUpperCase();
  const id = store.newId();
  try {
    await store.create('keys', `${institutionId}:COURSE:${code}:${semester}`, { institutionId });
  } catch (e) {
    if (e.code === 'ALREADY_EXISTS') throw conflict('That course code already exists for this semester.', 'COURSE_EXISTS');
    throw e;
  }
  const doc = { institutionId, departmentId, code, title, level: level || null, semester, lecturerIds: [], createdAt: new Date().toISOString() };
  await store.create('courses', id, doc);
  await audit.log(actor, 'COURSE_CREATED', { code, semester });
  return { ...doc, id };
}

// Course lookup that can never leak across institutions.
async function getInInstitution(institutionId, id) {
  const c = await store.get('courses', id);
  if (!c || c.institutionId !== institutionId) throw notFound('Course not found.');
  return c;
}

// A lecturer may only touch courses they are assigned to.
async function getForLecturer(user, id) {
  const c = await getInInstitution(user.institutionId, id);
  if (!c.lecturerIds.includes(user.id)) throw forbidden('You are not assigned to this course.');
  return c;
}

async function listCourses(institutionId) {
  const rows = await store.find('courses', [['institutionId', '==', institutionId]]);
  return rows.sort((a, b) => a.code.localeCompare(b.code));
}

async function listForLecturer(user) {
  // One filter only (so Firestore never needs a custom index); the institution check is done here.
  const rows = await store.find('courses', [['lecturerIds', 'array-contains', user.id]]);
  return rows.filter((c) => c.institutionId === user.institutionId);
}

async function assignLecturers(actor, institutionId, courseId, lecturerIds) {
  await getInInstitution(institutionId, courseId);
  for (const lid of lecturerIds) {
    const l = await store.get('users', lid);
    if (!l || l.institutionId !== institutionId || l.role !== 'LECTURER') throw badRequest('One of the lecturers is invalid.');
  }
  await store.update('courses', courseId, { lecturerIds: [...new Set(lecturerIds)] });
  await audit.log(actor, 'LECTURERS_ASSIGNED', { courseId, lecturerIds });
}

// Enrol students by their database ids.
async function enroll(actor, institutionId, courseId, studentIds) {
  await getInInstitution(institutionId, courseId);
  let added = 0;
  for (const sid of studentIds) {
    const s = await store.get('users', sid);
    if (!s || s.institutionId !== institutionId || s.role !== 'STUDENT') throw badRequest('One of the students is invalid.');
    const id = `${courseId}_${sid}`;
    try {
      await store.create('enrollments', id, { institutionId, courseId, studentId: sid, at: new Date().toISOString() });
      added++;
    } catch (e) {
      if (e.code !== 'ALREADY_EXISTS') throw e;
    }
  }
  await audit.log(actor, 'STUDENTS_ENROLLED', { courseId, added });
  return { added };
}

// Enrol students by matric number (handy for pasting a class list).
async function enrollByMatric(actor, institutionId, courseId, matricNos) {
  await getInInstitution(institutionId, courseId);
  const students = await store.find('users', [['institutionId', '==', institutionId], ['role', '==', 'STUDENT']]);
  const byMatric = new Map(students.map((s) => [String(s.matricNo).toLowerCase(), s]));
  const found = [];
  const missing = [];
  for (const m of matricNos) {
    const s = byMatric.get(m.toLowerCase());
    if (s) found.push(s.id);
    else missing.push(m);
  }
  const { added } = await enroll(actor, institutionId, courseId, found);
  return { added, missing };
}

async function unenroll(actor, institutionId, courseId, studentId) {
  await getInInstitution(institutionId, courseId);
  await store.remove('enrollments', `${courseId}_${studentId}`);
  await audit.log(actor, 'STUDENT_UNENROLLED', { courseId, studentId });
}

async function roster(institutionId, courseId) {
  const enrol = await store.find('enrollments', [['institutionId', '==', institutionId], ['courseId', '==', courseId]]);
  const students = await store.getMany('users', enrol.map((e) => e.studentId));
  return students.filter((s) => s.institutionId === institutionId);
}

async function coursesForStudent(user) {
  const enrol = await store.find('enrollments', [['institutionId', '==', user.institutionId], ['studentId', '==', user.id]]);
  const out = [];
  for (const e of enrol) {
    const c = await store.get('courses', e.courseId);
    if (c && c.institutionId === user.institutionId) out.push(c);
  }
  return out.sort((a, b) => a.code.localeCompare(b.code));
}

module.exports = {
  createDepartment, listDepartments, createCourse, getInInstitution, getForLecturer, listCourses,
  listForLecturer, assignLecturers, enroll, enrollByMatric, unenroll, roster, coursesForStudent,
};
