'use strict';

const { loadPureScript } = require('../pure-scripts');

const { patrolLevel } = loadPureScript('missions/patrol-ladder.js', ['patrolLevel']);
const { jobLevel, jobTimerFactor } = loadPureScript('missions/job-ladder.js', ['jobLevel', 'jobTimerFactor']);

const steppedPay = (basePay, ratePerPx) => distance => basePay + Math.round(distance * ratePerPx / 5) * 5;
const scaledTimer = (pxPerFrame, baseFrames) => (distance, timerScale) =>
  Math.round((Math.round(distance / pxPerFrame) + baseFrames) * timerScale);
const laddered = timer => (distance, timerScale, completedJobs) =>
  timer(distance, timerScale * jobTimerFactor(jobLevel(completedJobs)));
const fareTip = (pay, timerLeft) => timerLeft > 0 ? Math.ceil(pay * 0.5 / 5) * 5 : 0;
const fixedTimer = baseFrames => (distance, timerScale) => Math.round(baseFrames * timerScale);
const quickBonus = (pay, timerLeft, timerTotal) => timerLeft > timerTotal * 0.5 ? 20 : 0;
const inTimeBonus = (pay, timerLeft) => timerLeft > 0 ? 20 : 0;

const patrolDistanceTimer = scaledTimer(2.2, 840);
const patrolGetawayTimer = fixedTimer(2700);
const patrolTimer = (distance, timerScale, completedJobs) =>
  (patrolLevel(completedJobs).vehicle ? patrolGetawayTimer : patrolDistanceTimer)(distance, timerScale);

const JOB_RULES = {
  taxi: { minDistance: 390, maxDistance: 2500, pay: steppedPay(15, 0.022), timer: laddered(scaledTimer(2.5, 240)), tip: fareTip, pickup: true },
  pizza: { minDistance: 570, maxDistance: 1900, pay: steppedPay(20, 0.025), timer: laddered(scaledTimer(2.6, 240)), tip: fareTip, pickup: true },
  ambulance: { minDistance: 0, maxDistance: null, pay: steppedPay(30, 0.03), timer: laddered(scaledTimer(2.5, 240)), tip: fareTip, pickup: true },
  patrol: { minDistance: 0, maxDistance: 2700, pay: () => 45, payTolerance: 0, timer: patrolTimer, tip: inTimeBonus, pickup: false },
  fire: { minDistance: 570, maxDistance: 1900, pay: steppedPay(35, 0.02), timer: laddered(scaledTimer(2.2, 960)), tip: quickBonus, pickup: false },
};

module.exports = { JOB_RULES };
