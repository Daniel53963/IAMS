// Face recognition in the browser (face-api). The camera picture never leaves the device:
// only 128 numbers (a "template") are sent to the server.
(function () {
  'use strict';
  let loaded = null;
  let stream = null;

  function loadModels() {
    if (!loaded) {
      loaded = (async () => {
        const url = '/vendor/models';
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(url),
          faceapi.nets.faceLandmark68Net.loadFromUri(url),
          faceapi.nets.faceRecognitionNet.loadFromUri(url),
        ]);
      })();
      loaded.catch(() => { loaded = null; });
    }
    return loaded;
  }

  async function startCamera(video) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('This browser cannot use the camera. Use a recent Chrome, Edge, Firefox or Safari over HTTPS.');
    }
    stopCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch (e) {
      throw new Error('Camera permission was blocked. Allow camera access for this site and try again.');
    }
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    video.muted = true;
    await video.play();
  }

  function stopCamera() {
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  }

  // One reading: exactly one face must be visible.
  async function readOnce(video) {
    const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.6 });
    const all = await faceapi.detectAllFaces(video, opts).withFaceLandmarks().withFaceDescriptors();
    if (all.length === 0) throw new Error('No face found. Look straight at the camera in good light.');
    if (all.length > 1) throw new Error('More than one face is visible. Only you should be in the picture.');
    return Array.from(all[0].descriptor);
  }

  // Takes several readings and averages them, which makes enrolment more reliable.
  async function capture(video, samples) {
    await loadModels();
    const readings = [];
    let failures = 0;
    while (readings.length < samples) {
      try { readings.push(await readOnce(video)); }
      catch (e) { if (++failures >= 3) throw e; }
      await new Promise((r) => setTimeout(r, 350));
    }
    return readings[0].map((_, i) => readings.reduce((s, r) => s + r[i], 0) / readings.length);
  }

  window.IAMSFace = { loadModels, startCamera, stopCamera, capture };
})();
