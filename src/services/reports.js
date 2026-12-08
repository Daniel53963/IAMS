'use strict';
const store = require('../store');
const courses = require('./courses');
const { toCsv } = require('../utils/csv');
const config = require('../config');

// Attendance percentage for every student in a course.
async function courseReport(institutionId, courseId) {
  const course = await courses.getInInstitution(institutionId, courseId);
  const inst = await store.get('institutions', institutionId);
  const threshold = inst?.attendanceThreshold ?? config.defaultAttendanceThreshold;

  const [roster, sess, marks] = await Promise.all([
    courses.roster(institutionId, courseId),
    store.find('sessions', [['courseId', '==', courseId]]),
    store.find('attendance', [['courseId', '==', courseId]]),
  ]);
  const total = sess.filter((s) => s.institutionId === institutionId).length;
  const counts = new Map();
  for (const m of marks) if (m.institutionId === institutionId) counts.set(m.studentId, (counts.get(m.studentId) || 0) + 1);

  const rows = roster
    .map((s) => {
      const attended = counts.get(s.id) || 0;
      const percent = total === 0 ? 100 : Math.round((attended / total) * 100);
      return { studentId: s.id, name: s.name, matricNo: s.matricNo, attended, total, percent, eligible: percent >= threshold };
    })
    .sort((a, b) => String(a.matricNo).localeCompare(String(b.matricNo)));

  return { course: { id: course.id, code: course.code, title: course.title, semester: course.semester }, threshold, totalSessions: total, rows };
}

function reportCsv(report) {
  const headers = ['Matric No', 'Name', 'Sessions attended', 'Total sessions', 'Percent', `Eligible (>=${report.threshold}%)`];
  const rows = report.rows.map((r) => [r.matricNo, r.name, r.attended, r.total, r.percent, r.eligible ? 'YES' : 'NO']);
  return toCsv(headers, rows);
}

module.exports = { courseReport, reportCsv };
