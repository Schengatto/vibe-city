import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  readJs, RANKED_ANSWER, hangingFetch, submitCalls, startCalls, makeRunClientContext,
} from './run-client-test-kit.mjs';

process.env.LC_BUILD = 'build-under-test';
const require = createRequire(import.meta.url);
const { unpackReplayPayload } = require('./replay-runtime.js');
const { replayBootError, REPLAY_BOOT_KEYS } = require('./replay-boot.js');
const { withReplay } = require('./validators/replay.js');
const { CHALLENGE_KINDS } = require('./pure-scripts.js').loadPureScript('challenges/challenge-def.js', ['CHALLENGE_KINDS']);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(condition, limitMs = 8000) {
  for (let waited = 0; waited < limitMs && !condition(); waited += 5) await pause(5);
}

const STARTED = { ok: true, token: 'tok', startedAt: 1 };
const PENDING = { ok: true, pending: true, position: 1 };
const SHIFT_CONFIG = { mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
const DAILY_CONFIG = { mode: 'daily', challengeId: 'daily:2026-12-03', job: 'taxi', minutes: 5, roomCode: 'HDBGPA', mutators: ['night'] };
const WEEKLY_CONFIG = { mode: 'weekly', challengeId: 'weekly:2026-W49', job: 'taxi', minutes: CHALLENGE_KINDS.weekly.minutes, roomCode: 'HWEEKA', mutators: ['night'] };
const RECORDING = { records: [{ t: 3, kind: 1, value: 5 }, { t: 40, kind: 1, value: 0 }], ticks: 18000, view: [1280, 720], touch: 0, hashes: Array(30).fill(7) };

const withHeaders = (answer, retryAfter) => ({
  json: () => Promise.resolve(answer),
  headers: { get: name => (name === 'retry-after' && retryAfter ? String(retryAfter) : null) },
});

function scripted(script) {
  const used = {};
  return url => {
    const route = new URL(url).pathname;
    const steps = script[route];
    const step = steps[Math.min(used[route] = (used[route] ?? -1) + 1, steps.length - 1)];
    return typeof step === 'function' ? step() : withHeaders(step.answer || step, step.retryAfter);
  };
}

function makeHarness(script, { build = 'build-under-test' } = {}) {
  const harness = makeRunClientContext(scripted({ '/runs/start': [STARTED], ...script }));
  harness.updatePrompts = 0;
  harness.context.promptCounter = () => { harness.updatePrompts++; };
  harness.context.recordingForTest = RECORDING;
  vm.runInContext(`
    var window = { LC_BUILD: ${JSON.stringify(build)} };
    var netUpdatePrompt = promptCounter;
    var vw = 1280, vh = 720, usingTouch = false;
    var startInputRecording = () => {};
    var stopInputRecording = () => recordingForTest;
  `, harness.context);
  advanceClockWithTimers(harness);
  return harness;
}

function advanceClockWithTimers(harness) {
  const { context } = harness;
  const startTimer = context.setTimeout;
  const cleared = new Set();
  context.clearTimeout = id => cleared.add(id);
  context.setTimeout = (callback, ms) => {
    const id = startTimer(() => {
      if (cleared.has(id)) return;
      context.nowForTest += ms;
      if (harness.onTimer) harness.onTimer(ms);
      callback();
    }, ms);
    return id;
  };
}

const startAnotherRun = harness => vm.runInContext("gameEvents.enabled = true; gameEvents.emit('run:start', {});", harness.context);

async function playRun(harness, config, { wait = () => submitCalls(harness.calls).length > 0, score = 100 } = {}) {
  harness.context.configForTest = config;
  vm.runInContext("gameEvents.enabled = true; runConfig = JSON.parse(JSON.stringify(configForTest)); startRun();", harness.context);
  await pause(30);
  vm.runInContext(`matchElapsedFrames = 18000; runState.score = ${score}; finishRun('time');`, harness.context);
  await waitFor(wait);
  await pause(30);
}

const setPacker = (harness, source) => vm.runInContext(`packReplay = ${source};`, harness.context);
const verifyState = harness => (harness.verifyElement.classList.contains('hidden') ? 'hidden' : harness.verifyElement.textContent);
const boardState = harness => (harness.element.classList.contains('hidden') ? 'hidden' : harness.element.textContent);
const statusCalls = calls => calls.filter(call => call.url.endsWith('/runs/status'));

console.log('1) start carries the build, submit carries the replay of a shift');
let harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG);
ok(startCalls(harness.calls)[0].body.build === 'build-under-test', '/runs/start body carries window.LC_BUILD');
let body = submitCalls(harness.calls)[0].body;
ok(!!body.replay && body.replay.build === 'build-under-test' && body.replay.frames === 18000, 'shift submit carries a replay with build and frames');
ok(JSON.stringify(Object.keys(body.replay.boot).sort()) === JSON.stringify([...REPLAY_BOOT_KEYS].sort()), 'boot header has exactly the 11 boot keys');
const unpacked = unpackReplayPayload(body.replay);
ok(unpacked.ok && unpacked.records.length === 2 && unpacked.records[1].t === 40, 'the server unpacks the client payload');
ok(replayBootError(body.replay.boot) === null, 'the server accepts the client boot header');
const serverCheck = withReplay(() => 'shadow', {}).replay.prepare({
  replay: body.replay, log: body.log, run: { mode: 'shift', roomCode: 'PSHIFT', job: 'taxi', challengeId: null, mutators: [] },
});
ok(serverCheck.ok === true, 'the server header checks pass on the client payload (' + JSON.stringify(serverCheck) + ')');
harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] }, { build: '' });
await playRun(harness, SHIFT_CONFIG);
ok(!('build' in startCalls(harness.calls)[0].body), 'an unbuilt page sends no build');
ok(submitCalls(harness.calls)[0].body.replay.build === '', 'and an empty build in the replay');

console.log('2) daily carries the challenge in the boot header');
harness = makeHarness({ '/runs/submit': [{ ok: true, value: 900, boards: [{ id: 'daily:2026-12-03', rank: 4, best: 900, improved: true, total: 37 }] }] });
await playRun(harness, DAILY_CONFIG);
body = submitCalls(harness.calls)[0].body;
ok(body.replay.boot.mode === 'daily' && body.replay.boot.challengeId === 'daily:2026-12-03' && body.replay.boot.mutators[0] === 'night', 'daily boot header');
const dailyCheck = withReplay(() => 'shadow', {}).replay.prepare({
  replay: body.replay, log: body.log, run: { mode: 'daily', roomCode: 'HDBGPA', job: 'taxi', challengeId: 'daily:2026-12-03', mutators: ['night'] },
});
ok(dailyCheck.ok === true, 'the server header checks pass on the daily payload (' + JSON.stringify(dailyCheck) + ')');
harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
await playRun(harness, WEEKLY_CONFIG);
body = submitCalls(harness.calls)[0].body;
ok(body.replay.boot.mode === 'weekly' && body.replay.boot.challengeId === 'weekly:2026-W49', 'weekly boot header');
const weeklyCheck = withReplay(() => 'shadow', {}).replay.prepare({
  replay: body.replay, log: body.log, run: { mode: 'weekly', roomCode: 'HWEEKA', job: 'taxi', challengeId: 'weekly:2026-W49', mutators: ['night'] },
});
ok(weeklyCheck.ok === true, 'the server header checks pass on the weekly payload (' + JSON.stringify(weeklyCheck) + ')');

console.log('3) race, survival and xmas never send a replay');
const RACE_STATE = { splits: [300, 640], recording: Array.from({ length: 108 }, (_, index) => ({ x: 100 + index * 10, y: 200, a: 0 })) };
harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
vm.runInContext('var raceState = null; var makeRaceGhosts = runs => runs;', harness.context);
for (const file of ['race/ghost.js', 'race/race-world.js']) vm.runInContext(readJs(file), harness.context, { filename: file });
harness.context.configForTest = { mode: 'race', roomCode: 'PRACE1', race: 0, ghost: 'none', mutators: [] };
vm.runInContext(`gameEvents.enabled = true; runConfig = JSON.parse(JSON.stringify(configForTest)); gameEvents.emit('run:start', {}); raceState = ${JSON.stringify(RACE_STATE)};`, harness.context);
await pause(30);
vm.runInContext("gameEvents.emit('run:end', { mode: 'race', score: 10667, complete: true });", harness.context);
await waitFor(() => submitCalls(harness.calls).length > 0);
ok(submitCalls(harness.calls).length === 1 && !('replay' in submitCalls(harness.calls)[0].body), 'race submit has no replay field');
harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
vm.runInContext('var survivalRun = {}; var submitSurvivalRun = session => submitRankedRun(session, { v: 1, frames: 900, end: "dead", kills: { cop: 1, soldier: 0 }, score: 5 }, null);', harness.context);
harness.context.configForTest = { mode: 'survival', roomCode: 'PSURV1', mutators: [] };
vm.runInContext("gameEvents.enabled = true; runConfig = JSON.parse(JSON.stringify(configForTest)); gameEvents.emit('run:start', {});", harness.context);
await pause(30);
vm.runInContext("gameEvents.emit('run:end', { mode: 'survival', score: 5, complete: true });", harness.context);
await waitFor(() => submitCalls(harness.calls).length > 0);
ok(submitCalls(harness.calls).length === 1 && !('replay' in submitCalls(harness.calls)[0].body), 'survival submit has no replay field');
harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
await playRun(harness, { mode: 'xmas', job: 'taxi', minutes: 5, roomCode: 'PXMAS', mutators: [] });
ok(submitCalls(harness.calls).length === 1 && !('replay' in submitCalls(harness.calls)[0].body), 'xmas submit has no replay field');

console.log('4) packing: null when over the cap, no field when it throws');
harness = makeHarness({ '/runs/submit': [{ ok: false, error: 'rejected' }] });
setPacker(harness, 'async () => null');
await playRun(harness, SHIFT_CONFIG);
body = submitCalls(harness.calls)[0].body;
ok('replay' in body && body.replay === null, 'over the cap: replay is exactly null');
ok(verifyState(harness) === 'board.status.tooLong' && boardState(harness) === 'hidden', 'a rejected run without replay shows "too long" on the verify line only');
harness = makeHarness({ '/runs/submit': [{ ok: false, error: 'rejected' }] });
setPacker(harness, 'async () => { throw new Error("no CompressionStream"); }');
await playRun(harness, SHIFT_CONFIG);
ok(!('replay' in submitCalls(harness.calls)[0].body), 'packing error: the replay field is absent');
ok(boardState(harness).endsWith('board.status.rejected'), 'and a rejection is a plain rejection');
harness = makeHarness({ '/runs/submit': [{ ok: false, error: 'rejected' }] });
await playRun(harness, SHIFT_CONFIG);
ok(boardState(harness).endsWith('board.status.rejected') && verifyState(harness) === 'hidden', 'a rejection with a replay is "not accepted", no verify line');

console.log('5) shadow answer: the screen is the same as today');
harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG);
ok(verifyState(harness) === 'hidden', 'verify line stays hidden');
ok(boardState(harness).includes('board.rankAll:27,'), 'ranked line as before (' + boardState(harness) + ')');

console.log('6) pending, then the final answer');
const seenWhilePolling = [];
const observing = answer => () => {
  seenWhilePolling.push({ verify: verifyState(harness), board: boardState(harness) });
  return withHeaders(answer);
};
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [observing(PENDING), observing(PENDING), observing(RANKED_ANSWER)] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(submitCalls(harness.calls).length === 1 && statusCalls(harness.calls).length === 3, 'one submit and three status polls');
ok(seenWhilePolling.slice(0, 2).every(seen => seen.verify === 'board.status.verifying' && seen.board === 'hidden'), 'while pending: "verifying" and no ranked line');
ok(statusCalls(harness.calls).every(call => call.body.token === 'tok'), 'polls carry the run token');
ok(harness.delays.filter(ms => ms === 3000).length >= 3, 'polls are 3 s apart');
ok(verifyState(harness) === 'board.status.verified' && boardState(harness).includes('board.rankAll:27,'), 'final answer: verified and ranked');

harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [PENDING, { ok: false, error: 'rejected' }] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.notVerified' });
ok(verifyState(harness) === 'board.status.notVerified' && boardState(harness).endsWith('board.status.rejected'), 'rejected after pending: "not verified"');

console.log('7) polling ceiling of 5 minutes');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [PENDING] });
await playRun(harness, SHIFT_CONFIG, { wait: () => statusCalls(harness.calls).length >= 100 });
await pause(100);
ok(statusCalls(harness.calls).length === 100, '100 polls of 3 s make 5 minutes (' + statusCalls(harness.calls).length + ')');
ok(verifyState(harness) === 'board.status.verifying', 'the line stays on "verifying"');

console.log('8) server busy, then retry after Retry-After');
harness = makeHarness({ '/runs/submit': [{ answer: { ok: false, error: 'server_busy' }, retryAfter: 7 }, RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG, { wait: () => boardState(harness).includes('board.rankAll') });
ok(submitCalls(harness.calls).length === 2 && harness.delays.includes(7000), 'second submit after 7 s');
ok(submitCalls(harness.calls)[1].body.replay.frames === 18000, 'the retry carries the same body');
harness = makeHarness({ '/runs/submit': [{ ok: false, error: 'server_busy' }] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.busy' });
ok(submitCalls(harness.calls).length === 4 && harness.delays.filter(ms => ms === 30000).length === 3, 'three retries, 30 s each without a header');
ok(verifyState(harness) === 'board.status.busy' && boardState(harness) === 'hidden', 'then the busy line');

console.log('9) stale build');
harness = makeHarness({ '/runs/start': [{ ok: false, error: 'stale_build' }] });
await playRun(harness, SHIFT_CONFIG, { wait: () => harness.updatePrompts > 0 });
await pause(50);
ok(harness.updatePrompts >= 1 && submitCalls(harness.calls).length === 0, 'stale at start: update banner, no submit, the run goes on');
ok(boardState(harness).endsWith('board.status.stale'), 'and the result says not sent');
harness = makeHarness({ '/runs/submit': [{ ok: false, error: 'stale_build' }] });
await playRun(harness, SHIFT_CONFIG);
ok(harness.updatePrompts === 1 && boardState(harness).endsWith('board.status.stale'), 'stale at submit: update banner and "update the game"');

console.log('10) unknown run: one new submit');
harness = makeHarness({ '/runs/submit': [PENDING, RANKED_ANSWER], '/runs/status': [{ ok: false, error: 'unknown_run' }] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(submitCalls(harness.calls).length === 2 && JSON.stringify(submitCalls(harness.calls)[1].body) === JSON.stringify(submitCalls(harness.calls)[0].body), 'the same body is submitted again');
ok(verifyState(harness) === 'board.status.verified', 'verified after the second submit');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [{ ok: false, error: 'unknown_run' }] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.notVerified' });
ok(submitCalls(harness.calls).length === 2 && verifyState(harness) === 'board.status.notVerified', 'a second unknown_run is not retried again');

console.log('11) rate limited while polling');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [{ answer: { ok: false, error: 'rate_limited' }, retryAfter: 9 }, RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(harness.delays.includes(9000) && statusCalls(harness.calls).length === 2, 'waits Retry-After and goes on');
ok(verifyState(harness) === 'board.status.verified', 'then the final answer');

console.log('12) leaving the results screen stops the polling');
const panel = { live: false, hidden: false, classList: { contains: () => panel.hidden } };
const leavingStatus = () => {
  panel.live = true;
  panel.hidden = statusCalls(harness.calls).length >= 3;
  return withHeaders(PENDING);
};
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [leavingStatus] });
vm.runInContext("var realDollar = $; $ = selector => (selector === '#runResultPanel' && panelForTest.live ? panelForTest : realDollar(selector));", Object.assign(harness.context, { panelForTest: panel }));
await playRun(harness, SHIFT_CONFIG, { wait: () => panel.hidden });
await pause(100);
ok(statusCalls(harness.calls).length === 3, 'no more polls once the panel is hidden (' + statusCalls(harness.calls).length + ')');

let releaseStatus = null;
const heldStatus = new Promise(resolve => { releaseStatus = resolve; });
const route = scripted({ '/runs/start': [STARTED], '/runs/submit': [PENDING] });
const heldHarness = makeRunClientContext((url, init) => (url.endsWith('/runs/status') ? heldStatus : route(url, init)));
Object.assign(heldHarness, { updatePrompts: 0 });
heldHarness.context.recordingForTest = RECORDING;
vm.runInContext('var vw = 1280, vh = 720, usingTouch = false; var window = { LC_BUILD: "build-under-test" }; var startInputRecording = () => {}; var stopInputRecording = () => recordingForTest;', heldHarness.context);
await playRun(heldHarness, SHIFT_CONFIG, { wait: () => statusCalls(heldHarness.calls).length >= 1 });
vm.runInContext("gameEvents.enabled = true; gameEvents.emit('run:start', {});", heldHarness.context);
releaseStatus(withHeaders(RANKED_ANSWER));
await pause(80);
ok(verifyState(heldHarness) === 'board.status.verifying' && !boardState(heldHarness).includes('board.rankAll'), 'a final answer after a new run started does not touch the screen');

console.log('13) submit timeout and text safety');
const hangingHarness = makeRunClientContext(hangingFetch);
await vm.runInContext("runClient.submit('tok', { v: 1 }, { replay: null })", hangingHarness.context);
ok(hangingHarness.delays.filter(ms => ms === 25000).length === 2 && !hangingHarness.delays.includes(8000), '/runs/submit aborts after 25 s on each attempt');
const verifySource = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js/runs/run-verify.js'), 'utf8');
ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(verifySource) && verifySource.includes('element.textContent = t('), 'the verify line is written with textContent only');

console.log('14) network and server errors do not end the polling');
const networkDown = () => Promise.reject(new Error('network down'));
const htmlErrorPage = () => ({ json: () => Promise.reject(new SyntaxError('Unexpected token <')) });
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [htmlErrorPage, RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(verifyState(harness) === 'board.status.verified' && statusCalls(harness.calls).length === 2, 'one answer that is not JSON, then verified');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [networkDown, networkDown, RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(verifyState(harness) === 'board.status.verified' && statusCalls(harness.calls).length === 3, 'two failed fetches, then verified');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [networkDown] });
await playRun(harness, SHIFT_CONFIG, { wait: () => statusCalls(harness.calls).length >= 100 });
await pause(100);
ok(statusCalls(harness.calls).length === 100, 'a dead network stops at the ceiling (' + statusCalls(harness.calls).length + ')');
ok(verifyState(harness) === 'board.status.verifying' && boardState(harness) === 'hidden', 'and the line stays on "verifying"');

console.log('15) a new run stops the polling and the screen, not the submission');
for (const [label, secondAnswer] of [['ranked', RANKED_ANSWER], ['pending', PENDING]]) {
  harness = makeHarness({ '/runs/submit': [{ answer: { ok: false, error: 'server_busy' }, retryAfter: 7 }, secondAnswer], '/runs/status': [RANKED_ANSWER] });
  harness.onTimer = ms => { if (ms === 7000) startAnotherRun(harness); };
  await playRun(harness, SHIFT_CONFIG, { wait: () => submitCalls(harness.calls).length >= 2 });
  await pause(80);
  ok(submitCalls(harness.calls).length === 2, 'run:start during the busy wait: the retry is still sent (' + label + ')');
  ok(boardState(harness).endsWith('board.status.sending') && verifyState(harness) === 'hidden', 'and the screen does not change (' + label + ')');
  ok(statusCalls(harness.calls).length === 0, 'and no polling starts (' + label + ')');
}
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [networkDown] });
harness.onTimer = () => { if (statusCalls(harness.calls).length === 1) startAnotherRun(harness); };
await playRun(harness, SHIFT_CONFIG, { wait: () => statusCalls(harness.calls).length >= 1 });
await pause(80);
ok(statusCalls(harness.calls).length === 1, 'run:start during the network retry wait: no second status request');

console.log('16) retry waits and real elapsed time');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [{ ok: false, error: 'rate_limited', retryAfter: -1 }, RANKED_ANSWER] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(harness.delays.filter(ms => ms === 3000).length === 2 && harness.delays.every(ms => ms >= 0), 'a retryAfter of -1 in the body is ignored: the wait is the fallback');
for (const [retryAfter, expectedMs] of [[0.2, 1000], [9999, 60000], ['Infinity', 30000], ['soon', 30000]]) {
  harness = makeHarness({ '/runs/submit': [{ answer: { ok: false, error: 'server_busy', retryAfter: 45 }, retryAfter }, RANKED_ANSWER] });
  await playRun(harness, SHIFT_CONFIG, { wait: () => submitCalls(harness.calls).length >= 2 });
  ok(harness.delays.includes(expectedMs) && !harness.delays.includes(45000), 'Retry-After ' + retryAfter + ' waits ' + expectedMs + ' ms');
}
const slowPending = () => { harness.context.nowForTest += 8000; return withHeaders(PENDING); };
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [slowPending] });
await playRun(harness, SHIFT_CONFIG, { wait: () => statusCalls(harness.calls).length >= 28 });
await pause(100);
ok(statusCalls(harness.calls).length === 28, 'the ceiling counts 8 s requests too: 28 polls of 11 s (' + statusCalls(harness.calls).length + ')');

console.log('17) rate limited on the new submit after unknown_run');
const UNKNOWN_RUN = { ok: false, error: 'unknown_run' };
harness = makeHarness({ '/runs/submit': [PENDING, { answer: { ok: false, error: 'rate_limited' }, retryAfter: 9 }, RANKED_ANSWER], '/runs/status': [UNKNOWN_RUN] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.verified' });
ok(verifyState(harness) === 'board.status.verified' && submitCalls(harness.calls).length === 3, 'the single resubmit is not consumed');
ok(harness.delays.includes(9000), 'and its Retry-After is respected');
harness = makeHarness({ '/runs/submit': [PENDING, { answer: { ok: false, error: 'rate_limited' }, retryAfter: 60 }], '/runs/status': [UNKNOWN_RUN] });
await playRun(harness, SHIFT_CONFIG, { wait: () => submitCalls(harness.calls).length >= 7 });
await pause(100);
ok(submitCalls(harness.calls).length === 7, 'the ceiling ends the loop (' + submitCalls(harness.calls).length + ')');

console.log('18) a final ok answer without boards');
harness = makeHarness({ '/runs/submit': [PENDING], '/runs/status': [{ ok: true, value: 10 }] });
await playRun(harness, SHIFT_CONFIG, { wait: () => verifyState(harness) === 'board.status.notVerified' });
ok(verifyState(harness) === 'board.status.notVerified' && boardState(harness).endsWith('board.status.offline'), 'is a server error, not an endless "verifying"');

console.log('19) errors at run:end are logged');
for (const [broken, expectedLog] of [['encodeShiftLog', 'gameEvents handler failed for run:end'], ['submitShiftRun', 'replay submission failed']]) {
  harness = makeHarness({ '/runs/submit': [RANKED_ANSWER] });
  const logged = [];
  harness.context.console = { ...console, error: message => logged.push(message) };
  vm.runInContext(broken + " = () => { throw new Error('broken'); };", harness.context);
  await playRun(harness, SHIFT_CONFIG, { wait: () => logged.length > 0 });
  ok(logged.includes(expectedLog), broken + ' throws: "' + expectedLog + '"');
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
