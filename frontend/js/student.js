(async function () {
  'use strict';
  const { h, mount, api, action, field, table, badge, boot, toast, fmtTime, tabs } = window.IAMS;
  const me = await boot('STUDENT');
  const app = document.getElementById('app');
  let faceEnrolled = me.user.faceEnrolled;
  let timers = [];
  const stopAll = () => { timers.forEach(clearInterval); timers = []; window.IAMSFace.stopCamera(); };

  const camBox = (video) => h('div', { class: 'cam' }, video);

  // ---------- Mark attendance ----------
  async function mark(box) {
    stopAll();
    if (!faceEnrolled) {
      mount(box, h('div', { class: 'notice warn' }, 'You must enrol your face before you can mark attendance. Open the "Face enrolment" tab.'));
      return;
    }
    const list = await api('GET', '/student/sessions/open');
    const refresh = h('button', { class: 'btn' }, 'Refresh');
    refresh.addEventListener('click', () => mark(box));
    const panel = h('div');
    const cards = list.map((s) => {
      const go = h('button', { class: 'btn btn-primary', disabled: s.alreadyMarked }, s.alreadyMarked ? 'Already marked' : 'Mark attendance');
      go.addEventListener('click', () => markPanel(panel, s, () => mark(box)));
      return h('section', { class: 'card' }, h('div', { class: 'row' }, h('div', null, h('h3', null, `${s.courseCode} - ${s.courseTitle}`), h('div', { class: 'muted small' }, s.title)), h('span', { class: 'spacer' }), s.alreadyMarked ? badge('Present', 'ok') : null, go));
    });
    mount(box, h('div', { class: 'row' }, h('h2', null, 'Open classes'), h('span', { class: 'spacer' }), refresh),
      list.length ? cards : h('div', { class: 'notice' }, 'No class is open right now. When your lecturer starts attendance, tap Refresh.'), panel);
  }

  async function markPanel(panel, session, done) {
    stopAll();
    const code = h('input', { inputmode: 'numeric', pattern: '[0-9]*', maxlength: 6, autocomplete: 'one-time-code', placeholder: '6-digit code from the screen' });
    const video = h('video', { playsinline: true, muted: true });
    const status = h('p', { class: 'muted center' }, 'Starting camera...');
    const btn = h('button', { class: 'btn btn-primary btn-block', disabled: true }, 'Verify my face and mark attendance');
    mount(panel, h('section', { class: 'card stack' }, h('h3', null, `Mark: ${session.courseCode}`), field('Code shown by your lecturer', code), camBox(video), status, btn));
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      await window.IAMSFace.startCamera(video);
      status.textContent = 'Loading face recognition (first time takes a few seconds)...';
      await window.IAMSFace.loadModels();
      status.textContent = 'Look straight at the camera, then tap the button.';
      btn.disabled = false;
    } catch (e) { status.textContent = e.message; return; }

    btn.addEventListener('click', action(btn, async () => {
      if (!/^\d{6}$/.test(code.value.trim())) throw new Error('Enter the 6-digit code first.');
      status.textContent = 'Checking your face...';
      try {
        const descriptor = await window.IAMSFace.capture(video, 1);
        await api('POST', `/student/sessions/${session.id}/mark`, { code: code.value.trim(), descriptor });
        window.IAMSFace.stopCamera();
        toast('You are marked present.', 'ok');
        done();
      } catch (e) {
        status.textContent = e.message;
        throw e;
      }
    }));
  }

  // ---------- My attendance ----------
  async function mine(box) {
    stopAll();
    const rows = await api('GET', '/student/attendance');
    const cards = rows.map((r) => {
      const fill = h('i');
      fill.style.width = r.percent + '%';
      return h('section', { class: 'card stack' },
        h('div', { class: 'row' }, h('h3', null, `${r.code} - ${r.title}`), h('span', { class: 'spacer' }), badge(r.belowThreshold ? 'Below ' + r.threshold + '%' : 'On track', r.belowThreshold ? 'bad' : 'ok')),
        h('div', { class: 'bar ' + (r.belowThreshold ? 'low' : 'good') }, fill),
        h('div', { class: 'muted' }, `${r.attended} of ${r.total} classes - ${r.percent}%`));
    });
    mount(box, h('h2', null, 'My attendance'), rows.length ? cards : h('div', { class: 'notice' }, 'You are not enrolled in any course yet.'));
  }

  // ---------- Face enrolment ----------
  async function enrol(box) {
    stopAll();
    if (faceEnrolled) {
      mount(box, h('section', { class: 'card stack' }, h('h2', null, 'Face enrolment'), h('div', { class: 'notice' }, 'Your face is enrolled. You can mark attendance.'),
        h('p', { class: 'muted small' }, 'To enrol again (for example after a big change in appearance), ask your institution admin to reset your face data.')));
      return;
    }
    const consent = h('input', { type: 'checkbox' });
    const video = h('video', { playsinline: true, muted: true });
    const status = h('p', { class: 'muted center' }, 'Tick the box, then start the camera.');
    const start = h('button', { class: 'btn btn-primary' }, 'Start camera');
    const snap = h('button', { class: 'btn btn-primary hidden' }, 'Capture and enrol');
    start.addEventListener('click', action(start, async () => {
      if (!consent.checked) throw new Error('Please tick the consent box first.');
      try {
        await window.IAMSFace.startCamera(video);
        status.textContent = 'Loading face recognition (first time takes a few seconds)...';
        await window.IAMSFace.loadModels();
        status.textContent = 'Look straight at the camera in good light, then tap Capture.';
        start.classList.add('hidden'); snap.classList.remove('hidden');
      } catch (e) { status.textContent = e.message; throw e; }
    }));
    snap.addEventListener('click', action(snap, async () => {
      status.textContent = 'Capturing... keep still.';
      try {
        const descriptor = await window.IAMSFace.capture(video, 3);
        await api('POST', '/student/face/enroll', { descriptor, consent: consent.checked });
        faceEnrolled = true;
        window.IAMSFace.stopCamera();
        toast('Face enrolled.', 'ok');
        enrol(box);
      } catch (e) { status.textContent = e.message; throw e; }
    }));
    mount(box, h('section', { class: 'card stack' }, h('h2', null, 'Face enrolment'),
      h('div', { class: 'notice warn' },
        h('strong', null, 'Before you continue. '),
        'Your face is turned into a set of numbers (a template) on your own device. The picture is never uploaded or saved. ',
        'The template is used only to confirm it is really you when you mark attendance, and only your institution admin can delete it. ',
        'Do not enrol with a photo or screen; use your real face.'),
      h('label', null, consent, 'I understand and agree to my face template being stored for attendance.'),
      camBox(video), status, h('div', { class: 'row' }, start, snap)));
  }

  mount(app, h('h1', null, 'Hello, ' + me.user.name.split(' ')[0]));
  const holder = h('div');
  app.append(holder);
  tabs(holder, { 'Mark attendance': mark, 'My attendance': mine, 'Face enrolment': enrol }, faceEnrolled ? 'Mark attendance' : 'Face enrolment');
})();
