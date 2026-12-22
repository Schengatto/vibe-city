import { createRequire } from 'node:module';
import {
  shiftScoreExtras, city, doors, planDeliveries, truckerLogOf, damagesForIntegrity, distanceBetween, farthestDoor,
  mutated, tuplesOf, verdictOf, reasonOf, freightCargoMix, freightShiftLevel, freightLevelSensitivity, FREIGHT_CLASSES,
} from './trucker-validate-kit.mjs';

const require = createRequire(import.meta.url);
const { truckerLogFailure, LORRY_MAX_TRAVEL_PX_PER_FRAME } = require('./validators/shift-trucker-replay.js');
const { parseEvents } = require('./validators/shift.js');
const { worldSize } = require('./run-validate.js');
const { freightUrgentChance } = require('./pure-scripts.js').loadPureScript('missions/freight-cargo.js', ['freightUrgentChance']);

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

shiftScoreExtras.length = 0;

const ALL_ORDER_DELIVERIES = 10;
const FAST_PACE = 6;
const SHORT_HAUL_PX = 1250;
const FAR_GAP_FRAMES = 3000;
const ARRIVAL_PX_WITH_SLACK = 182;
const ROUNDING_SLACK_PX = 2;
const PROBE_INDEX = 4;
const TS_LENGTH_WITHOUT_BAY = 8;
const NEAR_NEXT_BAY = { x: 2448, y: 5072 };

const fastPaces = (count, overrides = {}) => Object.fromEntries(Array.from({ length: count }, (_, index) => [index, { pxPerFrame: FAST_PACE, ...overrides[index] }]));
function forgedLastLog(count, bay, change = () => ({})) {
  const plans = planDeliveries(count, fastPaces(count, { [count - 1]: { bay, gapFrames: FAR_GAP_FRAMES } }));
  plans[count - 1] = { ...plans[count - 1], ...change(plans[count - 1]) };
  return truckerLogOf(plans);
}
const withoutBay = tuple => tuple[0] === 'ts' ? tuple.slice(0, TS_LENGTH_WITHOUT_BAY) : tuple;
const integrityLimitOf = plan => {
  const { healthFactor } = FREIGHT_CLASSES[plan.cargo];
  const sensitivity = freightLevelSensitivity(freightShiftLevel(plan.index));
  return 100.5 - plan.damages.reduce((sum, { amount }) => sum + (amount - 0.5) * healthFactor * sensitivity, 0);
};
function damagedLog(buildDamages, integrityOf) {
  const plans = planDeliveries(PROBE_INDEX + 1);
  const probe = plans[PROBE_INDEX];
  probe.damages = buildDamages(probe);
  probe.integrity = integrityOf(probe);
  return { log: truckerLogOf(plans), probe };
}
const limitOf = probe => Math.floor(integrityLimitOf(probe) + 1e-9);
const crashTo = targetIntegrity => probe => damagesForIntegrity(probe, targetIntegrity);

console.log('# honest runs');
{
  ok(verdictOf(truckerLogOf(planDeliveries(6))).ok, 'six honest hauls from the server city pass');
  const failedOrders = truckerLogOf(planDeliveries(4, { 1: { failedAttempts: 3 }, 2: { failedAttempts: 1 } }));
  ok(tuplesOf(failedOrders, 'jf').length === 4 && verdictOf(failedOrders).ok, 'lost orders between hauls do not change the expected order');
  const wrongAfterLoss = truckerLogOf(planDeliveries(4, { 2: { failedAttempts: 3, cargo: 'fragile' } }));
  ok(reasonOf(wrongAfterLoss) === 'order', 'a chain of fake jf does not change the expected order');
}

console.log('# bay');
{
  ok(reasonOf(truckerLogOf(planDeliveries(3, { 1: { bay: { x: doors[0].x + 16, y: doors[0].y } } }))) === 'bay', 'a bay next to a door -> bay');
  ok(reasonOf(truckerLogOf(planDeliveries(2, { 1: { bay: { x: 10, y: 10 } } }))) === 'bay', 'a bay far from every door -> bay');
}

console.log('# events');
{
  const honest = truckerLogOf(planDeliveries(3));
  ok(reasonOf(mutated(honest, copy => { copy.events = copy.events.map(withoutBay); })) === 'events', 'a ts without the bay -> events');
  const plainThenLost = mutated(honest, copy => {
    const events = [];
    for (const tuple of copy.events) {
      if (tuple[0] === 'ts') events.push(['js', ...tuple.slice(1, 6)], ['jf', tuple[1], 'lost']);
      else events.push(tuple);
    }
    copy.events = events.filter(tuple => tuple[0] !== 'tc');
  });
  ok(reasonOf(plainThenLost) === 'events', 'a plain js followed by a jf in a trucker log -> events');
  const plainThenComplete = mutated(honest, copy => {
    copy.events = copy.events.map(([code, frame, ...values]) =>
      code === 'ts' ? ['js', frame, ...values.slice(0, 4)] : code === 'tc' ? ['jc', frame, ...values.slice(0, 7)] : [code, frame, ...values]);
  });
  ok(reasonOf(plainThenComplete) === 'formula', 'a plain js followed by a plain jc is refused by the existing formula check');
}

console.log('# order');
{
  ok(reasonOf(truckerLogOf(planDeliveries(3, { 1: { cargo: 'fragile' } }))) === 'order', 'fragile cargo where the order is normal -> order');
  ok(reasonOf(truckerLogOf(planDeliveries(3, { 0: { urgent: true } }))) === 'formula', 'urgent at level 1 is refused by the existing formula check');
  let forged = 0, refused = 0;
  for (let deliveries = 0; deliveries < ALL_ORDER_DELIVERIES; deliveries++) {
    const level = freightShiftLevel(deliveries);
    const cargoPool = freightCargoMix(level).explosive > 0 ? 'explosive' : freightCargoMix(level).fragile > 0 ? 'fragile' : 'normal';
    const urgent = freightUrgentChance(level) > 0;
    for (const bay of doors) {
      const real = city.haulFor(bay.x, bay.y, deliveries);
      if (real.cargo === cargoPool && real.urgent === urgent) continue;
      forged++;
      if (reasonOf(forgedLastLog(deliveries + 1, bay, () => ({ cargo: cargoPool, urgent }))) === 'order') refused++;
    }
  }
  ok(forged > 0 && refused === forged, `the heaviest allowed cargo, urgent when allowed, on every other order is refused (${refused} of ${forged})`);
}

console.log('# destination and distance');
{
  let forged = 0, refused = 0;
  for (let deliveries = 0; deliveries < ALL_ORDER_DELIVERIES; deliveries++) {
    for (const bay of doors) {
      const shortX = bay.x >= SHORT_HAUL_PX + 100 ? bay.x - SHORT_HAUL_PX : bay.x + SHORT_HAUL_PX;
      forged++;
      const log = forgedLastLog(deliveries + 1, bay, () => ({ x: shortX, y: bay.y, distance: SHORT_HAUL_PX }));
      if (reasonOf(log) === 'destination') refused++;
    }
  }
  ok(refused === forged, `a 1200 px haul on every bay and order is refused (${refused} of ${forged})`);
  const otherDoor = doors.find(door => distanceBetween(door, doors[0]) > 2000 && distanceBetween(door, doors[0]) < 4000);
  const real = city.haulFor(doors[0].x, doors[0].y, 0);
  const toOtherDoor = truckerLogOf(planDeliveries(2, { 0: { x: otherDoor.x, y: otherDoor.y, distance: distanceBetween(doors[0], otherDoor) } }));
  ok(Math.round(real.x) !== otherDoor.x && reasonOf(toOtherDoor) === 'destination', 'another warehouse door as destination -> destination');
  const honest = truckerLogOf(planDeliveries(3));
  ok(reasonOf(mutated(honest, copy => { tuplesOf(copy, 'tc')[1][2] += 1; })) === 'destination', 'a tc that ends at another point than its ts -> destination');
  ok(reasonOf(mutated(honest, copy => { tuplesOf(copy, 'tc')[1][8] += 1; })) === 'distance', 'a tc distance off by one pixel -> distance');
  ok(reasonOf(mutated(honest, copy => { tuplesOf(copy, 'tc')[1][8] -= 1; })) === 'distance', 'a tc distance one pixel short -> distance');
}

console.log('# travel');
{
  const plans = planDeliveries(3);
  const previousEnd = plans[1];
  const farBay = farthestDoor({ x: previousEnd.x, y: previousEnd.y });
  const bayDistance = distanceBetween(previousEnd, farBay);
  const passingGap = Math.ceil((bayDistance - ARRIVAL_PX_WITH_SLACK - ROUNDING_SLACK_PX) / LORRY_MAX_TRAVEL_PX_PER_FRAME);
  const logWithGap = gapFrames => truckerLogOf(planDeliveries(3, { 2: { bay: farBay, gapFrames } }));
  ok(bayDistance > 2000 && passingGap > 38, `the far bay is ${Math.round(bayDistance)} px from the previous destination`);
  ok(verdictOf(logWithGap(passingGap)).ok, 'a bay reached at the lorry limit passes');
  ok(reasonOf(logWithGap(passingGap - 1)) === 'travel', 'a bay one frame too early -> travel');
  ok(reasonOf(logWithGap(40)) === 'travel', 'a bay on the other side of the city 40 frames later -> travel');
  const afterLoss = truckerLogOf(planDeliveries(3, { 2: { bay: farBay, gapFrames: 40, failedAttempts: 1 } }));
  ok(reasonOf(afterLoss) === 'travel', 'the bay of a lost order stays in the travel chain');
}

console.log('# integrity');
{
  const atLimit = damagedLog(crashTo(60), limitOf);
  const limit = limitOf(atLimit.probe);
  ok(atLimit.probe.damages.length === 1 && limit < 100 && verdictOf(atLimit.log).ok, `integrity ${limit} at the damage limit passes`);
  ok(reasonOf(damagedLog(crashTo(60), probe => limitOf(probe) + 1).log) === 'integrity', 'one point above the damage limit -> integrity');
  ok(reasonOf(damagedLog(crashTo(60), () => 100).log) === 'integrity', 'full integrity after a logged crash -> integrity');
  const bigCrashAt = offsetOf => probe => [{ offset: offsetOf(probe), amount: 60 }];
  ok(verdictOf(damagedLog(bigCrashAt(() => 0), () => 100).log).ok, 'a vd on the frame of the ts does not count');
  ok(verdictOf(damagedLog(bigCrashAt(probe => Math.ceil(probe.distance / probe.pxPerFrame)), () => 100).log).ok, 'a vd on the frame of the tc does not count');
  ok(reasonOf(damagedLog(bigCrashAt(() => 1), () => 100).log) === 'integrity', 'a vd one frame after the ts counts');
}

console.log('# wait between orders');
{
  const nearBay = doors.find(door => door.x === NEAR_NEXT_BAY.x && door.y === NEAR_NEXT_BAY.y);
  const logWithGap = gapFrames => truckerLogOf(planDeliveries(3, { 0: { bay: nearBay }, 1: { gapFrames } }));
  ok(reasonOf(logWithGap(city.nextOrderFrames - 1)) === 'pacing', 'an order one frame before the client wait ends -> pacing');
  ok(verdictOf(logWithGap(city.nextOrderFrames)).ok, 'an order exactly when the client wait ends passes');
}

console.log('# server city missing');
{
  const forgedLog = truckerLogOf(planDeliveries(3, { 1: { bay: { x: doors[0].x + 16, y: doors[0].y } } }));
  const events = parseEvents(forgedLog.events, forgedLog.frames, worldSize('PSHIFT'), 'trucker');
  ok(truckerLogFailure(events, null) === null && truckerLogFailure(events, city) === 'bay', 'without a city only the plausibility checks apply');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
