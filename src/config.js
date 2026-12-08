'use strict';
require('dotenv').config();

const env = process.env;
const nodeEnv = env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

const config = {
  nodeEnv,
  isProd,
  port: Number(env.PORT) || 5000,
  // "firestore" and "firebase" are the real thing. "memory" and "test" exist ONLY for automated tests.
  storeMode: env.STORE || 'firestore',
  authMode: env.AUTH_MODE || 'firebase',
  trustProxy: Number(env.TRUST_PROXY) || 0,
  faceMatchThreshold: Number(env.FACE_MATCH_THRESHOLD) || 0.5,
  defaultAttendanceThreshold: 75,
  codeStepMs: 60 * 1000,
  firebaseWeb: {
    apiKey: env.FIREBASE_WEB_API_KEY || '',
    authDomain: env.FIREBASE_AUTH_DOMAIN || '',
    projectId: env.FIREBASE_PROJECT_ID || '',
    appId: env.FIREBASE_APP_ID || '',
  },
};

// Safety guard: the fake database and fake login are allowed ONLY when NODE_ENV is exactly "test".
// Anywhere else (including a host where NODE_ENV was forgotten) the app refuses to start with them.
if ((config.storeMode !== 'firestore' || config.authMode !== 'firebase') && nodeEnv !== 'test') {
  throw new Error('Refusing to start: STORE/AUTH_MODE test modes are only allowed when NODE_ENV=test.');
}

module.exports = config;
