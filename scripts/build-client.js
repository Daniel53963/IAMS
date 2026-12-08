'use strict';
// Run:  npm run build:client
// 1) bundles the Firebase sign-in code into frontend/js/firebase-bundle.js
// 2) copies the face-recognition library and its model files into frontend/vendor/
// The generated files are committed to Git, so hosting does not need to run this.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const faceDir = path.join(root, 'node_modules', '@vladmandic', 'face-api');
const models = ['tiny_face_detector', 'face_landmark_68_model', 'face_recognition_model'];

(async () => {
  await esbuild.build({
    entryPoints: [path.join(root, 'client-src', 'firebase-entry.js')],
    bundle: true, minify: true, format: 'iife', target: ['es2019'],
    outfile: path.join(root, 'frontend', 'js', 'firebase-bundle.js'),
    legalComments: 'none',
  });
  fs.mkdirSync(path.join(root, 'frontend', 'vendor', 'models'), { recursive: true });
  fs.copyFileSync(path.join(faceDir, 'dist', 'face-api.js'), path.join(root, 'frontend', 'vendor', 'face-api.js'));
  for (const f of fs.readdirSync(path.join(faceDir, 'model'))) {
    if (models.some((m) => f.startsWith(m))) fs.copyFileSync(path.join(faceDir, 'model', f), path.join(root, 'frontend', 'vendor', 'models', f));
  }
  console.log('Client build done.');
})().catch((e) => { console.error(e); process.exit(1); });
