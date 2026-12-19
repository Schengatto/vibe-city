import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import runtime from './sim-runtime.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { ACH_CATALOGUE, achInitial, achSessionInitial, achEvaluate } = require(path.resolve(here, '..', 'js', 'achievements', 'achievements.js'));
const { ACH_FREIGHT_CATALOGUE } = require(path.resolve(here, '..', 'js', 'achievements', 'achievements-freight-rules.js'));
const { ACH_MEDAL_LOOK } = require(path.resolve(here, '..', 'js', 'achievements', 'achievements-medals.js'));
const STR = new Function('localStorage', 'navigator', 'document',
  fs.readFileSync(path.join(runtime.JS_DIR, 'core/i18n.js'), 'utf8') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const NOW = 1700000000000;
const FREIGHT_IDS = ['truckerFirst', 'trucker25', 'freightPristine5', 'explosive10', 'longHaul', 'justInTime', 'truckerShift', 'truckerGold', 'intactLoad', 'powderKeg'];

const unlocks = (events, id) => {
  let progress = achInitial();
  let session = achSessionInitial();
  const unlocked = [];
  for (const [type, payload, ctx] of events) {
    const result = achEvaluate(progress, session, type, payload, ctx || {}, NOW);
    progress = result.progress;
    session = result.session;
    unlocked.push(...result.unlocked);
  }
  return unlocked.includes(id);
};
const delivery = (extra = {}) => ['job:complete', { job: 'trucker', cargo: 'normal', integrity: 100, distance: 3000, urgent: false, timerLeft: 500, timerTotal: 3000, frame: 100000, ...extra }, {}];
const repeat = (count, event) => Array.from({ length: count }, () => event);

console.log('1) catalogue');
const ids = ACH_CATALOGUE.map(row => row.id);
ok(ACH_CATALOGUE.length === 38 && new Set(ids).size === 38, 'catalogue has 38 unique ids');
ok(ACH_FREIGHT_CATALOGUE.map(row => row.id).join() === FREIGHT_IDS.join(), 'freight rows in order');
ok(ids.slice(-10).join() === FREIGHT_IDS.join(), 'freight rows close the catalogue');
ok(ACH_FREIGHT_CATALOGUE.every(row => row.cat === 'freight'), 'freight rows use cat freight');
const byId = Object.fromEntries(ACH_CATALOGUE.map(row => [row.id, row]));
ok(byId.truckerFirst.kind === 'flag' && byId.longHaul.kind === 'flag' && byId.justInTime.kind === 'flag', 'flag rows');
ok(byId.trucker25.goal === 25 && byId.freightPristine5.goal === 5 && byId.explosive10.goal === 10, 'counter goals');

console.log('2) truckerFirst');
ok(unlocks([delivery()], 'truckerFirst'), 'trucker delivery unlocks');
ok(!unlocks([delivery({ job: 'taxi' })], 'truckerFirst'), 'other job does not unlock');

console.log('3) trucker25');
ok(unlocks(repeat(25, delivery()), 'trucker25'), '25 deliveries unlock');
ok(!unlocks(repeat(24, delivery()), 'trucker25'), '24 deliveries do not unlock');
ok(!unlocks(repeat(25, delivery({ job: 'pizza' })), 'trucker25'), 'other jobs do not count');

console.log('4) freightPristine5');
const pristine = delivery({ cargo: 'fragile', integrity: 100 });
ok(unlocks(repeat(5, pristine), 'freightPristine5'), '5 pristine fragile deliveries unlock');
ok(!unlocks(repeat(5, delivery({ cargo: 'fragile', integrity: 99 })), 'freightPristine5'), 'fragile at 99 does not count');
ok(!unlocks(repeat(5, delivery({ cargo: 'normal', integrity: 100 })), 'freightPristine5'), 'normal cargo does not count');
ok(!unlocks(repeat(5, delivery({ job: 'taxi', cargo: 'fragile' })), 'freightPristine5'), 'other job does not count');
ok(!unlocks(repeat(4, pristine), 'freightPristine5'), '4 do not unlock');

console.log('5) explosive10');
ok(unlocks(repeat(10, delivery({ cargo: 'explosive', integrity: 40 })), 'explosive10'), '10 explosive deliveries unlock at any integrity');
ok(!unlocks(repeat(9, delivery({ cargo: 'explosive' })), 'explosive10'), '9 do not unlock');
ok(!unlocks(repeat(10, delivery({ cargo: 'fragile' })), 'explosive10'), 'fragile cargo does not count');
ok(!unlocks(repeat(10, delivery({ job: 'fire', cargo: 'explosive' })), 'explosive10'), 'other job does not count');

console.log('6) longHaul');
ok(unlocks([delivery({ distance: 10001 })], 'longHaul'), 'distance 10001 unlocks');
ok(!unlocks([delivery({ distance: 10000 })], 'longHaul'), 'distance 10000 exactly does not unlock');
ok(!unlocks([delivery({ job: 'taxi', distance: 20000 })], 'longHaul'), 'other job does not unlock');

console.log('7) justInTime');
const rush = { urgent: true, cargo: 'explosive', timerLeft: 1, integrity: 90 };
ok(unlocks([delivery(rush)], 'justInTime'), 'urgent explosive on time at 90 unlocks');
ok(!unlocks([delivery({ ...rush, timerLeft: 0 })], 'justInTime'), 'late delivery does not unlock');
ok(!unlocks([delivery({ ...rush, integrity: 89 })], 'justInTime'), 'integrity 89 does not unlock');
ok(!unlocks([delivery({ ...rush, urgent: false })], 'justInTime'), 'non-urgent does not unlock');
ok(!unlocks([delivery({ ...rush, cargo: 'fragile' })], 'justInTime'), 'fragile does not unlock');
ok(!unlocks([delivery({ ...rush, job: 'taxi' })], 'justInTime'), 'other job does not unlock');

console.log('7b) shared job achievements');
const progressAfter = events => {
  let progress = achInitial();
  let session = achSessionInitial();
  for (const [type, payload, ctx] of events) ({ progress, session } = achEvaluate(progress, session, type, payload, ctx || {}, NOW));
  return progress;
};
ok(progressAfter(repeat(3, delivery())).counters.jobs200 === 3, 'jobs200 counts trucker deliveries');
ok(!(progressAfter([delivery()]).sets.allRounder || []).includes('trucker'), 'allRounder does not accept trucker');
ok(progressAfter([delivery({ job: 'taxi' })]).sets.allRounder.includes('taxi'), 'allRounder still accepts taxi');

console.log('7c) trucker shift achievements');
const SHIFT_IDS = ['truckerShift', 'truckerGold', 'intactLoad', 'powderKeg'];
const shiftEnd = (extra = {}) => ['run:end', { mode: 'shift', complete: true, job: 'trucker', medal: 'gold', jobsDone: 5, jobsFailed: 0, newBest: false, ...extra }, {}];
const unlockedAfter = (events, session = {}) => {
  let progress = achInitial();
  let current = { ...achSessionInitial(), ...session };
  const unlocked = [];
  for (const [type, payload, ctx] of events) {
    const result = achEvaluate(progress, current, type, payload, ctx || {}, NOW);
    progress = result.progress;
    current = result.session;
    unlocked.push(...result.unlocked);
  }
  return unlocked.filter(id => SHIFT_IDS.includes(id));
};
const cleanSession = { runFreightDamaged: 0, runExplosiveDelivered: 3 };
ok(unlockedAfter([shiftEnd()], cleanSession).join() === SHIFT_IDS.join(), 'complete gold trucker run with clean session unlocks all four');
ok(unlockedAfter([shiftEnd()], { ...cleanSession, runFreightDamaged: 1 }).join() === 'truckerShift,truckerGold,powderKeg', 'one damaged delivery blocks intactLoad');
ok(!unlockedAfter([shiftEnd({ jobsDone: 4 })], cleanSession).includes('intactLoad'), 'four deliveries block intactLoad');
ok(unlockedAfter([shiftEnd({ medal: 'silver' })], cleanSession).join() === 'truckerShift,intactLoad,powderKeg', 'silver run does not unlock truckerGold');
ok(!unlockedAfter([shiftEnd()], { ...cleanSession, runExplosiveDelivered: 2 }).includes('powderKeg'), 'two explosive loads block powderKeg');
ok(unlockedAfter([shiftEnd({ job: 'taxi' })], cleanSession).length === 0, 'a taxi shift unlocks none');
ok(unlockedAfter([shiftEnd({ complete: false })], cleanSession).length === 0, 'a wrecked or quit run unlocks none');
ok(unlockedAfter([shiftEnd({ mode: 'race' })], cleanSession).length === 0, 'a non-shift run unlocks none');

console.log('7d) session tallies');
const afterRun = events => events.reduce((state, [type, payload, ctx]) => achEvaluate(state.progress, state.session, type, payload, ctx || {}, NOW), { progress: achInitial(), session: achSessionInitial() }).session;
const boom = delivery({ cargo: 'explosive', integrity: 100 });
const dented = delivery({ cargo: 'fragile', integrity: 89 });
const edge = delivery({ integrity: 90 });
const tally = afterRun([['run:start', { mode: 'shift' }, {}], boom, boom, dented, edge, delivery({ job: 'taxi', cargo: 'explosive', integrity: 10 })]);
ok(tally.runExplosiveDelivered === 2 && tally.runFreightDamaged === 1, 'tallies count trucker explosives and integrity below 90 only');
const restarted = afterRun([boom, dented, ['run:start', { mode: 'shift' }, {}]]);
ok(restarted.runExplosiveDelivered === 0 && restarted.runFreightDamaged === 0, 'run:start resets the tallies');
const endToEnd = unlockedAfter([['run:start', { mode: 'shift' }, {}], boom, boom, boom, delivery(), delivery(), shiftEnd({ jobsDone: 5 })]);
ok(endToEnd.join() === SHIFT_IDS.join(), 'tallies from real delivery events unlock all four');

console.log('8) medals and text');
ok(FREIGHT_IDS.every(id => ACH_MEDAL_LOOK[id]), 'every freight id has a medal look');
ok(FREIGHT_IDS.every(id => ['bronze', 'silver', 'gold'].includes(ACH_MEDAL_LOOK[id].metal)), 'freight metals valid');
{
  const isText = value => typeof value === 'string' && value.length > 0;
  for (const lang of ['it', 'en']) {
    ok(FREIGHT_IDS.every(id => isText(STR[lang][`ach.${id}.name`]) && isText(STR[lang][`ach.${id}.desc`])), `freight name and desc in ${lang}`);
    ok(isText(STR[lang]['ach.cat.freight']), `ach.cat.freight in ${lang}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
