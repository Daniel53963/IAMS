'use strict';
const config = require('../config');

// A face "descriptor" is 128 numbers the browser computes from the camera.
// We store only these numbers, never a photo.
function isValidDescriptor(d) {
  return Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 5);
}

function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < 128; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

function compare(stored, live, threshold = config.faceMatchThreshold) {
  const dist = distance(stored, live);
  return { match: dist <= threshold, distance: Number(dist.toFixed(4)) };
}

module.exports = { isValidDescriptor, distance, compare };
