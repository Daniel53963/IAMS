'use strict';
const admin = require('firebase-admin');

// Starts the Firebase Admin SDK once. It needs a service-account key:
//  - on your computer: GOOGLE_APPLICATION_CREDENTIALS=path\to\key.json
//  - on a host such as Render: FIREBASE_SERVICE_ACCOUNT_BASE64=<key as base64>
function getAdmin() {
  if (!admin.apps.length) {
    const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
    const credential = b64
      ? admin.credential.cert(JSON.parse(Buffer.from(b64, 'base64').toString('utf8')))
      : admin.credential.applicationDefault();
    admin.initializeApp({ credential, projectId: process.env.FIREBASE_PROJECT_ID || undefined });
  }
  return admin;
}

module.exports = { getAdmin };
