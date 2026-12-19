import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-trucker-combo-validator-')), 'boards.json');

const { validateRun } = require('./run-validate.js');
require('./validators');
const { shiftScoreExtras } = require('./validators/shift.js');
const { loadPureScript } = require('./pure-scripts.js');
const { freightGrossPay, freightPayout, freightShiftLevel, freightShiftDistanceWindow, FREIGHT_TIMER_BASE_FRAMES } =
  loadPureScript('missions/freight-cargo.js', ['freightGrossPay', 'freightPayout', 'freightShiftLevel', 'freightShiftDistanceWindow', 'FREIGHT_TIMER_BASE_FRAMES']);
const { JOB_TRAVEL_PX_PER_FRAME, jobLevel, jobTimerFactor } =
  loadPureScript('missions/job-ladder.js', ['JOB_TRAVEL_PX_PER_FRAME', 'jobLevel', 'jobTimerFactor']);

const clientContext = vm.createContext({});
for (const file of ['missions/job-score.js', 'runs/combo.js', 'runs/run-log.js']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8'), clientContext, { filename: file });
}
const clientCall = (expression, input) => {
  clientContext.callInput = input;
  return vm.runInContext(expression, clientContext);
};
const SHIFT_FRAMES = clientCall('SHIFT_MINUTES') * 3600;

const STARTED_AT = Date.UTC(2026, 10, 25, 12);
const NOW = STARTED_AT + SHIFT_FRAMES * 1000 / 60 + 5000;
const RUN = { mode: 'shift', job: 'trucker', roomCode: 'PSHIFT', mutators: [], startedAt: STARTED_AT, nonce: 'nonce' };
const INTEGRITIES = [100, 95, 100, 80];
const PX_PER_FRAME = 4;

function deliveryPayload(index) {
  const { minPx, maxPx } = freightShiftDistanceWindow(freightShiftLevel(index));
  const distance = (minPx + maxPx) / 2 + 0.3;
  const gross = freightGrossPay(distance, 'normal', false);
  const timerTotal = Math.round((Math.round(distance / JOB_TRAVEL_PX_PER_FRAME.trucker) + FREIGHT_TIMER_BASE_FRAMES) * jobTimerFactor(jobLevel(index)));
  const travelFrames = Math.ceil(distance / PX_PER_FRAME);
  const timerLeft = timerTotal - travelFrames;
  const { bonus, total } = freightPayout(gross, timerLeft > 0, INTEGRITIES[index]);
  return { job: 'trucker', x: 2200, y: 1300, cargo: 'normal', urgent: false, pay: total, gross, tip: bonus, timerLeft, timerTotal, distance, integrity: INTEGRITIES[index], travelFrames };
}

function comboTruckerLog() {
  const log = [];
  let frame = 120, score = 0, baseScore = 0, combo = clientCall('comboInitial()');
  INTEGRITIES.forEach((integrity, index) => {
    const { travelFrames, ...payload } = deliveryPayload(index);
    const order = { job: 'trucker', x: payload.x, y: payload.y, cargo: payload.cargo };
    log.push({ ...order, type: 'job:pickup', frame }, { ...order, type: 'job:start', frame, pay: payload.gross, timerTotal: payload.timerTotal, urgent: false });
    frame += travelFrames;
    const outcome = clientCall("comboApply(callInput.combo, 'job:complete', callInput.payload)", { combo, payload });
    combo = outcome.state;
    const basePoints = clientCall('jobScore(callInput)', payload);
    baseScore += basePoints;
    score += Math.round(basePoints * outcome.applied);
    log.push({ ...payload, type: 'job:complete', frame });
    if (outcome.change) log.push({ type: 'combo:change', frame, multiplier: outcome.change.multiplier, streak: outcome.change.streak });
    frame += 200;
  });
  const encoded = clientCall(`encodeShiftLog(callInput, ${SHIFT_FRAMES})`, { job: 'trucker', startFrame: 0, score, log, logTruncated: false });
  return { encoded, baseScore };
}

console.log('# trucker shift with the combo active');
{
  const { encoded, baseScore } = comboTruckerLog();
  const verdict = validateRun({ run: RUN, log: encoded, name: 'FEDE', now: NOW });
  ok(shiftScoreExtras.length > 0, 'the combo bonus is registered as a shift score extra');
  ok(encoded.events.filter(tuple => tuple[0] === 'tc').length === 4, 'client encoder writes four tc tuples');
  ok(encoded.events.some(tuple => tuple[0] === 'cc' && tuple[2] >= 2), 'client encoder writes the x2 combo change');
  ok(encoded.score > baseScore, `the combo raises the client score (${encoded.score} > ${baseScore})`);
  ok(verdict.ok && verdict.value === encoded.score, `server accepts the run with the client total (${verdict.value ?? verdict.reason} vs ${encoded.score})`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
