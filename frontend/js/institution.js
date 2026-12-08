(async function () {
  'use strict';
  const { h, mount, api, action, field, table, badge, boot, toast, fmtTime, tabs, downloadCsv } = window.IAMS;
  const me = await boot('INSTITUTION_ADMIN');
  const app = document.getElementById('app');

  const opt = (items, label) => items.map((x) => h('option', { value: x.id }, label(x)));
  const statusBadge = (s) => badge(s, s === 'ACTIVE' ? 'ok' : 'bad');

  // ---------- Overview ----------
  async function overview(box) {
    const [students, lecturers, courses, settings] = await Promise.all([
      api('GET', '/admin/students'), api('GET', '/admin/lecturers'), api('GET', '/admin/courses'), api('GET', '/admin/settings')]);
    const th = h('input', { type: 'number', min: 0, max: 100, value: settings.attendanceThreshold, required: true });
    const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save');
    const stat = (n, l) => h('div', { class: 'card' }, h('div', { class: 'big-num' }, n), h('div', { class: 'muted' }, l));
    mount(box,
      h('div', { class: 'grid two' }, stat(students.length, 'Students'), stat(lecturers.length, 'Lecturers'), stat(courses.length, 'Courses'),
        stat(students.filter((s) => s.faceEnrolled).length, 'Students with face enrolled')),
      h('section', { class: 'card' }, h('h2', null, 'Attendance rule'),
        h('p', { class: 'muted' }, 'Students below this percentage are flagged as not eligible (for example, for exams).'),
        h('form', { class: 'row', onsubmit: action(btn, async () => { await api('PATCH', '/admin/settings', { attendanceThreshold: Number(th.value) }); }, 'Saved.') },
          field('Minimum attendance (%)', th), btn)));
  }

  // ---------- Departments ----------
  async function departments(box) {
    const list = await api('GET', '/admin/departments');
    const name = h('input', { required: true, maxlength: 120, placeholder: 'e.g. Computer Science' });
    const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Add department');
    mount(box,
      h('section', { class: 'card' }, h('form', { class: 'row', onsubmit: action(btn, async () => { await api('POST', '/admin/departments', { name: name.value }); await departments(box); }, 'Department added.') },
        field('New department', name), btn)),
      h('section', { class: 'card' }, table(['Department'], list.map((d) => [d.name]))));
  }

  // ---------- Courses ----------
  async function courses(box) {
    const [list, deps, lecturers] = await Promise.all([api('GET', '/admin/courses'), api('GET', '/admin/departments'), api('GET', '/admin/lecturers')]);
    const dep = h('select', { required: true }, opt(deps, (d) => d.name));
    const code = h('input', { required: true, maxlength: 20, placeholder: 'CSC 101' });
    const title = h('input', { required: true, maxlength: 150 });
    const level = h('input', { type: 'number', min: 100, max: 900, step: 100, placeholder: '100' });
    const sem = h('input', { required: true, maxlength: 30, placeholder: '2026/2027 First' });
    const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Create course');
    const form = h('form', { class: 'grid two', onsubmit: action(btn, async () => {
      await api('POST', '/admin/courses', { departmentId: dep.value, code: code.value, title: title.value, level: level.value || undefined, semester: sem.value });
      await courses(box);
    }, 'Course created.') }, field('Department', dep), field('Course code', code), field('Title', title), field('Level', level), field('Semester', sem), h('div', { class: 'row' }, btn));

    const rows = list.map((c) => {
      const manage = h('button', { class: 'btn btn-small' }, 'Manage');
      manage.addEventListener('click', () => manageCourse(box, c, lecturers, () => courses(box)));
      return [c.code, c.title, c.semester, c.lecturerIds.length ? c.lecturerIds.map((id) => (lecturers.find((l) => l.id === id) || {}).name || '?').join(', ') : badge('No lecturer', 'warn'), manage];
    });
    mount(box,
      h('section', { class: 'card' }, h('h2', null, 'New course'), deps.length ? form : h('p', { class: 'muted' }, 'Add a department first.')),
      h('section', { class: 'card' }, h('h2', null, 'Courses'), table(['Code', 'Title', 'Semester', 'Lecturers', ''], rows)));
  }

  async function manageCourse(box, course, lecturers, back) {
    const students = await api('GET', `/admin/courses/${course.id}/students`);
    const checks = lecturers.map((l) => {
      const cb = h('input', { type: 'checkbox', value: l.id, checked: course.lecturerIds.includes(l.id) });
      return h('div', null, h('label', null, cb, l.name));
    });
    const lbtn = h('button', { class: 'btn btn-primary' }, 'Save lecturers');
    lbtn.addEventListener('click', action(lbtn, async () => {
      const ids = checks.map((c) => c.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
      await api('PUT', `/admin/courses/${course.id}/lecturers`, { lecturerIds: ids });
      back();
    }, 'Lecturers saved.'));

    const ta = h('textarea', { placeholder: 'One matric number per line' });
    const ebtn = h('button', { class: 'btn btn-primary' }, 'Enrol these students');
    const result = h('div');
    ebtn.addEventListener('click', action(ebtn, async () => {
      const matricNos = ta.value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      if (!matricNos.length) throw new Error('Paste at least one matric number.');
      const r = await api('POST', `/admin/courses/${course.id}/enroll-by-matric`, { matricNos });
      mount(result, h('div', { class: r.missing.length ? 'notice warn' : 'notice' }, `${r.added} newly enrolled.`, r.missing.length ? ` Not found: ${r.missing.join(', ')}` : ''));
      ta.value = '';
    }));

    const rows = students.map((s) => {
      const rm = h('button', { class: 'btn btn-small btn-danger' }, 'Remove');
      rm.addEventListener('click', action(rm, async () => {
        if (!confirm(`Remove ${s.name} from ${course.code}?`)) return;
        await api('DELETE', `/admin/courses/${course.id}/students/${s.id}`);
        manageCourse(box, course, lecturers, back);
      }));
      return [s.matricNo, s.name, rm];
    });
    const done = h('button', { class: 'btn' }, 'Back to courses');
    done.addEventListener('click', back);
    mount(box, done,
      h('h2', null, `${course.code} - ${course.title}`),
      h('div', { class: 'grid two' },
        h('section', { class: 'card stack' }, h('h3', null, 'Lecturers'), lecturers.length ? checks : h('p', { class: 'muted' }, 'Add lecturers first.'), lbtn),
        h('section', { class: 'card stack' }, h('h3', null, 'Enrol students'), ta, ebtn, result)),
      h('section', { class: 'card' }, h('h3', null, `Enrolled students (${students.length})`), table(['Matric No', 'Name', ''], rows)));
  }

  // ---------- Lecturers ----------
  async function lecturers(box) {
    const [list, deps] = await Promise.all([api('GET', '/admin/lecturers'), api('GET', '/admin/departments')]);
    const name = h('input', { required: true, maxlength: 100 });
    const email = h('input', { type: 'email', required: true, maxlength: 254 });
    const staff = h('input', { maxlength: 30 });
    const dep = h('select', null, h('option', { value: '' }, '(none)'), opt(deps, (d) => d.name));
    const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Add lecturer');
    const form = h('form', { class: 'grid two', onsubmit: action(btn, async () => {
      await api('POST', '/admin/lecturers', { name: name.value, email: email.value, staffNo: staff.value || undefined, departmentId: dep.value || undefined });
      toast('Tell them to open the site and use "Forgot password" to set a password.');
      await lecturers(box);
    }, 'Lecturer added.') }, field('Full name', name), field('Email', email), field('Staff number', staff), field('Department', dep), h('div', { class: 'row' }, btn));
    mount(box, h('section', { class: 'card' }, h('h2', null, 'Add a lecturer'), form),
      h('section', { class: 'card' }, h('h2', null, 'Lecturers'), table(['Name', 'Email', 'Staff no.', 'Status', ''], list.map((l) => [l.name, l.email, l.staffNo || '-', statusBadge(l.status), statusToggle(l, () => lecturers(box))]))));
  }

  function statusToggle(u, again) {
    const b = h('button', { class: 'btn btn-small ' + (u.status === 'ACTIVE' ? 'btn-danger' : '') }, u.status === 'ACTIVE' ? 'Suspend' : 'Activate');
    b.addEventListener('click', action(b, async () => {
      if (u.status === 'ACTIVE' && !confirm(`Suspend ${u.name}? They will be signed out and blocked.`)) return;
      await api('PATCH', `/admin/users/${u.id}/status`, { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' });
      again();
    }));
    return b;
  }

  // ---------- Students ----------
  async function students(box) {
    const [list, deps] = await Promise.all([api('GET', '/admin/students'), api('GET', '/admin/departments')]);
    const name = h('input', { required: true, maxlength: 100 });
    const email = h('input', { type: 'email', required: true, maxlength: 254 });
    const matric = h('input', { required: true, maxlength: 30, placeholder: 'e.g. CSC/2024/001' });
    const level = h('input', { type: 'number', min: 100, max: 900, step: 100 });
    const dep = h('select', null, h('option', { value: '' }, '(none)'), opt(deps, (d) => d.name));
    const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Add student');
    const form = h('form', { class: 'grid two', onsubmit: action(btn, async () => {
      await api('POST', '/admin/students', { name: name.value, email: email.value, matricNo: matric.value, level: level.value || undefined, departmentId: dep.value || undefined });
      await students(box);
    }, 'Student added.') }, field('Full name', name), field('Email', email), field('Matric number', matric), field('Level', level), field('Department', dep), h('div', { class: 'row' }, btn));

    const bulk = h('textarea', { placeholder: 'One student per line:\nmatricNo, Full Name, email' });
    const bbtn = h('button', { class: 'btn btn-primary' }, 'Add all');
    const out = h('div');
    bbtn.addEventListener('click', action(bbtn, async () => {
      const rows = bulk.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const [matricNo, nm, em] = l.split(',').map((x) => (x || '').trim());
        return { matricNo, name: nm, email: em };
      });
      if (!rows.length) throw new Error('Paste at least one line.');
      let created = 0; const failed = [];
      for (let i = 0; i < rows.length; i += 200) {
        const r = await api('POST', '/admin/students/bulk', { students: rows.slice(i, i + 200) });
        created += r.created; failed.push(...r.failed);
      }
      mount(out, h('div', { class: failed.length ? 'notice warn' : 'notice' }, `${created} student(s) added.`),
        failed.length ? table(['Matric', 'Email', 'Why not'], failed.map((f) => [f.matricNo, f.email, f.reason])) : null);
      bulk.value = '';
    }));

    const rows = list.map((s) => {
      const reset = h('button', { class: 'btn btn-small' }, 'Reset face');
      reset.addEventListener('click', action(reset, async () => {
        if (!confirm(`Delete ${s.name}'s face data so they can enrol again?`)) return;
        await api('POST', `/admin/students/${s.id}/reset-face`);
        await students(box);
      }));
      return [s.matricNo, s.name, s.email, s.faceEnrolled ? badge('Enrolled', 'ok') : badge('Not yet', 'warn'), statusBadge(s.status), h('div', { class: 'row' }, reset, statusToggle(s, () => students(box)))];
    });
    mount(box,
      h('div', { class: 'grid two' },
        h('section', { class: 'card' }, h('h2', null, 'Add one student'), form),
        h('section', { class: 'card stack' }, h('h2', null, 'Add many students'), h('p', { class: 'muted small' }, 'Paste from a spreadsheet: matric number, name, email (up to 200 per click).'), bulk, bbtn, out)),
      h('section', { class: 'card' }, h('h2', null, `Students (${list.length})`), table(['Matric', 'Name', 'Email', 'Face', 'Status', ''], rows)));
  }

  // ---------- Reports ----------
  async function reports(box) {
    const list = await api('GET', '/admin/courses');
    const sel = h('select', null, opt(list, (c) => `${c.code} - ${c.title} (${c.semester})`));
    const out = h('div');
    const show = h('button', { class: 'btn btn-primary' }, 'Show report');
    show.addEventListener('click', action(show, async () => {
      if (!sel.value) return;
      const r = await api('GET', `/admin/courses/${sel.value}/report`);
      const csv = h('button', { class: 'btn' }, 'Download CSV');
      csv.addEventListener('click', action(csv, () => downloadCsv(`/admin/courses/${sel.value}/report.csv`, `${r.course.code}-attendance.csv`)));
      mount(out, h('p', null, `${r.totalSessions} session(s) held. Minimum to be eligible: ${r.threshold}%.`), csv,
        table(['Matric', 'Name', 'Attended', 'Percent', 'Eligible'], r.rows.map((x) => [x.matricNo, x.name, `${x.attended}/${x.total}`, `${x.percent}%`, badge(x.eligible ? 'Yes' : 'No', x.eligible ? 'ok' : 'bad')])));
    }));
    mount(box, h('section', { class: 'card stack' }, h('h2', null, 'Course attendance report'), list.length ? h('div', { class: 'row' }, sel, show) : h('p', { class: 'muted' }, 'No courses yet.'), out));
  }

  // ---------- Audit log ----------
  async function audit(box) {
    const list = await api('GET', '/admin/audit-logs');
    mount(box, h('section', { class: 'card' }, h('h2', null, 'Recent activity'), table(['When', 'Action', 'By', 'Details'],
      list.map((l) => [fmtTime(l.at), l.action.replace(/_/g, ' ').toLowerCase(), l.actorRole.replace(/_/g, ' ').toLowerCase(), JSON.stringify(l.details)]))));
  }

  mount(app, h('h1', null, me.institution.name));
  const holder = h('div');
  app.append(holder);
  tabs(holder, { Overview: overview, Departments: departments, Courses: courses, Lecturers: lecturers, Students: students, Reports: reports, 'Audit log': audit });
})();
