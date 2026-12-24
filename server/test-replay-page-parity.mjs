import { createRequire } from 'node:module';
import { bootRealPage } from './page-boot-test-kit.mjs';

const require = createRequire(import.meta.url);
const { replayRun } = require('./replay-runtime.js');
const { loadPureScript } = require('./pure-scripts.js');
const { challengeFor } = loadPureScript('challenges/challenge-def.js', ['challengeFor']);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const TICKS = 1900, KEY_EVERY = 11, RESIZE_TICK = 900;
const KEYS = ['KeyW', 'KeyA', 'KeyD', 'KeyS', 'Space', 'KeyE', 'ShiftLeft', 'KeyF'];
const DAILY = challengeFor('daily', Date.UTC(2026, 11, 24));
const shiftOf = job => ({ mode: 'shift', job, minutes: 5, roomCode: 'PSHIFT', mutators: [] });
const DAILY_RUN = { mode: 'daily', job: DAILY.job, minutes: DAILY.minutes, roomCode: DAILY.roomCode, mutators: DAILY.mutators, challengeId: DAILY.id };

function keyPicker() {
  let seed = 7;
  return count => (seed = (seed * 48271) % 2147483647) % count;
}

function playOnPage(page, resizeTo) {
  const pick = keyPicker();
  for (let tick = 0; tick < TICKS && page.read('!runState.ended'); tick++) {
    if (tick % KEY_EVERY === 0) page[pick(2) ? 'press' : 'release'](KEYS[pick(KEYS.length)]);
    if (resizeTo && tick === RESIZE_TICK) page.resizeTo(resizeTo);
    page.read('update()');
  }
  return JSON.parse(page.read('JSON.stringify({ recording: runState.replay || stopInputRecording(), score: runState.score })'));
}

function checkParity(label, { runConfig, resizeTo, ...pageOptions }) {
  const page = bootRealPage({ runConfig, ...pageOptions });
  ok(page.read('started && !!inputRecorder && inputRecorder.tick === 0'), `${label}: the real page starts the run and records it`);
  const boot = JSON.parse(page.read('JSON.stringify(replayBootHeader(runConfig, inputRecorder))'));
  const { recording, score } = playOnPage(page, resizeTo);
  const run = replayRun({ frames: recording.ticks, boot }, recording.records, { budgetMs: Infinity });
  ok(recording.hashes.length >= 3, `${label}: the run reaches two checkpoints and the end`);
  ok(run.ok && run.ticks === recording.ticks && run.score === score, `${label}: the server replay has the same length and score`);
  ok(JSON.stringify(run.hashes) === JSON.stringify(recording.hashes), `${label}: every checkpoint hash is the same on the server`);
}

checkParity('taxi shift', { runConfig: shiftOf('taxi') });
checkParity('patrol shift on a phone view', { runConfig: shiftOf('patrol'), view: [844, 390] });
checkParity('trucker shift on a wide view, resized while playing', { runConfig: shiftOf('trucker'), view: [2560, 1300], resizeTo: [700, 900] });
checkParity('daily challenge with other saved settings', { runConfig: DAILY_RUN, profile: { audio: false, minutes: 20, careerLook: { v: 1, shirt: 2 } } });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
