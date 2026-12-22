import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const freight = require('../js/missions/freight-cargo.js');
const {
  freightCargoMix, freightUrgentChance, pickFreightCargo, freightLevelSensitivity, freightDistanceWindow,
  freightImpactLoss, freightHealthLoss, freightGrossPay, freightPayout, FREIGHT_CLASSES,
} = freight;
const { JOB_TRAVEL_PX_PER_FRAME } = require('../js/missions/job-ladder.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const close = (actual, expected) => Math.abs(actual - expected) < 1e-9;
const mixIs = (level, normal, fragile, explosive) => {
  const mix = freightCargoMix(level);
  return mix.normal === normal && mix.fragile === fragile && mix.explosive === explosive && normal + fragile + explosive === 100;
};

console.log('1) cargo mix by level');
ok(mixIs(1, 100, 0, 0) && mixIs(2, 100, 0, 0), 'levels 1-2 carry only normal cargo');
ok(mixIs(3, 65, 35, 0) && mixIs(4, 65, 35, 0), 'levels 3-4 add fragile cargo');
ok(mixIs(5, 40, 35, 25) && mixIs(7, 40, 35, 25), 'levels 5-7 add explosive cargo');
ok(mixIs(8, 20, 40, 40) && mixIs(20, 20, 40, 40), 'level 8+ is mostly fragile and explosive');

console.log('2) urgent chance');
ok(freightUrgentChance(3) === 0 && freightUrgentChance(1) === 0, 'no urgent jobs up to level 3');
ok(close(freightUrgentChance(4), 0.1) && close(freightUrgentChance(6), 0.3), 'urgent chance grows 10% per level');
ok(freightUrgentChance(20) === 0.5, 'urgent chance caps at 50%');

console.log('3) cargo pick');
ok(pickFreightCargo(5, 0) === 'normal' && pickFreightCargo(5, 0.5) === 'fragile' && pickFreightCargo(5, 0.99) === 'explosive', 'roll walks the cumulative mix');
ok(pickFreightCargo(1, 0.99) === 'normal', 'level 1 always picks normal');
ok(pickFreightCargo(5, 0.3999) === 'normal' && pickFreightCargo(5, 0.4) === 'fragile' && pickFreightCargo(5, 0.75) === 'explosive', 'class boundaries are exclusive upper bounds');

console.log('4) level sensitivity and distance window');
ok(freightLevelSensitivity(1) === 1 && close(freightLevelSensitivity(11), 1.5) && freightLevelSensitivity(40) === 1.5, 'sensitivity grows 5% per level and caps at 1.5');
ok(freightDistanceWindow(1).minPx === 2500 && freightDistanceWindow(1).maxPx === 5000, 'level 1 window is 2500-5000');
ok(freightDistanceWindow(13).minPx === 8500 && freightDistanceWindow(13).maxPx === 16000, 'level 13 window is 8500-16000');
ok(freightDistanceWindow(30).minPx === 9000 && freightDistanceWindow(30).maxPx === 16000, 'window caps at 9000-16000');

console.log('4b) shift ladder');
const { freightShiftLevel, freightShiftDistanceWindow, freightCargoAllowed, freightUrgentAllowed } = freight;
ok(freightShiftLevel(0) === 1 && freightShiftLevel(1) === 3 && freightShiftLevel(4) === 9, 'shift level is 2 * deliveries + 1');
ok(freightShiftDistanceWindow(1).minPx === 1500 && freightShiftDistanceWindow(1).maxPx === 3000, 'shift level 1 window is 1500-3000');
ok(freightShiftDistanceWindow(3).minPx === 2000 && freightShiftDistanceWindow(3).maxPx === 3800, 'shift level 3 window is 2000-3800');
ok(freightShiftDistanceWindow(9).minPx === 3500 && freightShiftDistanceWindow(9).maxPx === 5200, 'shift level 9 window reaches both caps');
ok(freightShiftDistanceWindow(40).minPx === 3500 && freightShiftDistanceWindow(40).maxPx === 5200, 'shift window caps at 3500-5200');
ok(freightCargoAllowed('normal', 1) && !freightCargoAllowed('fragile', 1) && !freightCargoAllowed('explosive', 1), 'level 1 allows only normal cargo');
ok(freightCargoAllowed('fragile', 3) && !freightCargoAllowed('explosive', 3), 'level 3 adds fragile cargo');
ok(freightCargoAllowed('explosive', 5) && freightCargoAllowed('explosive', 9), 'level 5 adds explosive cargo');
ok(!freightCargoAllowed('gold', 9) && !freightCargoAllowed('constructor', 9) && !freightCargoAllowed(undefined, 9), 'unknown cargo is never allowed');
ok(!freightUrgentAllowed(1) && !freightUrgentAllowed(3) && freightUrgentAllowed(4) && freightUrgentAllowed(9), 'urgent orders start above level 3');

console.log('5) damage');
ok(freightImpactLoss('normal', 2.5, 1) === 0 && freightImpactLoss('normal', 1, 1) === 0, 'impacts under the threshold cost nothing');
ok(close(freightImpactLoss('normal', 4, 1), 9), 'normal impact 4 loses 9');
ok(close(freightImpactLoss('fragile', 4, 1), 33.6) && close(freightImpactLoss('fragile', 4, 11), 50.4), 'fragile impact scales with level');
ok(close(freightHealthLoss('explosive', 10, 1), 15), 'explosive cargo takes 1.5x of the health drop');
ok(Object.keys(FREIGHT_CLASSES).join() === 'normal,fragile,explosive', 'three cargo classes');

console.log('6) pay');
ok(freightGrossPay(5000, 'normal', false) === 80, 'normal 5000px job pays 80');
ok(freightGrossPay(5000, 'explosive', true) === 229, 'urgent explosive 5000px job pays 229');
const onTimeFull = freightPayout(100, true, 100);
ok(onTimeFull.pay === 100 && onTimeFull.bonus === 25 && onTimeFull.total === 125, 'on time and intact earns pay plus bonus');
ok(freightPayout(100, false, 50).total === 35, 'late and half intact earns 35');
ok(freightPayout(100, false, 100).bonus === 0, 'late delivery gets no bonus');
ok(freightPayout(100, true, 140).total === 125 && freightPayout(100, true, -5).total === 0, 'integrity is clamped to 0-100');

console.log('7) ladder travel speed');
ok(JOB_TRAVEL_PX_PER_FRAME.trucker > 0, 'trucker has a travel speed');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
