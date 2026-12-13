import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const context = vm.createContext({});
const source = fs.readFileSync(path.resolve(here, '..', 'js', 'ui', 'phone-ring-schedule.js'), 'utf8');
vm.runInContext(source, context, { filename: 'phone-ring-schedule.js' });
const { PHONE_RING_TIMING, PHONE_RING_IDLE, phoneRingStep } = vm.runInContext(
  '({ PHONE_RING_TIMING, PHONE_RING_IDLE, phoneRingStep })', context);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const plain = value => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const idleOnly = same(PHONE_RING_IDLE, { phase: 'idle', dueAt: 0, ringEndsAt: 0 });
const readyTick = { type: 'tick', soloFreePlay: true, missionLeft: true, wanted: 0 };
const step = (state, event, nowMs) => plain(phoneRingStep(state, event, nowMs));

console.log('1) timing');
ok(same(PHONE_RING_TIMING, { firstMs: 8000, ringMs: 20000, afterEndMs: 120000, afterDeclineMs: 180000 }), 'timing constants match the plan');
ok(idleOnly, 'the idle state is empty');

console.log('2) enter');
const waiting = step(PHONE_RING_IDLE, 'enter', 1000);
ok(waiting.phase === 'waiting' && waiting.dueAt === 9000, 'enter schedules the first ring 8 s later');
ok(same(step(waiting, 'enter', 5000), waiting), 'a second enter keeps the schedule');

console.log('3) tick');
ok(step(waiting, readyTick, 8999).phase === 'waiting', 'no ring before dueAt');
const ringing = step(waiting, readyTick, 9000);
ok(ringing.phase === 'ringing' && ringing.ringEndsAt === 29000, 'ring starts at dueAt and lasts 20 s');
ok(step(waiting, { ...readyTick, wanted: 2 }, 9000).phase === 'waiting', 'no ring while wanted');
ok(step(waiting, { ...readyTick, missionLeft: false }, 9000).phase === 'waiting', 'no ring with no mission left');
ok(step(waiting, { ...readyTick, soloFreePlay: false }, 9000).phase === 'waiting', 'no ring outside solo free play');
ok(step(ringing, readyTick, 28999).phase === 'ringing', 'ring continues until ringEndsAt');
const missed = step(ringing, readyTick, 29000);
ok(missed.phase === 'waiting' && missed.dueAt === 29000 + 180000, 'a missed ring waits 3 minutes');
ok(same(step(PHONE_RING_IDLE, readyTick, 99999), PHONE_RING_IDLE), 'idle ignores ticks');

console.log('4) call flow');
const inCall = step(ringing, 'answer', 12000);
ok(inCall.phase === 'call', 'answer moves ringing to call');
ok(same(step(waiting, 'answer', 12000), waiting), 'answer is ignored when not ringing');
ok(step(inCall, 'accept', 13000).phase === 'busy', 'accept moves call to busy');
const declined = step(inCall, 'decline', 13000);
ok(declined.phase === 'waiting' && declined.dueAt === 13000 + 180000, 'decline waits 3 minutes');
const declinedWhileRinging = step(ringing, 'decline', 14000);
ok(declinedWhileRinging.phase === 'waiting' && declinedWhileRinging.dueAt === 14000 + 180000, 'declining a ring waits 3 minutes');
ok(same(step(waiting, 'accept', 13000), waiting), 'accept is ignored outside a call');

console.log('5) mission end');
const busy = step(inCall, 'accept', 13000);
const ended = step(busy, 'missionEnd', 400000);
ok(ended.phase === 'waiting' && ended.dueAt === 400000 + 120000, 'a mission end waits 2 minutes');
ok(same(step(PHONE_RING_IDLE, 'missionEnd', 400000), PHONE_RING_IDLE), 'a mission end while idle stays idle');

console.log('6) wanted and leave');
const calmed = step(ringing, { type: 'wantedTick', wanted: 3 }, 15000);
ok(calmed.phase === 'waiting' && calmed.dueAt === 15000, 'wanted silences a ringing phone and re-arms it at once');
ok(same(step(ringing, { type: 'wantedTick', wanted: 0 }, 15000), ringing), 'no wanted keeps the ring');
ok(same(step(waiting, { type: 'wantedTick', wanted: 3 }, 15000), waiting), 'wanted does not touch a waiting phone');
ok(same(step(busy, 'leave', 1), PHONE_RING_IDLE), 'leave returns to idle');
ok(same(step(waiting, 'unknown', 1), waiting), 'unknown events keep the state');

console.log('7) purity');
const frozen = Object.freeze({ phase: 'waiting', dueAt: 100, ringEndsAt: 0 });
ok(phoneRingStep(frozen, readyTick, 200).phase === 'ringing' && frozen.phase === 'waiting', 'the step returns a new state and never mutates');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
