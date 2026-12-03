const ARENA_PREVIEW_TIMEOUT_MS = 10000;
const ARENA_PREVIEW_WORKER_NAME = 'ARENA0';
const ARENA_PREVIEW_WORKER_META = 'meta[name="lc-sim-worker"]';

let arenaPreviewCurrentSession = null;

function arenaPreviewWorkerUrl() {
  const configured = document.querySelector(ARENA_PREVIEW_WORKER_META).content;
  return new URL(configured, document.baseURI).href;
}

function arenaPreviewWorkerSource(def, workerUrl) {
  const baseUrl = new URL('.', workerUrl).href;
  return 'self.ARENA_JSON=' + JSON.stringify(canonicalArenaJson(def))
    + ';self.SIM_BASE_URL=' + JSON.stringify(baseUrl)
    + ';importScripts(' + JSON.stringify(workerUrl) + ')';
}

function arenaPreviewCreateWorker(def) {
  const source = arenaPreviewWorkerSource(def, arenaPreviewWorkerUrl());
  const blobUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  return { blobUrl, worker: new Worker(blobUrl, { name: ARENA_PREVIEW_WORKER_NAME }) };
}

function arenaPreviewRunSession(def, resolve, reject) {
  let created;
  try { created = arenaPreviewCreateWorker(def); } catch { reject('failed'); return; }
  const { blobUrl, worker } = created;
  const session = { timer: null, rejectWith: null };
  const settle = (outcome, value) => {
    if (arenaPreviewCurrentSession !== session) return;
    arenaPreviewCurrentSession = null;
    clearTimeout(session.timer);
    worker.terminate();
    URL.revokeObjectURL(blobUrl);
    outcome(value);
  };
  session.rejectWith = reason => settle(reject, reason);
  session.timer = setTimeout(() => session.rejectWith('timeout'), ARENA_PREVIEW_TIMEOUT_MS);
  worker.onmessage = event => {
    if (event.data && event.data.type === 'arenaPreview') settle(resolve, event.data.payload);
  };
  worker.onerror = () => session.rejectWith('failed');
  arenaPreviewCurrentSession = session;
  worker.postMessage({ type: 'arenaPreview' });
}

function arenaPreviewRequest(def) {
  if (arenaPreviewCurrentSession) arenaPreviewCurrentSession.rejectWith('superseded');
  return new Promise((resolve, reject) => arenaPreviewRunSession(def, resolve, reject));
}
