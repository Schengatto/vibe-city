import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadReplayFixture, replayPrefix } from './replay-test-kit.mjs';

const require = createRequire(import.meta.url);
const { replayBundleSource, REPLAY_JS_DIR } = require('./replay-runtime.js');

const WORKER_SETUP = `
(function setUpReplayWorker() {
  const NOOP = () => {};
  const stubs = makeSimStubs(REPLAY_BOOT.roomCode, 900, { setTimeout: () => 0, clearTimeout: NOOP, setInterval: () => 0, clearInterval: NOOP });
  for (const key in stubs) if (!(key in self)) self[key] = stubs[key];
  Object.defineProperty(self, 'location', { value: stubs.location, configurable: true, writable: true });
  Object.assign(self, { setTimeout: () => 0, clearTimeout: NOOP, setInterval: () => 0, clearInterval: NOOP });
  Object.assign(self, { toggleWeaponPicker: NOOP, toggleEmoteBar: NOOP, updateScore: NOOP });
  const spIntent = JSON.stringify({ code: REPLAY_BOOT.roomCode, violence: !REPLAY_BOOT.peace });
  self.localStorage = { getItem: key => key === 'vibeCity.spIntent' ? spIntent : null, setItem: NOOP, removeItem: NOOP };
})();
`;

const WORKER_DRIVER = `
(function runReplayWorker() {
  const grouped = new Map();
  for (const record of REPLAY_RECORDS) {
    if (!grouped.has(record.t)) grouped.set(record.t, []);
    grouped.get(record.t).push(record);
  }
  __replay.boot(REPLAY_BOOT);
  for (let tick = 0; tick < REPLAY_FRAMES; tick++) __replay.tick(grouped.get(tick) || []);
  const score = runState.score;
  postMessage({ hashes: stopInputRecording().hashes, score });
})();
`;

function replayWorkerSource(fixture) {
  const data = `const REPLAY_BOOT = ${JSON.stringify(fixture.header.boot)};\nconst REPLAY_RECORDS = ${JSON.stringify(fixture.records)};\nconst REPLAY_FRAMES = ${fixture.header.frames};\n`;
  const stubsSource = fs.readFileSync(path.join(REPLAY_JS_DIR, 'sim/sim-stubs.js'), 'utf8');
  return [data, stubsSource, WORKER_SETUP, replayBundleSource(), WORKER_DRIVER].join('\n;\n');
}

export async function startReplayCheck(fixtureName) {
  const fixture = loadReplayFixture(fixtureName);
  const workerSource = replayWorkerSource(fixture);
  const server = http.createServer((request, response) => {
    const isWorker = request.url === '/replay-worker.js';
    response.writeHead(200, { 'content-type': isWorker ? 'text/javascript' : 'text/html' });
    response.end(isWorker ? workerSource : '<!doctype html><title>replay</title>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const nodeRun = replayPrefix(fixture.header.boot, fixture.records, fixture.header.frames);
  const expected = { hashes: nodeRun.recording.hashes, score: nodeRun.score };
  return { url: `http://127.0.0.1:${server.address().port}/`, expected, close: () => server.close() };
}

function runWorkerInPage() {
  return new Promise(resolve => {
    const worker = new Worker('/replay-worker.js');
    worker.onmessage = event => resolve(event.data);
    worker.onerror = event => resolve({ error: event.message || 'worker error' });
  });
}

export async function replayInBrowser(browser, check) {
  const page = await browser.newPage();
  try {
    await page.goto(check.url);
    const outcome = await page.evaluate(runWorkerInPage);
    if (outcome.error) return `FAIL ${outcome.error}`;
    const sameHashes = JSON.stringify(outcome.hashes) === JSON.stringify(check.expected.hashes);
    return sameHashes && outcome.score === check.expected.score ? `PASS (${outcome.hashes.length} hashes, score ${outcome.score})` : `FAIL ${JSON.stringify(outcome)} vs ${JSON.stringify(check.expected)}`;
  } finally {
    await page.close();
  }
}
