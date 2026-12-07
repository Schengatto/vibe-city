import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readJs, settle, answerByPath, startCalls, submitCalls, makeRunClientContext } from './run-client-test-kit.mjs';
import { extractTopLevel } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-xmas-client-')), 'boards.json');
const { validatorFor, framesToMs } = require('./run-validate.js');
require('./validators');
const { xmasHouseDoors } = require('./xmas-city.js');

const XMAS_ANSWER = { ok: true, value: 207, boards: [{ id: 'xmas:2026:v2', rank: 3, best: 207, improved: true }] };
const STARTED_AT = Date.UTC(2026, 11, 10);

const START_ANSWER = { ok: true, token: 'tok', startedAt: 1 };
const [GIFT_DOOR] = xmasHouseDoors().values();

function xmasHarness(startAnswer = START_ANSWER) {
  const harness = makeRunClientContext(answerByPath({ '/runs/start': startAnswer, '/runs/submit': XMAS_ANSWER }));
  vm.runInContext(readJs('events/xmas-event.js'), harness.context);
  vm.runInContext(extractTopLevel(readJs('events/xmas-run.js'), 'xmasRunConfig'), harness.context);
  return harness;
}

const at = (harness, frame, code) => vm.runInContext(`matchElapsedFrames = ${frame}; ${code}`, harness.context);
const START_GIFT = `gameEvents.emit('job:start', { job: 'gifts', x: ${GIFT_DOOR.x}, y: ${GIFT_DOOR.y}, pay: 100, timerTotal: 375 });`;

async function playXmas(harness) {
  at(harness, 0, 'gameEvents.enabled = true; runConfig = xmasRunConfig(); startRun();' + START_GIFT);
  await settle();
  at(harness, 375, "gameEvents.emit('job:fail', { job: 'gifts', reason: 'late' });" + START_GIFT);
  at(harness, 550, `gameEvents.emit('job:complete', { job: 'gifts', x: ${GIFT_DOOR.x}, y: ${GIFT_DOOR.y}, pay: 100, tip: 0, timerLeft: 200, timerTotal: 375, distance: 900 });
    runState.score = giftPoints(200, 375);`);
  at(harness, 18000, "finishRun('time');");
  await settle();
}

console.log('# ranked request and status keys');
{
  const harness = xmasHarness();
  const request = vm.runInContext('rankedRunRequest(xmasRunConfig())', harness.context);
  ok(JSON.stringify(request) === JSON.stringify({ mode: 'xmas', roomCode: 'PXMAS', mutators: [] }), `xmas request carries no job (${JSON.stringify(request)})`);
  ok(vm.runInContext("rankedRunRequest({ ...xmasRunConfig(), mutators: ['night'] })", harness.context) === null, 'xmas with mutators asks no token');
  ok(vm.runInContext("runBoardRankKey('xmas:2026:v2')", harness.context) === 'xmas.rank', 'xmas board rank key is xmas.rank');
  ok(vm.runInContext('RUN_BOARD_ERROR_STATUS.event_closed', harness.context) === 'closed', 'event_closed maps to the closed status');
  ok(vm.runInContext("runBoardStatusFor({ ok: false, error: 'event_closed' })", harness.context) === 'closed', 'an event_closed answer shows closed');
  ok(vm.runInContext('RUN_BOARD_STATUS_KEYS.closed', harness.context) === 'xmas.closed', 'closed status reads xmas.closed');
}

console.log('# ranked submit round trip');
{
  const harness = xmasHarness();
  await playXmas(harness);
  ok(startCalls(harness.calls).length === 1 && !('job' in startCalls(harness.calls)[0].body), 'start body has no job field');
  const submitted = submitCalls(harness.calls);
  ok(submitted.length === 1, 'a complete xmas run is submitted once');
  const log = submitted[0].body.log;
  ok(log.job === 'gifts' && log.minutes === 5 && log.frames === 18000 && log.score === 207, `log is shift-shaped with job gifts (${JSON.stringify({ ...log, events: log.events.length })})`);
  ok(log.events[0][1] === 0 && log.events[1][0] === 'jf' && log.events[2][1] === log.events[1][1], 'first js at frame 0, next js on the jf frame');
  const run = { mode: 'xmas', job: null, roomCode: 'PXMAS', mutators: [], startedAt: STARTED_AT, nonce: 'n' };
  const verdict = validatorFor('xmas').validate({ run, log, now: STARTED_AT + framesToMs(log.frames) + 500 });
  ok(verdict.ok && verdict.value === 207 && verdict.boards.join() === 'xmas:2026:v2', `the client log passes the server validator (${JSON.stringify(verdict)})`);
  ok(harness.element.textContent === 'board.status.label  xmas.rank:3,shift.job.null', `result shows the xmas rank (${harness.element.textContent})`);
}

console.log('# closed answer on start');
{
  const harness = xmasHarness({ ok: false, error: 'event_closed' });
  await playXmas(harness);
  ok(startCalls(harness.calls).length === 1 && submitCalls(harness.calls).length === 0, 'a closed start sends no submit');
  ok(harness.element.textContent === 'board.status.label  xmas.closed', `an event_closed start shows xmas.closed (${harness.element.textContent})`);
}

console.log('# other start errors');
{
  const harness = xmasHarness({ ok: false, error: 'mutators_not_allowed' });
  await playXmas(harness);
  ok(harness.element.textContent === 'board.status.label  board.status.offline', `an unmapped start error still shows offline (${harness.element.textContent})`);
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
