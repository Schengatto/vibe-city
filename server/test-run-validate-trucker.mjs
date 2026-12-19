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

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-trucker-validator-')), 'boards.json');

const { validateRun } = require('./run-validate.js');
require('./validators');
const { shiftScoreExtras } = require('./validators/shift.js');
shiftScoreExtras.length = 0;
const { loadPureScript } = require('./pure-scripts.js');
const { truckerJobScore, SHIFT_MINUTES } = loadPureScript('missions/job-score.js', ['truckerJobScore', 'SHIFT_MINUTES']);
const { freightGrossPay, freightPayout, freightShiftLevel, freightShiftDistanceWindow, FREIGHT_TIMER_BASE_FRAMES, FREIGHT_URGENT_TIMER } =
  loadPureScript('missions/freight-cargo.js', ['freightGrossPay', 'freightPayout', 'freightShiftLevel', 'freightShiftDistanceWindow', 'FREIGHT_TIMER_BASE_FRAMES', 'FREIGHT_URGENT_TIMER']);
const { JOB_TRAVEL_PX_PER_FRAME, jobLevel, jobTimerFactor } =
  loadPureScript('missions/job-ladder.js', ['JOB_TRAVEL_PX_PER_FRAME', 'jobLevel', 'jobTimerFactor']);

const clientContext = vm.createContext({});
for (const file of ['missions/job-score.js', 'runs/run-log.js']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8'), clientContext, { filename: file });
}
const encodeShiftLog = (state, frames) => {
  clientContext.encodeInput = state;
  return vm.runInContext(`encodeShiftLog(encodeInput, ${frames})`, clientContext);
};

const STARTED_AT = Date.UTC(2026, 10, 25, 12);
const SHIFT_FRAMES = SHIFT_MINUTES * 3600;
const NOW = STARTED_AT + SHIFT_FRAMES * 1000 / 60 + 5000;
const RUN = { mode: 'shift', job: 'trucker', roomCode: 'PSHIFT', mutators: [], startedAt: STARTED_AT, nonce: 'nonce' };
const DELIVERIES = [
  { cargo: 'normal', urgent: false, distance: 1800.3, pxPerFrame: 4, integrity: 100 },
  { cargo: 'fragile', urgent: false, distance: 2749.7, pxPerFrame: 1.2, integrity: 80 },
  { cargo: 'explosive', urgent: true, distance: 3600.4, pxPerFrame: 5, integrity: 55 },
];

const clientTimer = (distance, deliveries, urgent) => Math.round((Math.round(distance / JOB_TRAVEL_PX_PER_FRAME.trucker) + FREIGHT_TIMER_BASE_FRAMES)
  * jobTimerFactor(jobLevel(deliveries)) * (urgent ? FREIGHT_URGENT_TIMER : 1));

function deliveryEntries(delivery, deliveries, frame) {
  const { cargo, urgent, distance, pxPerFrame, integrity } = delivery;
  const gross = freightGrossPay(distance, cargo, urgent);
  const timerTotal = clientTimer(distance, deliveries, urgent);
  const travelFrames = Math.ceil(distance / pxPerFrame);
  const timerLeft = Math.max(0, timerTotal - travelFrames);
  const { bonus, total } = freightPayout(gross, timerLeft > 0, integrity);
  const endFrame = frame + travelFrames;
  const order = { job: 'trucker', x: 2200, y: 1300, cargo };
  return {
    entries: [
      { ...order, type: 'job:pickup', frame },
      { ...order, type: 'job:start', frame, pay: gross, timerTotal, urgent },
      { ...order, type: 'job:complete', frame: endFrame, pay: total, gross, tip: bonus, timerLeft, timerTotal, distance, integrity, urgent },
    ],
    endFrame,
    points: truckerJobScore({ gross, tip: bonus, timerLeft, timerTotal, integrity }),
  };
}

function truckerLog(deliveries = DELIVERIES) {
  const log = [];
  let frame = 120, score = 0;
  deliveries.forEach((delivery, index) => {
    const built = deliveryEntries(delivery, index, frame);
    log.push(...built.entries);
    score += built.points;
    frame = built.endFrame + 200;
  });
  return encodeShiftLog({ job: 'trucker', startFrame: 0, score, log, logTruncated: false }, SHIFT_FRAMES);
}

const mutated = (log, change) => { const copy = structuredClone(log); change(copy); return copy; };
const tuplesOf = (log, code) => log.events.filter(tuple => tuple[0] === code);
const verdictOf = log => validateRun({ run: RUN, log, name: 'FEDE', now: NOW });
const reasonOf = log => verdictOf(log).reason;
const withDelivery = (index, change) => DELIVERIES.map((delivery, position) => position === index ? { ...delivery, ...change } : delivery);

console.log('# fixture follows the client');
{
  const log = truckerLog();
  ok(tuplesOf(log, 'ts').length === 3 && tuplesOf(log, 'tc').length === 3 && tuplesOf(log, 'jp').length === 3, 'client encoder writes jp, ts and tc tuples');
  ok(DELIVERIES.every((delivery, index) => {
    const { minPx, maxPx } = freightShiftDistanceWindow(freightShiftLevel(index));
    return delivery.distance >= minPx && delivery.distance <= maxPx;
  }), 'fixture distances sit inside the shift window of their level');
  ok(tuplesOf(log, 'tc')[1][6] === 0 && tuplesOf(log, 'tc')[1][5] === 0, 'fixture fragile delivery is late with no bonus');
  ok(tuplesOf(log, 'tc')[1][4] !== freightGrossPay(Math.round(DELIVERIES[1].distance), 'fragile', false), 'fixture fragile gross differs from the rounded-distance gross');
}

console.log('# valid trucker shift');
{
  const log = truckerLog();
  const verdict = verdictOf(log);
  const expected = tuplesOf(log, 'tc').reduce((sum, [, , , , gross, tip, timerLeft, timerTotal, , , , integrity]) =>
    sum + truckerJobScore({ gross, tip, timerLeft, timerTotal, integrity }), 0);
  ok(verdict.ok && verdict.value === expected && expected === log.score && expected > 0, `passes, value ${verdict.value} equals the sum of truckerJobScore`);
  ok(verdict.meta && verdict.meta.jobs === 3, 'meta.jobs counts the deliveries');
  ok(verdict.boards && verdict.boards.join() === 'shift:trucker:all,shift:trucker:2026-W48', 'all-time and ISO-week trucker boards');
}

console.log('# formula');
{
  const log = truckerLog();
  const shiftGross = (copy, index, delta) => {
    tuplesOf(copy, 'ts')[index][4] += delta;
    tuplesOf(copy, 'tc')[index][4] += delta;
  };
  ok(reasonOf(mutated(log, copy => shiftGross(copy, 0, 10))) === 'formula', 'gross off by 10 -> formula');
  ok(reasonOf(mutated(log, copy => shiftGross(copy, 0, 5))) === 'formula', 'gross off by 5 -> formula');
  ok(reasonOf(truckerLog(withDelivery(0, { cargo: 'explosive' }))) === 'formula', 'explosive cargo on the first delivery -> formula');
  ok(reasonOf(truckerLog(withDelivery(1, { cargo: 'explosive' }))) === 'formula', 'explosive cargo on the second delivery -> formula');
  ok(reasonOf(truckerLog(withDelivery(0, { urgent: true }))) === 'formula', 'urgent order at level 1 -> formula');
  ok(reasonOf(truckerLog(withDelivery(1, { urgent: true }))) === 'formula', 'urgent order at level 3 -> formula');
  ok(reasonOf(truckerLog(withDelivery(0, { distance: 1000.2 }))) === 'distance', 'delivery below 1200 px -> distance');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[1][9] = 'normal'; })) === 'formula', 'tc cargo different from ts -> formula');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[2][10] = 0; })) === 'formula', 'tc urgent different from ts -> formula');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[0][5] += 5; })) === 'formula', 'bonus other than 25% of gross -> formula');
  const plainTuples = mutated(log, copy => {
    copy.events = copy.events.map(([code, frame, ...values]) =>
      code === 'ts' ? ['js', frame, ...values.slice(0, 4)] : code === 'tc' ? ['jc', frame, ...values.slice(0, 7)] : [code, frame, ...values]);
  });
  ok(reasonOf(plainTuples) === 'formula', 'trucker log with plain js/jc tuples -> formula');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[2][11] = 100; })) === 'combo_mismatch', 'integrity raised without the score -> combo_mismatch');
}

console.log('# lorry travel bound');
{
  const { VEHICLE_PROFILES, FASTEST_VEHICLE_TOP } = loadPureScript('world/vehicle-profiles.js', ['VEHICLE_PROFILES', 'FASTEST_VEHICLE_TOP']);
  const lorryTop = VEHICLE_PROFILES.lorry.top;
  const fasterThanLorry = Math.ceil(lorryTop) + 2;
  ok(fasterThanLorry < FASTEST_VEHICLE_TOP, `fixture pace ${fasterThanLorry} px/frame sits between the lorry bound and the fastest vehicle`);
  ok(verdictOf(truckerLog(withDelivery(0, { pxPerFrame: lorryTop }))).ok, `a haul at the lorry top speed ${lorryTop} px/frame passes`);
  ok(reasonOf(truckerLog(withDelivery(0, { pxPerFrame: fasterThanLorry }))) === 'travel', 'a haul faster than the lorry but slower than the fastest vehicle -> travel');
}

console.log('# events');
{
  const log = truckerLog();
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[0][11] = 101; })) === 'events', 'integrity 101 -> events');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'ts')[0][6] = 'gold'; })) === 'events', "cargo 'gold' -> events");
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'ts')[0][7] = 2; })) === 'events', 'urgent 2 -> events');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'ts')[0][6] = 'constructor'; })) === 'events', "cargo 'constructor' -> events");
  const taxiLogWithTc = mutated(log, copy => {
    copy.job = 'taxi';
    copy.events = copy.events.map(([code, frame, ...values]) => code === 'ts' ? ['js', frame, ...values.slice(0, 4)] : [code, frame, ...values]);
  });
  const taxiVerdict = validateRun({ run: { ...RUN, job: 'taxi' }, log: taxiLogWithTc, name: 'FEDE', now: NOW });
  ok(taxiVerdict.reason === 'events', 'tc tuple in a taxi log -> events');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
