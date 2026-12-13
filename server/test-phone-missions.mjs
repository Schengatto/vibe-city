import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const context = vm.createContext({});
for (const file of ['challenge-def.js', 'phone-missions-def.js', 'phone-progress.js']) {
  const source = fs.readFileSync(path.resolve(here, '..', 'js', 'challenges', file), 'utf8');
  vm.runInContext(source, context, { filename: file });
}
const phone = vm.runInContext(`({
  CHALLENGE_JOB_IDS, PHONE_MISSIONS_PER_DAY, PHONE_MISSION_MINUTES,
  phoneDayId, phoneMissionsFor, emptyPhoneProgress, phoneProgressForDay,
  nextOfferedMission, markPhoneDeclined, markPhoneDone, phoneMissionsLeft,
})`, context);
const {
  CHALLENGE_JOB_IDS, PHONE_MISSIONS_PER_DAY, PHONE_MISSION_MINUTES,
  phoneDayId, phoneMissionsFor, emptyPhoneProgress, phoneProgressForDay,
  nextOfferedMission, markPhoneDeclined, markPhoneDone, phoneMissionsLeft,
} = phone;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const plain = value => JSON.parse(JSON.stringify(value));
const DAY_MS = 86400000;

const GOLDEN_MISSIONS = [
  ['2026-12-14', [['fire', 'tightClock'], ['patrol', 'glassCars'], ['pizza', 'glassCars']]],
  ['2026-12-15', [['ambulance', 'crowds'], ['patrol', 'crowds'], ['fire', 'glassCars']]],
  ['2026-12-16', [['taxi', 'crowds'], ['fire', 'traffic2x'], ['pizza', 'tightClock']]],
  ['2026-12-17', [['fire', 'traffic2x'], ['pizza', 'glassCars'], ['taxi', 'tightClock']]],
  ['2026-12-18', [['pizza', 'glassCars'], ['taxi', 'crowds'], ['ambulance', 'tightClock']]],
  ['2026-12-19', [['ambulance', 'glassCars'], ['fire', 'crowds'], ['patrol', 'tightClock']]],
  ['2026-12-20', [['patrol', 'crowds'], ['pizza', 'glassCars'], ['taxi', 'traffic2x']]],
];

const dec14 = Date.UTC(2026, 11, 14);
const missions = phoneMissionsFor(dec14);
ok(PHONE_MISSIONS_PER_DAY === 3 && PHONE_MISSION_MINUTES === 5, 'constants are 3 missions of 5 minutes');
ok(missions.length === 3, 'three missions per day');
ok(missions.every((mission, index) => mission.id === `call:2026-12-14:${index}` && mission.index === index && mission.day === '2026-12-14'), 'ids call:<day>:<index>');
ok(new Set(missions.map(mission => mission.job)).size === 3 && missions.every(mission => CHALLENGE_JOB_IDS.includes(mission.job)), 'three distinct known jobs');
ok(missions.every(mission => mission.minutes === 5 && mission.mutators.length === 1), 'five minutes and one mutator each');
ok(missions.every(mission => mission.mutators[0] !== 'night'), 'night mutator excluded');
ok(JSON.stringify(plain(phoneMissionsFor(dec14))) === JSON.stringify(plain(missions)), 'same input gives same missions');
ok(phoneMissionsFor(Date.UTC(2026, 11, 14, 23, 59, 59))[0].day === '2026-12-14', '23:59:59 UTC belongs to its day');
ok(phoneMissionsFor(Date.UTC(2026, 11, 15, 0, 0, 0))[0].day === '2026-12-15', '00:00:00 UTC next day changes the day');
ok(phoneDayId(new Date(dec14)) === '2026-12-14' && phoneDayId(dec14) === '2026-12-14', 'phoneDayId accepts ms and Date');

GOLDEN_MISSIONS.forEach(([day, expected], offset) => {
  const actual = phoneMissionsFor(dec14 + offset * DAY_MS).map(mission => [mission.job, mission.mutators[0]]);
  ok(JSON.stringify(actual) === JSON.stringify(expected), `golden missions ${day}`);
});

const fresh = emptyPhoneProgress('2026-12-14');
ok(JSON.stringify(plain(fresh)) === JSON.stringify({ day: '2026-12-14', done: [], declined: [], bests: {} }), 'empty progress shape');
ok(nextOfferedMission(missions, fresh).index === 0, 'nothing done offers index 0');
const declinedFirst = markPhoneDeclined(fresh, 0);
ok(nextOfferedMission(missions, declinedFirst).index === 1, 'after declining 0 offers 1');
ok(fresh.declined.length === 0, 'markPhoneDeclined does not mutate');
const declinedTwo = markPhoneDeclined(declinedFirst, 1);
ok(nextOfferedMission(missions, declinedTwo).index === 2, 'after declining 0 and 1 offers 2');
const declinedAll = markPhoneDeclined(declinedTwo, 2);
ok(nextOfferedMission(missions, declinedAll).index === 0, 'all declined offers first declined not done');
ok(markPhoneDeclined(declinedAll, 2).declined.length === 3, 'declining twice keeps one entry');
const doneZero = markPhoneDone(declinedAll, 0, 50).progress;
ok(nextOfferedMission(missions, doneZero).index === 1, 'all declined with 0 done offers 1');
const allDone = [0, 1, 2].reduce((progress, index) => markPhoneDone(progress, index, 10).progress, fresh);
ok(nextOfferedMission(missions, allDone) === null, 'all done offers nothing');
ok(phoneMissionsLeft(missions, fresh) === 3 && phoneMissionsLeft(missions, doneZero) === 2 && phoneMissionsLeft(missions, allDone) === 0, 'missions left count');

const otherDay = phoneProgressForDay({ day: '2026-12-13', done: [0] }, '2026-12-14');
ok(JSON.stringify(plain(otherDay)) === JSON.stringify(plain(fresh)), 'progress of another day resets');
ok([null, undefined, 'x', 42, { done: 'a' }, { day: '2026-12-14', done: 'a', declined: [] }].every(bad => JSON.stringify(plain(phoneProgressForDay(bad, '2026-12-14'))) === JSON.stringify(plain(fresh))), 'malformed progress resets');
const kept = phoneProgressForDay({ day: '2026-12-14', done: [1], declined: [0], bests: { 1: 99 } }, '2026-12-14');
ok(kept.done[0] === 1 && kept.declined[0] === 0 && kept.bests[1] === 99, 'valid progress of the same day is kept');

const first = markPhoneDone(fresh, 1, 120);
ok(first.newBest === true && first.bestBefore === null && first.progress.bests[1] === 120, 'first completion is a new best');
const second = markPhoneDone(first.progress, 1, 90);
ok(second.newBest === false && second.bestBefore === 120 && second.progress.bests[1] === 120, 'lower score keeps best 120');
ok(second.progress.done.filter(index => index === 1).length === 1, 'done holds index once');
const third = markPhoneDone(second.progress, 1, 130);
ok(third.newBest === true && third.bestBefore === 120 && third.progress.bests[1] === 130, 'higher score replaces best');
ok(fresh.done.length === 0 && Object.keys(fresh.bests).length === 0, 'markPhoneDone does not mutate');
const zero = markPhoneDone(fresh, 2, 0);
ok(zero.newBest === false && zero.bestBefore === null && zero.progress.done.includes(2) && zero.progress.bests[2] === undefined, 'a 0-point result is done but never a new best');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
