# IAMS - Intelligent Attendance Management System

Attendance for universities, polytechnics and colleges. Lecturers open a class session and show a rotating 6-digit code; students enter the code and confirm with their **face**. Many institutions can use one deployment, and each only ever sees its own data.

**Stack:** HTML + CSS + JavaScript pages (no framework) - Node.js + Express backend - Firebase Authentication - Firestore database (accessed only by the server).

**Roles:** Platform owner (you) -> Institution admin -> Lecturer -> Student.

```
src/            the server (routes -> services -> database)
frontend/       the website (login, owner, institution, lecturer, student pages)
tests/          automated tests (npm test) + browser test (tests/e2e/run.js)
scripts/        one-off tools (create the platform owner, rebuild client files)
firestore.rules database lock: no direct browser access at all
SECURITY.md     what is protected, what is NOT solved, and the launch checklist
```

---

## PART 1 - Set up Firebase (about 15 minutes)

1. Go to **console.firebase.google.com** -> **Add project** -> name it (e.g. `iams-prod`). Turn **Google Analytics OFF**.
2. **Build -> Authentication -> Get started -> Email/Password -> Enable -> Save.**
3. **Build -> Firestore Database -> Create database.**
   - Edition: choose **Standard**.
   - Location: the closest to Nigeria that is offered (Johannesburg if listed, otherwise Europe). **You cannot change it later.**
   - Mode: **Production mode**.
4. **Firestore -> Rules tab:** delete everything, paste the contents of the `firestore.rules` file from this project, click **Publish**.
5. **Project settings (gear icon) -> General -> Your apps -> Web (`</>`)** -> register an app named `iams-web`. Copy these four values for later: `apiKey`, `authDomain`, `projectId`, `appId`.
6. **Project settings -> Service accounts -> Generate new private key.** A `.json` file downloads. **This is a master key.** Move it to a folder **outside** this project (e.g. `C:\keys\iams-service-account.json`). Never put it in Git, email or chat.

## PART 2 - Run it on your computer

Open **Command Prompt** in the project folder:

```
npm install
copy .env.example .env
notepad .env
```

Fill in `.env` with the four Firebase values, the path of your key file, and your own email as `SUPERADMIN_EMAIL`. Save. Then:

```
npm run seed:superadmin
npm start
```

Open **http://localhost:5000**, type your email, click **"First time here, or forgot your password?"**, check your inbox, set a password, sign in. You are the platform owner.

**First-use flow**
1. *Platform owner:* create an institution, then add its **institution admin** (their email).
2. *Institution admin:* (they set their password the same way) add Departments -> Courses -> Lecturers -> Students (one by one or paste many) -> open a course -> **Manage** -> assign the lecturer and enrol students.
3. *Student:* signs in, **Face enrolment** tab, ticks consent, captures face (once).
4. *Lecturer:* **Start attendance**, shows the code on the projector.
5. *Student:* **Mark attendance**, types the code, looks at the camera.

> The camera only works on **https://** sites or on `localhost`. Hosting below gives you https automatically.

## PART 3 - Check the tests

```
npm test
```
You should see `pass 32` and `fail 0`. (The browser test `node tests/e2e/run.js` needs Playwright and Chrome; it is for developers.)

## PART 4 - Put the project on GitHub

1. On **github.com** click **New repository**, name it `iams`, choose **Private**, do **not** add a README. Create.
2. In Command Prompt inside the project folder:
```
git init
git add .
git status
```
3. **Stop and read the `git status` list.** It must NOT contain `.env` or any `*.json` key file. (They are blocked by `.gitignore`; this is your safety check.) If you see one, do not continue - ask me.
4. Then:
```
git commit -m "IAMS first version"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/iams.git
git push -u origin main
```
GitHub will ask you to sign in in the browser the first time.

## PART 5 - Host it (Render, free plan to start)

1. **render.com** -> sign in with GitHub -> **New -> Web Service** -> pick your `iams` repo.
2. Build command: `npm install --omit=dev`  -  Start command: `npm start`.
3. **Environment variables** (Render -> Environment):

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `1` |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_APP_ID` | from Firebase step 5 |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | your key file as one base64 line (see below) |

To make the base64 line on Windows, in Command Prompt: `certutil -encode C:\keys\iams-service-account.json key.b64` then open `key.b64`, delete the first and last lines (`-----BEGIN/END CERTIFICATE-----`) and join the rest into one line with no spaces. Paste that as the value. Delete `key.b64` afterwards.

4. Deploy. Render gives you an `https://iams-xxxx.onrender.com` address.
5. **Firebase -> Authentication -> Settings -> Authorized domains -> Add domain:** your Render address (and your own domain if you attach one). Without this, sign-in and password emails will fail.
6. Run through **SECURITY.md -> "Before you go live"**.

> Free Render services go to sleep when idle (the first page load can take about a minute). Use a paid plan for real classes.

## Settings you may want to change (`.env`)

| Setting | Meaning |
|---|---|
| `FACE_MATCH_THRESHOLD` | Smaller = stricter face match. Start at `0.5`; test with real students. |
| Attendance % rule | Set per institution by the institution admin (Overview tab). |

## If something goes wrong

| You see | Likely cause |
|---|---|
| "This server is not connected to Firebase yet" | `.env` Firebase values missing |
| Sign-in works but "no profile on IAMS" | Account was created in the Firebase console instead of through IAMS |
| "Wrong email or password" for a new user | They must use **Forgot password** first to set one |
| Camera does not start | Not on https/localhost, or camera permission blocked |
| `Could not load the default credentials` | `GOOGLE_APPLICATION_CREDENTIALS` path wrong or key missing |
