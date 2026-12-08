'use strict';
const { z } = require('zod');

const id = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, 'invalid id');
const text = (min, max) => z.string().trim().min(min).max(max);
const email = z.string().trim().toLowerCase().email().max(254);
const matric = z.string().trim().regex(/^[A-Za-z0-9/\-_.]{3,30}$/, 'Matric number may only contain letters, digits and / - _ .');
const code6 = z.string().regex(/^\d{6}$/, 'Code must be 6 digits');

const studentRow = z.object({ email, name: text(2, 100), matricNo: matric, departmentId: id.optional(), level: z.coerce.number().int().min(100).max(900).optional() }).strict();

const S = {
  params: { id: z.object({ id }), courseId: z.object({ courseId: id }), idAndStudent: z.object({ id, studentId: id }), idAndCourse: z.object({ id, courseId: id }) },

  institution: z.object({ name: text(3, 120), shortName: text(1, 20).optional(), type: z.enum(['UNIVERSITY', 'POLYTECHNIC', 'COLLEGE_OF_EDUCATION', 'OTHER']) }).strict(),
  institutionStatus: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).strict(),
  admin: z.object({ email, name: text(2, 100) }).strict(),

  department: z.object({ name: text(2, 120) }).strict(),
  course: z.object({ departmentId: id, code: text(2, 20).regex(/^[A-Za-z0-9 ]+$/), title: text(2, 150), level: z.coerce.number().int().min(100).max(900).optional(), semester: text(3, 30) }).strict(),
  assignLecturers: z.object({ lecturerIds: z.array(id).max(20) }).strict(),
  enrollIds: z.object({ studentIds: z.array(id).min(1).max(500) }).strict(),
  enrollMatric: z.object({ matricNos: z.array(matric).min(1).max(500) }).strict(),

  lecturer: z.object({ email, name: text(2, 100), staffNo: text(2, 30).optional(), departmentId: id.optional() }).strict(),
  student: studentRow,
  studentRow,
  // Rows are checked one by one in the route, so one bad line does not reject the whole batch.
  studentBulk: z.object({ students: z.array(z.unknown()).min(1).max(200) }).strict(),
  userStatus: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).strict(),
  settings: z.object({ attendanceThreshold: z.coerce.number().int().min(0).max(100) }).strict(),

  openSession: z.object({ courseId: id, title: text(2, 120) }).strict(),
  manualMark: z.object({ present: z.boolean() }).strict(),
  faceEnroll: z.object({ descriptor: z.array(z.number()).length(128), consent: z.literal(true) }).strict(),
  mark: z.object({ code: code6, descriptor: z.array(z.number()).length(128) }).strict(),
  courseQuery: z.object({ courseId: id }),
};

module.exports = S;
