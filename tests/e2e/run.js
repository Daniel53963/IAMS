'use strict';
// Browser test: drives the real pages in headless Chrome against an in-memory database.
// Run with:  node tests/e2e/run.js      (needs Playwright + Chrome; not part of "npm test")
process.env.STORE = 'memory'; process.env.AUTH_MODE = 'test'; process.env.NODE_ENV = 'test';
process.env.FIREBASE_WEB_API_KEY = 'fake-key-for-tests'; process.env.FIREBASE_PROJECT_ID = 'demo';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createApp } = require('../../src/app');
const store = require('../../src/store');
const { seedSuper, buildInstitution, faceA } = require('../helpers');

const FAKE_BUNDLE = `
window.IAMSAuth = {
  init() {},
  async getToken() { return sessionStorage.getItem('tok'); },
  async signIn(email) { const u = (window.__USERS || {})[email]; if (!u) { const e = new Error('x'); e.code = 'auth/invalid-credential'; throw e; } sessionStorage.setItem('tok', 'test:' + u); },
  async signOut() { sessionStorage.removeItem('tok'); },
  async resetPassword() {},
};`;

(async () => {
  const server = await new Promise((r) => { const s = createApp().listen(0, () => r(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, path, token, body) => {
    const res = await fetch(origin + '/api/v1' + path, { method, headers: { authorization: 'Bearer test:' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  };

  await seedSuper(store);
  const wrap = { call: async (m, p, o = {}) => ({ body: await api(m, p, o.token, o.body) }) };
  const X = await buildInstitution(wrap, 'University of Testing');
  await api('POST', '/student/face/enroll', X.students[0], { descriptor: faceA, consent: true });
  const users = { 'owner@iams.test': 'super1' };
  for (const id of [X.admin, X.lect, ...X.students]) users[(await store.get('users', id)).email] = id;

  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const problems = [];
  async function newPage(width = 1100, height = 800) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    await ctx.route('**/js/firebase-bundle.js', (r) => r.fulfill({ contentType: 'application/javascript', body: FAKE_BUNDLE }));
    await ctx.addInitScript(`window.__USERS = ${JSON.stringify(users)};`);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push('PAGEERROR ' + e.message));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type().toUpperCase()} ${m.text()}`); });
    return page;
  }
  const login = async (page, email) => { await page.goto(origin + '/'); await page.fill('#email', email); await page.fill('#password', 'whatever'); await page.click('#go'); };
  const shot = (page, name) => page.screenshot({ path: `shots/${name}.png` });
  const step = (n) => console.log('  ok -', n);

  // 1. login page + wrong user
  let page = await newPage(420, 760);
  await page.goto(origin + '/');
  await page.waitForSelector('#form');
  await shot(page, '01-login-mobile');
  await page.fill('#email', 'nobody@x.test'); await page.fill('#password', 'x'); await page.click('#go');
  await page.waitForSelector('.notice.bad');
  assert.match(await page.textContent('.notice.bad'), /Wrong email or password/);
  step('login rejects unknown user with a friendly message');

  // 2. platform owner creates an institution
  page = await newPage();
  await login(page, 'owner@iams.test');
  await page.waitForURL('**/owner.html');
  await page.waitForSelector('h1:has-text("Platform owner")');
  await page.fill('input[maxlength="120"]', 'Federal Polytechnic Demo');
  await page.click('button:has-text("Create institution")');
  await page.waitForSelector('td:has-text("Federal Polytechnic Demo")');
  await shot(page, '02-owner');
  step('owner creates an institution from the UI');

  // 3. institution admin
  page = await newPage();
  await login(page, (await store.get('users', X.admin)).email);
  await page.waitForURL('**/institution.html');
  await page.waitForSelector('text=University of Testing');
  await page.waitForSelector('.big-num');
  assert.equal(await page.locator('.big-num').first().textContent(), '3');
  await page.click('button.tab:has-text("Departments")');
  await page.fill('input[maxlength="120"]', 'Mathematics');
  await page.click('button:has-text("Add department")');
  await page.waitForSelector('td:has-text("Mathematics")');
  await page.click('button.tab:has-text("Students")');
  await page.waitForSelector('td:has-text("Ada")');
  await page.locator('textarea').fill('NEW/001, Dayo Test, dayo@x.test\nNEW/002, Efe Test, efe@x.test\nBAD LINE');
  await page.click('button:has-text("Add all")');
  await page.waitForSelector('.notice:has-text("2 student(s) added")');
  await shot(page, '03-institution-students');
  await page.click('button.tab:has-text("Courses")');
  await page.click('button:has-text("Manage")');
  await page.waitForSelector('h2:has-text("CSC 101")');
  await page.locator('textarea').fill('NEW/001\nNEW/002\nNOPE/9');
  await page.click('button:has-text("Enrol these students")');
  await page.waitForSelector('.notice:has-text("Not found: NOPE/9")');
  step('institution admin: departments, bulk students, enrol by matric (unknown matric reported)');
  await page.click('button:has-text("Back to courses")');
  await page.click('button.tab:has-text("Audit log")');
  await page.waitForSelector('td:has-text("students enrolled")');
  step('audit log shows admin actions');

  // 4. lecturer starts a session; code shows
  const lect = await newPage();
  await login(lect, (await store.get('users', X.lect)).email);
  await lect.waitForURL('**/lecturer.html');
  await lect.click('button:has-text("Start attendance")');
  await lect.waitForSelector('.code-display');
  await lect.waitForFunction(() => /^\d{3} \d{3}$/.test(document.querySelector('.code-display').textContent));
  const code = (await lect.textContent('.code-display')).replace(' ', '');
  await shot(lect, '04-lecturer-live');
  step('lecturer starts a session and sees a 6-digit code: ' + code);

  // 5. student marks attendance (camera/face stubbed: real-face accuracy cannot be tested headless)
  const stu = await newPage(420, 800);
  await login(stu, (await store.get('users', X.students[0])).email);
  await stu.waitForURL('**/student.html');
  await stu.waitForSelector('h2:has-text("Open classes")');
  await stu.evaluate((d) => {
    window.IAMSFace.startCamera = async () => {}; window.IAMSFace.loadModels = async () => {};
    window.IAMSFace.capture = async () => d;
  }, faceA);
  await stu.click('button.btn-primary:has-text("Mark attendance")');
  await stu.fill('input[maxlength="6"]', '000000');
  await stu.click('button:has-text("Verify my face")');
  await stu.waitForSelector('.toast.err');
  assert.match(await stu.textContent('.toast.err'), /Wrong or expired code/);
  step('student with a wrong code is rejected in the UI');
  await stu.fill('input[maxlength="6"]', code);
  await stu.click('button:has-text("Verify my face")');
  await stu.waitForSelector('.toast.ok:has-text("marked present")');
  await shot(stu, '05-student-marked');
  await stu.click('button.tab:has-text("My attendance")');
  await stu.waitForSelector('text=100%');
  step('student with the right code + face is marked present and sees 100%');

  // 6. lecturer sees the student present (auto refresh every 5s)
  await lect.waitForSelector('tr:has-text("Ada") .badge-ok', { timeout: 9000 });
  step('lecturer screen updates live: Ada shows Present');

  // 7. unenrolled-face student sees the enrolment page; real face-api runs under the strict CSP
  const s2 = await newPage(420, 800);
  await login(s2, (await store.get('users', X.students[1])).email);
  await s2.waitForURL('**/student.html');
  await s2.waitForSelector('h2:has-text("Face enrolment")');
  await shot(s2, '06-student-enrol');
  const engine = await s2.evaluate(async () => {
    await window.IAMSFace.loadModels();
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    const faces = await faceapi.detectAllFaces(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 320 }));
    return { backend: faceapi.tf.getBackend(), faces: faces.length };
  });
  assert.equal(engine.faces, 0);
  step(`face-api models load and run under the CSP (tf backend: ${engine.backend})`);
  await s2.check('input[type="checkbox"]');
  await s2.click('button:has-text("Start camera")');
  await s2.waitForSelector('button:has-text("Capture and enrol")');
  await s2.click('button:has-text("Capture and enrol")');
  await s2.waitForSelector('.toast.err, .toast.ok', { timeout: 20000 });
  assert.match(await s2.textContent('.toast.err'), /No face found/);
  step('with the fake camera (no face) enrolment correctly refuses: "No face found"');

  // 8. a wrong-role visitor is redirected; signed-out visitor goes to login
  await stu.goto(origin + '/institution.html');
  await stu.waitForURL('**/student.html');
  step('student opening the admin page is redirected back to the student page');
  const anon = await newPage();
  await anon.goto(origin + '/lecturer.html');
  await anon.waitForURL((u) => u.pathname === '/');
  step('signed-out visitor is sent to the login page');

  // 9. mobile layout check for institution page
  const m = await newPage(390, 800);
  await login(m, (await store.get('users', X.admin)).email);
  await m.waitForSelector('.big-num');
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await shot(m, '07-institution-mobile');
  assert.equal(overflow, false, 'institution page scrolls sideways on a phone');
  step('no sideways scrolling on a 390px phone screen');

  await browser.close(); server.close();
  const csp = problems.filter((p) => /Content Security Policy|Refused to|violates/i.test(p));
  const noise = problems.filter((p) => !csp.includes(p));
  console.log(`\nCSP violations: ${csp.length}`); csp.forEach((p) => console.log('  ', p));
  console.log(`Other console errors/warnings: ${noise.length}`); noise.slice(0, 10).forEach((p) => console.log('  ', p));
  if (csp.length) process.exit(1);
})().catch((e) => { console.error('E2E FAILED:', e.message); process.exit(1); });
