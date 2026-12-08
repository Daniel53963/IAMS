(async function () {
  'use strict';
  const { h, mount, api, action, field, table, badge, boot, toast, fmtTime, downloadCsv } = window.IAMS;
  const me = await boot('LECTURER');
  const app = document.getElementById('app');
  let timers = [];
  const stopTimers = () => { timers.forEach(clearInterval); timers = []; };

  // ---------- Course list ----------
  async function home() {
    stopTimers();
    const courses = await api('GET', '/lecturer/courses');
    const cards = [];
    for (const c of courses) {
      const sessions = await api('GET', `/lecturer/courses/${c.id}/sessions`);
      const live = sessions.find((s) => s.status === 'OPEN');
      cards.push(courseCard(c, sessions, live));
    }
    mount(app, h('h1', null, 'My courses'),
      courses.length ? cards : h('div', { class: 'notice' }, 'You are not assigned to any course yet. Ask your institution admin.'));
  }

  function courseCard(c, sessions, live) {
    const title = h('input', { maxlength: 120, value: 'Class on ' + new Date().toLocaleDateString([], { dateStyle: 'medium' }) });
    const start = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Start attendance');
    const startForm = h('form', { class: 'row', onsubmit: action(start, async () => {
      const s = await api('POST', '/lecturer/sessions', { courseId: c.id, title: title.value });
      await liveView(s.id);
    }) }, field('Session title', title), start);

    const open = h('button', { class: 'btn btn-primary' }, 'Open live screen');
    open.addEventListener('click', () => liveView(live.id));

    const past = sessions.filter((s) => s.status !== 'OPEN').map((s) => {
      const v = h('button', { class: 'btn btn-small' }, 'View / edit');
      v.addEventListener('click', () => liveView(s.id));
      return [s.title, fmtTime(s.openedAt), v];
    });

    const rep = h('button', { class: 'btn' }, 'Report');
    rep.addEventListener('click', () => report(c));

    return h('section', { class: 'card stack' },
      h('div', { class: 'row' }, h('h2', null, `${c.code} - ${c.title}`), h('span', { class: 'spacer' }), badge(c.semester), rep),
      live ? h('div', { class: 'notice' }, `A session is open: ${live.title}. `, open) : startForm,
      past.length ? h('details', null, h('summary', null, `Past sessions (${past.length})`), table(['Title', 'Opened', ''], past)) : null);
  }

  // ---------- Live session ----------
  async function liveView(sessionId) {
    stopTimers();
    const codeBox = h('div', { class: 'code-display', 'aria-live': 'polite' }, '------');
    const meter = h('i');
    const meterWrap = h('div', { class: 'meter' }, meter);
    const sheetBox = h('div');
    const head = h('div');
    let remaining = 0;
    let isOpen = true;

    async function refreshCode() {
      if (!isOpen) return;
      try {
        const c = await api('GET', `/lecturer/sessions/${sessionId}/code`);
        codeBox.textContent = c.code.slice(0, 3) + ' ' + c.code.slice(3);
        remaining = c.expiresInSeconds;
      } catch (e) { if (e.code === 'SESSION_CLOSED') isOpen = false; }
    }
    async function refreshSheet() {
      const sh = await api('GET', `/lecturer/sessions/${sessionId}`);
      isOpen = sh.session.status === 'OPEN';
      const close = h('button', { class: 'btn btn-danger' }, 'Close session');
      close.addEventListener('click', action(close, async () => {
        if (!confirm('Close this session? Students will no longer be able to mark.')) return;
        await api('POST', `/lecturer/sessions/${sessionId}/close`);
        await liveView(sessionId);
      }));
      const back = h('button', { class: 'btn' }, 'Back');
      back.addEventListener('click', home);
      mount(head, h('div', { class: 'row' }, back, h('h1', null, sh.session.title), h('span', { class: 'spacer' }), isOpen ? close : badge('Closed', 'neutral')),
        h('p', { class: 'muted' }, `${sh.session.courseCode} - ${fmtTime(sh.session.openedAt)}`));
      codeBox.classList.toggle('hidden', !isOpen);
      meterWrap.classList.toggle('hidden', !isOpen);

      const rows = sh.rows.map((r) => {
        const t = h('button', { class: 'btn btn-small' }, r.present ? 'Mark absent' : 'Mark present');
        t.addEventListener('click', action(t, async () => {
          await api('PUT', `/lecturer/sessions/${sessionId}/students/${r.studentId}`, { present: !r.present });
          await refreshSheet();
        }));
        return [r.matricNo, r.name, r.present ? badge(r.method === 'MANUAL' ? 'Present (manual)' : 'Present', 'ok') : badge('Absent', 'bad'), r.markedAt ? fmtTime(r.markedAt) : '-', t];
      });
      mount(sheetBox, h('section', { class: 'card' }, h('h2', null, `Present: ${sh.presentCount} / ${sh.total}`),
        table(['Matric', 'Name', 'Status', 'Time', ''], rows)));
    }

    mount(app, head,
      h('section', { class: 'card stack' }, h('p', { class: 'center muted' }, 'Show this code to the class (projector or board). It changes every minute.'), codeBox, meterWrap), sheetBox);
    await refreshSheet();
    await refreshCode();
    timers.push(setInterval(() => {
      if (!isOpen) return;
      remaining = Math.max(0, remaining - 1);
      meter.style.width = Math.round((remaining / 60) * 100) + '%';
      if (remaining <= 0) refreshCode();
    }, 1000));
    timers.push(setInterval(() => { refreshSheet().catch(() => {}); }, 5000));
  }

  // ---------- Report ----------
  async function report(c) {
    stopTimers();
    const r = await api('GET', `/lecturer/courses/${c.id}/report`);
    const csv = h('button', { class: 'btn' }, 'Download CSV');
    csv.addEventListener('click', action(csv, () => downloadCsv(`/lecturer/courses/${c.id}/report.csv`, `${r.course.code}-attendance.csv`)));
    const back = h('button', { class: 'btn' }, 'Back');
    back.addEventListener('click', home);
    mount(app, h('div', { class: 'row' }, back, h('h1', null, `${r.course.code} report`)),
      h('section', { class: 'card stack' }, h('p', null, `${r.totalSessions} session(s) held. Minimum to be eligible: ${r.threshold}%.`), csv,
        table(['Matric', 'Name', 'Attended', 'Percent', 'Eligible'], r.rows.map((x) => [x.matricNo, x.name, `${x.attended}/${x.total}`, `${x.percent}%`, badge(x.eligible ? 'Yes' : 'No', x.eligible ? 'ok' : 'bad')]))));
  }

  await home();
})();
