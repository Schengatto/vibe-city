import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-patrol-validator-')), 'boards.json');

require('./validators');
const { checkShiftLog, shiftScoreExtras } = require('./validators/shift.js');
shiftScoreExtras.length = 0;
const { validateChallenge } = require('./validators/challenge.js');
const { loadPureScript } = require('./pure-scripts.js');
const { jobScore, SHIFT_RULES_VERSION } = loadPureScript('missions/job-score.js', ['jobScore', 'SHIFT_RULES_VERSION']);
const { challengeById, currentChallengeIds } = loadPureScript('challenges/challenge-def.js', ['challengeById', 'currentChallengeIds']);

const DAY_MS = 86_400_000;
const PATROL_PAY = 45;
const distanceTimer = (distance, timerScale) => Math.round((Math.round(distance / 2.9) + 840) * timerScale);
const getawayTimer = timerScale => Math.round(2700 * timerScale);
const SHIFT_RUN = { job: 'patrol', roomCode: 'PSHIFT', mutators: [] };

function patrolJob(frame, { distance = 1200, timerTotal, late = false, tip }) {
  const travel = late ? timerTotal + 300 : Math.ceil(distance / 10) + 30;
  const timerLeft = late ? 0 : timerTotal - travel;
  const bonus = tip ?? (late ? 0 : 20);
  return {
    events: [['js', frame, 1200, 1300, PATROL_PAY, timerTotal], ['jc', frame + travel, 2200, 1300, PATROL_PAY, bonus, timerLeft, timerTotal, distance]],
    endFrame: frame + travel,
    points: jobScore({ job: 'patrol', pay: PATROL_PAY, tip: bonus, timerLeft, timerTotal }),
  };
}

function patrolLog(jobs, { minutes = 5, mutators = [] } = {}) {
  const events = [];
  let frame = 120, score = 0;
  for (const job of jobs) {
    const built = patrolJob(frame, job);
    events.push(...built.events);
    score += built.points;
    frame = built.endFrame + 200;
  }
  return { v: 1, rules: SHIFT_RULES_VERSION, job: 'patrol', minutes, frames: minutes * 3600, score, mutators, events };
}

const footJobs = (count, timerScale = 1) => Array.from({ length: count }, () => ({ timerTotal: distanceTimer(1200, timerScale) }));
const mixedJobs = timerScale => [
  { timerTotal: distanceTimer(1200, timerScale) },
  { timerTotal: distanceTimer(1500, timerScale), distance: 1500, late: true },
  { timerTotal: getawayTimer(timerScale) },
  { timerTotal: distanceTimer(900, timerScale), distance: 900 },
  { timerTotal: getawayTimer(timerScale), late: true },
];
const verdictOf = (jobs, timerScale = 1) => checkShiftLog(patrolLog(jobs), SHIFT_RUN, { timerScale });

console.log('1) both timer kinds, in time and late');
ok(SHIFT_RULES_VERSION === 4, 'shift rules version is 4');
const mixed = verdictOf(mixedJobs(1));
ok(mixed.ok && mixed.jobs === 5, `in-time and late arrests on the distance timer and the 45 s window are all valid (${mixed.reason || mixed.jobs})`);
const lateOnly = patrolLog([{ timerTotal: distanceTimer(1200, 1), late: true }]);
ok(lateOnly.score === Math.round((100 + 90) * 0.5) && checkShiftLog(lateOnly, SHIFT_RUN).ok, `a late arrest scores the base ${lateOnly.score}`);
const tight = verdictOf(mixedJobs(0.7), 0.7);
ok(tight.ok && tight.jobs === 5, `tightClock scales both timers (window ${getawayTimer(0.7)})`);

console.log('2) wrong bonus or timer');
const failure = (jobs, timerScale = 1) => verdictOf(jobs, timerScale).reason;
const atGetawayLevel = (job, timerScale = 1) => [...footJobs(2, timerScale), job];
ok(failure(atGetawayLevel({ timerTotal: getawayTimer(1), late: true, tip: 20 })) === 'formula', 'a late arrest claiming the bonus is rejected');
ok(failure([{ timerTotal: distanceTimer(1200, 1), tip: 0 }]) === 'formula', 'an in-time arrest without the bonus is rejected');
ok(failure([{ timerTotal: 2000 }]) === 'formula', 'a timerTotal matching neither timer is rejected');
ok(failure(atGetawayLevel({ timerTotal: getawayTimer(1) }, 0.7), 0.7) === 'formula', 'an unscaled 45 s window under tightClock is rejected');
ok(failure(atGetawayLevel({ timerTotal: getawayTimer(1) + 2 })) === undefined && failure(atGetawayLevel({ timerTotal: getawayTimer(1) + 3 })) === 'formula', 'the window keeps the 2-frame tolerance');

console.log('3) timer kind bound to the ladder level');
ok(failure([{ timerTotal: getawayTimer(1) }]) === 'formula', 'the 45 s window on the first, on-foot job is rejected');
ok(failure([...footJobs(3), { timerTotal: getawayTimer(1) }]) === 'formula', 'the 45 s window on the fourth, on-foot job is rejected');
ok(failure(atGetawayLevel({ timerTotal: getawayTimer(1) })) === undefined, 'the 45 s window on the third job, the first getaway car, is accepted');
ok(failure(atGetawayLevel({ timerTotal: distanceTimer(1200, 1) })) === 'formula', 'the distance timer on the getaway-car job is rejected');
ok(failure([...footJobs(4), { timerTotal: distanceTimer(1200, 1) }]) === 'formula', 'the distance timer on the fifth job, an armed getaway, is rejected');

console.log('4) daily challenge path');
let daily = null;
for (let index = 0; index < 400 && !daily; index++) {
  const def = challengeById(currentChallengeIds(Date.UTC(2026, 11, 1, 12) + index * DAY_MS).daily);
  if (def && def.job === 'patrol' && def.mutators.includes('tightClock')) daily = JSON.parse(JSON.stringify(def));
}
ok(!!daily, `a daily patrol challenge exists (${daily && daily.id})`);
if (daily) {
  const timerScale = daily.mutators.includes('tightClock') ? 0.7 : 1;
  const startedAt = daily.endsAt - 3 * 3_600_000;
  const run = { mode: daily.kind, job: daily.job, roomCode: daily.roomCode, challengeId: daily.id, race: null, mutators: [...daily.mutators], startedAt, nonce: 'nonce' };
  const submit = log => validateChallenge({ run, log, now: startedAt + daily.minutes * 60_000 + 5000 });
  const log = patrolLog(mixedJobs(timerScale), { minutes: daily.minutes, mutators: [...daily.mutators] });
  const verdict = submit(log);
  ok(verdict.ok && verdict.value === log.score && verdict.meta.jobs === 5, `daily patrol accepts late and in-time arrests on both timers (${verdict.reason || verdict.value})`);
  const daylog = jobs => patrolLog(jobs, { minutes: daily.minutes, mutators: [...daily.mutators] });
  const greedy = daylog(atGetawayLevel({ timerTotal: getawayTimer(timerScale), late: true, tip: 20 }, timerScale));
  ok(submit(greedy).reason === 'formula', 'daily patrol rejects a late bonus');
  ok(getawayTimer(timerScale) === 1890, `the tightClock daily window is 1890 frames (${getawayTimer(timerScale)})`);
  ok(submit(daylog([{ timerTotal: 1890 }])).reason === 'formula', 'daily patrol rejects the 1890 window on the first, on-foot job');
  ok(submit(daylog(atGetawayLevel({ timerTotal: 1890 }, timerScale))).ok, 'daily patrol accepts the 1890 window on the getaway-car job');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
