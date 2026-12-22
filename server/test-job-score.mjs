import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const modulePath = path.resolve(here, '..', 'js', 'missions/job-score.js');
const require = createRequire(import.meta.url);
const scoring = require(modulePath);
const { jobScore, shiftMedal, MEDAL_THRESHOLDS, JOB_BASE_POINTS, SHIFT_MINUTES, SHIFT_RULES_VERSION } = scoring;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('1) constants');
ok(JOB_BASE_POINTS === 100 && SHIFT_MINUTES === 5 && SHIFT_RULES_VERSION === 4, 'base points, shift minutes and rules version 4');

console.log('2) jobScore');
const taxi = { job: 'taxi', pay: 50, tip: 25, timerLeft: 40, timerTotal: 100 };
ok(jobScore(taxi) === 203, `taxi pay 50 tip 25 at 40% -> 203 (${jobScore(taxi)})`);
ok(jobScore({ ...taxi, timerLeft: 400 }) === Math.round(225 * 1.5), 'efficiency above 1 clamps to 1.5x');
ok(jobScore({ ...taxi, timerLeft: -30 }) === Math.round(225 * 0.5), 'negative timerLeft clamps to 0.5x');
ok(jobScore({ ...taxi, timerTotal: 0 }) === Math.round(225 * 0.5), 'timerTotal 0 gives 0.5x');
const latePatrol = { job: 'patrol', pay: 45, tip: 0, timerLeft: 0, timerTotal: 2700 };
ok(jobScore(latePatrol) === Math.round((100 + 90) * 0.5), `late patrol (timer expired, no bonus) scores the base ${jobScore(latePatrol)}`);
ok(jobScore({ ...latePatrol, tip: 20, timerLeft: 1350 }) === Math.round((100 + 90 + 20) * 1), 'patrol inside the bonus window keeps the efficiency and the tip');
ok(jobScore({ ...taxi, timerTotal: -5 }) === Math.round(225 * 0.5), 'negative timerTotal gives 0.5x');
ok(jobScore({ ...taxi, job: 'bus' }) === 0, 'unknown job -> 0');
ok(jobScore({ ...taxi, job: 'constructor' }) === 0, 'inherited property name is not a job');
ok(jobScore({ ...taxi, pay: NaN }) === 0, 'NaN pay -> 0');
ok(jobScore({ ...taxi, tip: Infinity }) === 0, 'infinite tip -> 0');
ok(jobScore({ ...taxi, timerLeft: undefined }) === 0, 'missing timerLeft -> 0');
ok(jobScore({ ...taxi, pay: -500, tip: 0 }) === 0, 'never negative');
ok(jobScore() === 0 && jobScore({}) === 0, 'missing input -> 0');
ok(Number.isInteger(jobScore({ ...taxi, pay: 33, tip: 7, timerLeft: 13, timerTotal: 29 })), 'result is an integer');
for (const job of Object.keys(MEDAL_THRESHOLDS).filter(job => job !== 'trucker')) ok(jobScore({ ...taxi, job }) === 203, `${job} is scored with the same formula`);

console.log('3) scaled timer keeps the same score');
const scaledScores = [1, 2, 3.5, 10].map(scale => jobScore({ ...taxi, timerLeft: 40 * scale, timerTotal: 100 * scale }));
ok(scaledScores.every(score => score === 203), `same timerLeft/timerTotal ratio -> same score (${scaledScores.join(',')})`);

console.log('4) shiftMedal');
const medalCases = [
  ['taxi', 0, null], ['taxi', 2499, null], ['taxi', 2500, 'bronze'], ['taxi', 5999, 'bronze'], ['taxi', 6000, 'silver'],
  ['taxi', 10999, 'silver'], ['taxi', 11000, 'gold'], ['taxi', 99999, 'gold'],
  ['pizza', 2500, 'bronze'], ['ambulance', 11000, 'gold'],
  ['patrol', 1999, null], ['patrol', 2000, 'bronze'], ['patrol', 4500, 'silver'], ['patrol', 7999, 'silver'], ['patrol', 8000, 'gold'],
  ['fire', 2000, 'bronze'], ['fire', 8000, 'gold'], ['bus', 99999, null],
  ['trucker', 999, null], ['trucker', 1000, 'bronze'], ['trucker', 2199, 'bronze'], ['trucker', 2200, 'silver'],
  ['trucker', 3799, 'silver'], ['trucker', 3800, 'gold'],
];
for (const [job, score, expected] of medalCases) ok(shiftMedal(job, score) === expected, `${job} ${score} -> ${expected}`);

console.log('5) thresholds');
const RULES_2_THRESHOLDS = {
  taxi: { bronze: 2500, silver: 6000, gold: 11000 },
  pizza: { bronze: 2500, silver: 6000, gold: 11000 },
  ambulance: { bronze: 2500, silver: 6000, gold: 11000 },
  patrol: { bronze: 2000, silver: 4500, gold: 8000 },
  fire: { bronze: 2000, silver: 4500, gold: 8000 },
};
const { trucker: truckerThresholds, ...fiveJobThresholds } = MEDAL_THRESHOLDS;
ok(JSON.stringify(fiveJobThresholds) === JSON.stringify(RULES_2_THRESHOLDS), 'rules-2 threshold table is unchanged for the five original jobs');
ok(JSON.stringify(truckerThresholds) === JSON.stringify({ bronze: 1000, silver: 2200, gold: 3800 }), 'trucker thresholds');
for (const [job, levels] of Object.entries(MEDAL_THRESHOLDS))
  ok(levels.bronze < levels.silver && levels.silver < levels.gold, `${job} thresholds strictly increasing`);
ok(Object.keys(MEDAL_THRESHOLDS).join(',') === 'taxi,pizza,ambulance,patrol,fire,trucker', 'the six jobs are covered');

console.log('5b) trucker score');
const { truckerJobScore } = scoring;
const truckerRun = { gross: 50, tip: 10, timerLeft: 40, timerTotal: 100, integrity: 80 };
ok(truckerJobScore(truckerRun) === 151, `gross 50 tip 10 at 40% timer, 80% integrity -> 151 (${truckerJobScore(truckerRun)})`);
ok(jobScore({ job: 'trucker', ...truckerRun }) === 151, 'jobScore routes trucker to truckerJobScore');
ok(truckerJobScore({ ...truckerRun, integrity: 100 }) === 189, 'full integrity keeps the whole score');
ok(truckerJobScore({ ...truckerRun, integrity: 0 }) === 0 && truckerJobScore({ ...truckerRun, integrity: -20 }) === 0, 'zero or negative integrity scores 0');
ok(truckerJobScore({ ...truckerRun, integrity: 250 }) === 189, 'integrity above 100 clamps to 100');
ok(truckerJobScore({ ...truckerRun, timerLeft: 400 }) === Math.round(210 * 1.5 * 0.8), 'efficiency clamps to 1.5x');
ok(truckerJobScore({ ...truckerRun, timerTotal: 0 }) === Math.round(210 * 0.5 * 0.8), 'timerTotal 0 gives 0.5x');
ok(truckerJobScore({ ...truckerRun, gross: NaN }) === 0 && truckerJobScore({ ...truckerRun, integrity: undefined }) === 0, 'non-finite input scores 0');
ok(truckerJobScore() === 0 && jobScore({ job: 'trucker' }) === 0, 'missing input scores 0');
ok(jobScore({ job: 'trucker', pay: 50, tip: 10, timerLeft: 40, timerTotal: 100 }) === 0, 'trucker needs gross and integrity, not pay');
ok(Number.isInteger(truckerJobScore({ gross: 33, tip: 7, timerLeft: 13, timerTotal: 29, integrity: 71 })), 'result is an integer');

console.log('6) loads in a bare vm context');
const bareContext = vm.createContext({});
vm.runInContext(fs.readFileSync(modulePath, 'utf8'), bareContext);
ok(vm.runInContext('jobScore({ job: "taxi", pay: 50, tip: 25, timerLeft: 40, timerTotal: 100 })', bareContext) === 203, 'jobScore works in vm.createContext({})');
ok(vm.runInContext('shiftMedal("patrol", 4500)', bareContext) === 'silver', 'shiftMedal works in vm.createContext({})');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
