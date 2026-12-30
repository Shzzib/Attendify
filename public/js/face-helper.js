// Face enrollment / verification helpers (face-api via @vladmandic/face-api CDN)
const FACE_MODEL_BASE =
  "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/";
let faceModelsLoaded = false;
let faceModelsLoading = null;

async function loadFaceModels(onProgress) {
  if (faceModelsLoaded) return;
  if (faceModelsLoading) return faceModelsLoading;
  if (typeof faceapi === "undefined") {
    throw new Error("face-api library not loaded");
  }
  faceModelsLoading = (async () => {
    if (onProgress) onProgress("Loading face models…");
    await faceapi.nets.ssdMobilenetv1.loadFromUri(FACE_MODEL_BASE);
    await faceapi.nets.faceLandmark68Net.loadFromUri(FACE_MODEL_BASE);
    await faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_BASE);
    faceModelsLoaded = true;
    if (onProgress) onProgress("Models ready");
  })();
  return faceModelsLoading;
}

function descriptorDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

async function detectFaceFromVideo(videoEl) {
  await loadFaceModels();
  const det = await faceapi
    .detectSingleFace(videoEl)
    .withFaceLandmarks()
    .withFaceDescriptor();
  return det;
}

async function detectFaceFromDataUrl(dataUrl) {
  await loadFaceModels();
  const img = await faceapi.fetchImage(dataUrl);
  const det = await faceapi
    .detectSingleFace(img)
    .withFaceLandmarks()
    .withFaceDescriptor();
  return det;
}

function descriptorToArray(descriptor) {
  return Array.from(descriptor);
}

async function compareEnrollmentToCapture(enrollmentDescriptor, captureDataUrl) {
  const det = await detectFaceFromDataUrl(captureDataUrl);
  if (!det) return { ok: false, message: "No face detected in photo." };
  if (!enrollmentDescriptor || !enrollmentDescriptor.length) {
    return {
      ok: false,
      message: "No enrollment data on file. Contact admin.",
    };
  }
  const dist = descriptorDistance(
    enrollmentDescriptor,
    descriptorToArray(det.descriptor)
  );
  const threshold =
    typeof FACE_MATCH_THRESHOLD !== "undefined" ? FACE_MATCH_THRESHOLD : 0.6;
  const passed = dist < threshold;
  return {
    ok: passed,
    distance: dist,
    message: passed
      ? "Face verified."
      : "Face did not match enrollment (" + dist.toFixed(2) + ").",
  };
}

async function captureEnrollmentFromVideo(videoEl) {
  const det = await detectFaceFromVideo(videoEl);
  if (!det) throw new Error("No face detected. Center your face and try again.");
  const canvas = document.createElement("canvas");
  canvas.width = videoEl.videoWidth;
  canvas.height = videoEl.videoHeight;
  canvas.getContext("2d").drawImage(videoEl, 0, 0);
  let dataUrl = canvas.toDataURL("image/jpeg", 0.75);
  if (typeof compressDataUrl === "function") {
    dataUrl = await compressDataUrl(dataUrl);
  }
  return {
    image: dataUrl,
    descriptor: descriptorToArray(det.descriptor),
  };
}

function assertCameraSecureContext() {
  if (navigator.mediaDevices?.getUserMedia) return;
  const host = location.hostname || "this site";
  throw new Error(
    "Camera requires HTTPS. Use https://127.0.0.1:8080 on this computer, or https://" +
      host +
      ":8080 on Wi‑Fi (not http://). Run npm start — certs are created automatically."
  );
}

async function startCameraPreview(videoEl, facingMode = "user") {
  assertCameraSecureContext();
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

function stopCameraStream(stream) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
}