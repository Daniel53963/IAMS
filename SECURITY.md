# IAMS security notes

What is protected, how it was checked, and what is **not** solved. Read the last section before launch.

## How it is protected

| Risk | Protection | Checked by |
|---|---|---|
| Someone opens a page/API they should not | Role comes from **our database** (never from the browser); every route is role-gated on the server | `tests/security.test.js` |
| One institution seeing another's data | Every record carries `institutionId`; the institution always comes from the signed-in user, never from the request; cross-institution ids return 404 | `TENANT ISOLATION` tests |
| Browser talking to the database directly | Firestore rules deny **all** client access (`firestore.rules`); only the server (Admin SDK) reads/writes | rules file + design |
| Marking attendance for a friend | Needs the class code **and** a face match with your own enrolled face; one record per student per session (database-enforced) | `PROXY ATTENDANCE` test |
| Guessing the 6-digit code | Code changes every minute, 8 tries per minute per student, then blocked | rate-limit test |
| Face data leaking | Only a 128-number template is stored (never a photo); it is stripped from every API response and never appears in logs/audit entries | `never contain face data` test |
| Replacing someone's face template | Enrolment is refused if a face is already enrolled; only the institution admin can reset (and it is audited) | enrolment test |
| Passwords | Never touch our server: Firebase Authentication stores and checks them | design |
| Forged logins | Firebase ID tokens verified server-side on every request | design |
| Suspended people staying in | Profile status is checked on every request, plus the login is disabled | suspend tests |
| Script injection (XSS) | Pages build content as text only; strict Content-Security-Policy (no inline script/style, same-origin only); 0 violations in browser test | `tests/e2e/run.js` |
| Spreadsheet formula injection | CSV export neutralises cells starting with `= + - @` | CSV test |
| Mass assignment / junk input | Every input validated with strict schemas (unknown fields rejected); 50 KB body limit | validation tests |
| Test shortcuts reaching production | Fake database/login refuse to start unless `NODE_ENV=test` | `tests/config.test.js` |
| Vulnerable libraries | `npm audit`: 0 vulnerabilities | run `npm audit` |
| Secrets in Git | `.env` and service-account keys are in `.gitignore`; only `.env.example` is committed | `.gitignore` |

Everything on the server is logged to the **audit log** for institution admins: account creation, suspensions, face resets, enrolments, manual attendance changes, face mismatches.

## Known limits (be honest with your customers)

1. **No liveness check.** A high-quality photo or video of an enrolled student held to the camera may fool face matching. Mitigations today: the rotating class code, per-student rate limit, audit log of mismatches, lecturer spot-checks and manual override. For high-stakes use (exams), add a liveness step or a second factor before relying on it.
2. **The class code can be relayed.** A student in the room can send the code to a friend who is outside; the friend would still need to pass **their own** face check, but they could do it from anywhere. Mitigations: lecturers should show the code only on the projector, close sessions promptly, and spot-check. Location checks are unreliable indoors and were deliberately not added.
3. **Face recognition is probabilistic.** It can wrongly reject (poor light, glasses, camera quality) or, rarely, wrongly accept. Lecturer **manual marking** exists for this reason. Tune `FACE_MATCH_THRESHOLD` (smaller = stricter) after a real trial in your classrooms.
4. **No "delete this student's data" button yet.** Admins can reset a face template; full erasure (needed for data-protection requests) must currently be done in the Firebase console. Face templates are biometric data under the Nigeria Data Protection Act 2023: get legal advice, publish a privacy notice, register as required, and keep the consent step.
5. **Backups:** turn on Firestore scheduled backups/exports in Google Cloud before real data arrives.
6. **Audit log growth:** the list shows the newest 200 entries; for very large institutions add paging later.
7. **Token validity:** a suspended user is blocked immediately by our own check; Firebase tokens themselves live up to 1 hour.

## Before you go live (checklist)

- [ ] `NODE_ENV=production` and `TRUST_PROXY=1` set on the host
- [ ] Service-account key stored only as a host secret (never in Git, never emailed)
- [ ] `firestore.rules` deployed (all client access denied)
- [ ] Firebase Authentication: **Email/Password** on, **Authorized domains** limited to your own domain
- [ ] Site is served over **HTTPS** (the camera will not work otherwise)
- [ ] Platform-owner account created and password set; other test accounts deleted
- [ ] Firestore backups enabled; Google Cloud budget alert set
- [ ] Privacy notice + consent wording reviewed by a lawyer
- [ ] A pilot with one real class before wider rollout
