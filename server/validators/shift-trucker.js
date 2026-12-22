'use strict';

const { isInt } = require('../run-validate');
const { loadPureScript } = require('../pure-scripts');

const {
  FREIGHT_CLASSES, FREIGHT_TIMER_BASE_FRAMES, FREIGHT_URGENT_TIMER, freightGrossPay, freightPayout,
  freightShiftLevel, freightCargoAllowed, freightUrgentAllowed,
} = loadPureScript('missions/freight-cargo.js', [
  'FREIGHT_CLASSES', 'FREIGHT_TIMER_BASE_FRAMES', 'FREIGHT_URGENT_TIMER', 'freightGrossPay', 'freightPayout',
  'freightShiftLevel', 'freightCargoAllowed', 'freightUrgentAllowed',
]);
const { JOB_TRAVEL_PX_PER_FRAME, jobLevel, jobTimerFactor } =
  loadPureScript('missions/job-ladder.js', ['JOB_TRAVEL_PX_PER_FRAME', 'jobLevel', 'jobTimerFactor']);
const { truckerLogFailure, LORRY_MAX_TRAVEL_PX_PER_FRAME } = require('./shift-trucker-replay');

const DISTANCE_ROUNDING_PX = 0.5;

const TRUCKER_TUPLE_FIELDS = {
  ts: ['x', 'y', 'pay', 'timerTotal', 'cargo', 'urgent', 'bayX', 'bayY'],
  tc: ['x', 'y', 'pay', 'tip', 'timerLeft', 'timerTotal', 'distance', 'cargo', 'urgent', 'integrity'],
};
const TRUCKER_TUPLE_ALIASES = { ts: 'js', tc: 'jc' };
const TRUCKER_FIELD_CHECKS = {
  cargo: value => typeof value === 'string' && Object.hasOwn(FREIGHT_CLASSES, value),
  urgent: value => value === 0 || value === 1,
  integrity: value => isInt(value, 0, 100),
  bayX: (value, world) => isInt(value, 0, world.w),
  bayY: (value, world) => isInt(value, 0, world.h),
};

function grossNearestToClaim(distance, event) {
  const unroundedBounds = [distance - DISTANCE_ROUNDING_PX, distance + DISTANCE_ROUNDING_PX];
  const candidates = unroundedBounds.map(bound => freightGrossPay(bound, event.cargo, event.urgent === 1));
  return candidates.includes(event.pay) ? event.pay : candidates[0];
}

function truckerTimer(distance, timerScale, completedJobs, event) {
  const urgencyScale = event.urgent === 1 ? FREIGHT_URGENT_TIMER : 1;
  const travelFrames = Math.round(distance / JOB_TRAVEL_PX_PER_FRAME.trucker) + FREIGHT_TIMER_BASE_FRAMES;
  return Math.round(travelFrames * timerScale * jobTimerFactor(jobLevel(completedJobs)) * urgencyScale);
}

function truckerOrderFailure(completion, start, completedJobs) {
  if (completion.cargo !== start.cargo || completion.urgent !== start.urgent) return 'formula';
  const level = freightShiftLevel(completedJobs);
  if (!freightCargoAllowed(start.cargo, level)) return 'formula';
  return start.urgent === 1 && !freightUrgentAllowed(level) ? 'formula' : null;
}

const TRUCKER_JOB_RULE = {
  minDistance: 1200,
  maxDistance: null,
  pay: grossNearestToClaim,
  payTolerance: 0,
  timer: truckerTimer,
  tip: (gross, timerLeft) => freightPayout(gross, timerLeft > 0, 100).bonus,
  check: truckerOrderFailure,
  logFailure: truckerLogFailure,
  pickup: true,
  maxTravelPxPerFrame: LORRY_MAX_TRAVEL_PX_PER_FRAME,
};

module.exports = { TRUCKER_TUPLE_FIELDS, TRUCKER_TUPLE_ALIASES, TRUCKER_FIELD_CHECKS, TRUCKER_JOB_RULE };
