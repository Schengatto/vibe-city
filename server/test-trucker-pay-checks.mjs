import { createRequire } from 'node:module';
import { city, planDeliveries, truckerLogOf, shiftScoreExtras, freightGrossPay } from './trucker-validate-kit.mjs';

const require = createRequire(import.meta.url);
const { truckerLogFailure } = require('./validators/shift-trucker-replay.js');
const { TRUCKER_JOB_RULE } = require('./validators/shift-trucker.js');
const { parseEvents } = require('./validators/shift.js');
const { worldSize } = require('./run-validate.js');

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

shiftScoreExtras.length = 0;

console.log('# pay rule: rounded against unrounded distance');
{
  const unroundedDistance = 2749.7;
  const roundedDistance = Math.round(unroundedDistance);
  const honestPay = freightGrossPay(unroundedDistance, 'fragile', false);
  const roundedPay = freightGrossPay(roundedDistance, 'fragile', false);
  ok(honestPay !== roundedPay, `the two roundings give different gross values (${honestPay} and ${roundedPay})`);
  ok(TRUCKER_JOB_RULE.pay(roundedDistance, { cargo: 'fragile', urgent: 0, pay: honestPay }) === honestPay, 'the pay of the unrounded distance is the expected one');
  ok(TRUCKER_JOB_RULE.pay(roundedDistance, { cargo: 'fragile', urgent: 0, pay: roundedPay }) === roundedPay, 'the pay of the rounded distance is the expected one');
}

console.log('# pay checks of the replay');
{
  const log = truckerLogOf(planDeliveries(2));
  const honestEvents = parseEvents(log.events, log.frames, worldSize('PSHIFT'), 'trucker');
  const firstOf = type => honestEvents.find(event => event.type === type);
  const withPay = (type, pay) => honestEvents.map(event => event === firstOf(type) ? { ...event, pay } : event);
  ok(truckerLogFailure(honestEvents, city) === null, 'the honest events pass the replay');
  ok(truckerLogFailure(withPay('js', firstOf('js').pay + 1), city) === 'formula', 'a wrong start pay -> formula');
  ok(truckerLogFailure(withPay('jc', firstOf('jc').pay + 1), city) === 'formula', 'a wrong completion pay -> formula');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
