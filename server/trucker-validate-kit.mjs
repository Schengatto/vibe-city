import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-trucker-kit-')), 'boards.json');

export const { validateRun } = require('./run-validate.js');
require('./validators');
export const { shiftScoreExtras } = require('./validators/shift.js');
export const { shiftCity } = require('./shift-city.js');
const { loadPureScript } = require('./pure-scripts.js');

export const { truckerJobScore, SHIFT_MINUTES } = loadPureScript('missions/job-score.js', ['truckerJobScore', 'SHIFT_MINUTES']);
export const { freightGrossPay, freightPayout, freightShiftLevel, freightLevelSensitivity, freightCargoMix, FREIGHT_CLASSES, FREIGHT_TIMER_BASE_FRAMES, FREIGHT_URGENT_TIMER } =
  loadPureScript('missions/freight-cargo.js', ['freightGrossPay', 'freightPayout', 'freightShiftLevel', 'freightLevelSensitivity', 'freightCargoMix', 'FREIGHT_CLASSES', 'FREIGHT_TIMER_BASE_FRAMES', 'FREIGHT_URGENT_TIMER']);
export const { JOB_TRAVEL_PX_PER_FRAME, jobLevel, jobTimerFactor } =
  loadPureScript('missions/job-ladder.js', ['JOB_TRAVEL_PX_PER_FRAME', 'jobLevel', 'jobTimerFactor']);

const clientContext = vm.createContext({});
for (const file of ['missions/job-score.js', 'runs/combo.js', 'runs/run-log.js']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8'), clientContext, { filename: file });
}
export const clientCall = (expression, input) => {
  clientContext.callInput = input;
  return vm.runInContext(expression, clientContext);
};
export const encodeShiftLog = (state, frames) => clientCall(`encodeShiftLog(callInput, ${frames})`, state);

export const STARTED_AT = Date.UTC(2026, 10, 25, 12);
export const SHIFT_FRAMES = SHIFT_MINUTES * 3600;
export const NOW = STARTED_AT + SHIFT_FRAMES * 1000 / 60 + 5000;
export const RUN = { mode: 'shift', job: 'trucker', roomCode: 'PSHIFT', mutators: [], startedAt: STARTED_AT, nonce: 'nonce' };

const FIRST_START_FRAME = 120;
const MIN_GAP_FRAMES = 200;
const GAP_PX_PER_FRAME = 4;
const FAILED_ATTEMPT_FRAMES = 100;
const UNKNOWN_BAY_HAUL = { cargo: 'normal', urgent: false, distance: 2000.4, x: 1000, y: 1000 };

export const city = shiftCity();
export const doors = city.doors();
export const distanceBetween = (from, to) => Math.hypot(from.x - to.x, from.y - to.y);
export const nearestDoor = from => doors.reduce((best, door) => distanceBetween(door, from) < distanceBetween(best, from) ? door : best);
export const farthestDoor = from => doors.reduce((best, door) => distanceBetween(door, from) > distanceBetween(best, from) ? door : best);

export function planDeliveries(count, overrides = {}) {
  const plans = [];
  for (let index = 0; index < count; index++) {
    const override = overrides[index] ?? {};
    const previous = plans[index - 1];
    const bay = override.bay ?? (previous ? nearestDoor({ x: previous.x, y: previous.y }) : doors[0]);
    const haul = city.haulFor(bay.x, bay.y, index) ?? UNKNOWN_BAY_HAUL;
    plans.push({
      index, bay, pxPerFrame: 4, integrity: 100, cargo: haul.cargo, urgent: haul.urgent, distance: haul.distance,
      x: Math.round(haul.x), y: Math.round(haul.y), damages: [], failedAttempts: 0, ...override,
    });
  }
  return plans;
}

export function deliveryPayload(plan) {
  const { index, cargo, urgent, distance, pxPerFrame, integrity } = plan;
  const gross = freightGrossPay(distance, cargo, urgent);
  const timerTotal = Math.round((Math.round(distance / JOB_TRAVEL_PX_PER_FRAME.trucker) + FREIGHT_TIMER_BASE_FRAMES)
    * jobTimerFactor(jobLevel(index)) * (urgent ? FREIGHT_URGENT_TIMER : 1));
  const travelFrames = Math.ceil(distance / pxPerFrame);
  const timerLeft = Math.max(0, timerTotal - travelFrames);
  const { bonus, total } = freightPayout(gross, timerLeft > 0, integrity);
  return { job: 'trucker', x: plan.x, y: plan.y, cargo, urgent, pay: total, gross, tip: bonus, timerLeft, timerTotal, distance, integrity, travelFrames };
}

export function startEntries(plan, frame, payload = deliveryPayload(plan)) {
  const order = { job: 'trucker', x: plan.x, y: plan.y, cargo: plan.cargo };
  return [
    { ...order, type: 'job:pickup', frame },
    { ...order, type: 'job:start', frame, pay: payload.gross, timerTotal: payload.timerTotal, urgent: plan.urgent, bayX: plan.bay.x, bayY: plan.bay.y },
  ];
}

export function damagesForIntegrity(plan, targetIntegrity, offset = 50) {
  const perPoint = FREIGHT_CLASSES[plan.cargo].healthFactor * freightLevelSensitivity(freightShiftLevel(plan.index));
  return [{ offset, amount: Math.ceil((100 - targetIntegrity) / perPoint + 0.5) }];
}

function failedAttemptEntries(plan, frame) {
  const entries = [];
  for (let attempt = 0; attempt < plan.failedAttempts; attempt++) {
    const startFrame = frame + attempt * FAILED_ATTEMPT_FRAMES;
    entries.push(...startEntries(plan, startFrame), { type: 'job:fail', frame: startFrame + 30, job: 'trucker', reason: 'lost', cargo: plan.cargo });
  }
  return { entries, frame: frame + plan.failedAttempts * FAILED_ATTEMPT_FRAMES };
}

export function startFrameOf(plan, previousPlan, previousEndFrame) {
  if (!previousPlan) return FIRST_START_FRAME;
  const travelFrames = Math.ceil(distanceBetween(previousPlan, plan.bay) / GAP_PX_PER_FRAME);
  return previousEndFrame + (plan.gapFrames ?? Math.max(MIN_GAP_FRAMES, travelFrames + 60));
}

export function deliveryEntries(plan, frame) {
  const payload = deliveryPayload(plan);
  const failed = failedAttemptEntries(plan, frame);
  const damages = plan.damages.map(({ offset, amount }) => ({ type: 'vehicle:damage', frame: failed.frame + offset, amount }));
  const endFrame = failed.frame + payload.travelFrames;
  return {
    entries: [...failed.entries, ...startEntries(plan, failed.frame, payload), ...damages, { ...payload, type: 'job:complete', frame: endFrame }],
    endFrame,
    points: truckerJobScore({ gross: payload.gross, tip: payload.tip, timerLeft: payload.timerLeft, timerTotal: payload.timerTotal, integrity: payload.integrity }),
  };
}

export function truckerLogOf(plans) {
  const log = [];
  let score = 0, previousPlan = null, endFrame = 0;
  for (const plan of plans) {
    const built = deliveryEntries(plan, startFrameOf(plan, previousPlan, endFrame));
    log.push(...built.entries);
    score += built.points;
    previousPlan = plan; endFrame = built.endFrame;
  }
  return encodeShiftLog({ job: 'trucker', startFrame: 0, score, log, logTruncated: false }, SHIFT_FRAMES);
}

export const mutated = (log, change) => { const copy = structuredClone(log); change(copy); return copy; };
export const tuplesOf = (log, code) => log.events.filter(tuple => tuple[0] === code);
export const verdictOf = log => validateRun({ run: RUN, log, name: 'FEDE', now: NOW });
export const reasonOf = log => verdictOf(log).reason;
