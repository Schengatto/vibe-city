import {
  shiftScoreExtras, truckerJobScore, freightGrossPay, freightShiftLevel, planDeliveries, truckerLogOf,
  mutated, tuplesOf, verdictOf, reasonOf, validateRun, RUN, NOW,
} from './trucker-validate-kit.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { freightShiftDistanceWindow } = require('./pure-scripts.js').loadPureScript('missions/freight-cargo.js', ['freightShiftDistanceWindow']);
const { VEHICLE_PROFILES, FASTEST_VEHICLE_TOP } = require('./pure-scripts.js').loadPureScript('world/vehicle-profiles.js', ['VEHICLE_PROFILES', 'FASTEST_VEHICLE_TOP']);

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

shiftScoreExtras.length = 0;

const FIXTURE_OVERRIDES = { 1: { pxPerFrame: 1.2, integrity: 80 }, 3: { integrity: 55 } };
const DELIVERY_COUNT = 6;
const FRAGILE_URGENT_INDEX = 4;
const baseDeliveries = () => planDeliveries(DELIVERY_COUNT, FIXTURE_OVERRIDES);
const truckerLog = (plans = baseDeliveries()) => truckerLogOf(plans);
const withDelivery = (index, change) => baseDeliveries().map((plan, position) => position === index ? { ...plan, ...change } : plan);

console.log('# fixture follows the client');
{
  const log = truckerLog();
  ok(tuplesOf(log, 'ts').length === DELIVERY_COUNT && tuplesOf(log, 'tc').length === DELIVERY_COUNT && tuplesOf(log, 'jp').length === DELIVERY_COUNT, 'client encoder writes jp, ts and tc tuples');
  ok(baseDeliveries().every((delivery, index) => {
    const { minPx, maxPx } = freightShiftDistanceWindow(freightShiftLevel(index));
    return delivery.distance >= minPx && delivery.distance <= maxPx;
  }), 'fixture distances sit inside the shift window of their level');
  ok(tuplesOf(log, 'tc')[1][6] === 0 && tuplesOf(log, 'tc')[1][5] === 0, 'fixture slow delivery is late with no bonus');
  const fragileUrgent = baseDeliveries()[FRAGILE_URGENT_INDEX];
  ok(fragileUrgent.cargo === 'fragile' && fragileUrgent.urgent, 'fixture holds a fragile urgent order');
  ok(tuplesOf(log, 'tc')[FRAGILE_URGENT_INDEX][4] === freightGrossPay(fragileUrgent.distance, 'fragile', true), 'fixture gross is the gross of the unrounded server distance');
}

console.log('# valid trucker shift');
{
  const log = truckerLog();
  const verdict = verdictOf(log);
  const expected = tuplesOf(log, 'tc').reduce((sum, [, , , , gross, tip, timerLeft, timerTotal, , , , integrity]) =>
    sum + truckerJobScore({ gross, tip, timerLeft, timerTotal, integrity }), 0);
  ok(verdict.ok && verdict.value === expected && expected === log.score && expected > 0, `passes, value ${verdict.value} equals the sum of truckerJobScore`);
  ok(verdict.meta && verdict.meta.jobs === DELIVERY_COUNT, 'meta.jobs counts the deliveries');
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
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[FRAGILE_URGENT_INDEX][9] = 'normal'; })) === 'formula', 'tc cargo different from ts -> formula');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[FRAGILE_URGENT_INDEX][10] = 0; })) === 'formula', 'tc urgent different from ts -> formula');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[0][5] += 5; })) === 'formula', 'bonus other than 25% of gross -> formula');
  const plainTuples = mutated(log, copy => {
    copy.events = copy.events.map(([code, frame, ...values]) =>
      code === 'ts' ? ['js', frame, ...values.slice(0, 4)] : code === 'tc' ? ['jc', frame, ...values.slice(0, 7)] : [code, frame, ...values]);
  });
  ok(reasonOf(plainTuples) === 'formula', 'trucker log with plain js/jc tuples -> formula');
  ok(reasonOf(mutated(log, copy => { tuplesOf(copy, 'tc')[1][11] = 100; })) === 'combo_mismatch', 'integrity raised without the score -> combo_mismatch');
}

console.log('# lorry travel bound');
{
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
