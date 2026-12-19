import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readSource } from './render-test-kit.mjs';
import runtime from './sim-runtime.js';

const require = createRequire(import.meta.url);
const { JOB_TRAVEL_PX_PER_FRAME, jobLevel, jobTimerFactor, fireHpScale, patientFragility, FRAGILE_PATIENT_LEVEL } = require('../js/missions/job-ladder.js');
const { JOB_RULES } = require('./validators/shift-rules.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const close = (actual, expected) => Math.abs(actual - expected) < 1e-9;

console.log('1) level from completed jobs');
ok([0, 1, 4].every(completed => jobLevel(completed) === completed + 1), 'completed jobs + 1');
ok(jobLevel(undefined) === 1 && jobLevel(-2) === 1 && jobLevel(NaN) === 1, 'missing or negative counts start at level 1');
ok(jobLevel(2.9) === 3, 'fractional counts round down');

console.log('2) timer factor');
ok(jobTimerFactor(1) === 1, 'level 1 keeps the full timer');
ok(close(jobTimerFactor(2), 0.95) && close(jobTimerFactor(5), 0.8), 'each level takes 5% off');
ok(close(jobTimerFactor(8), 0.65) && close(jobTimerFactor(30), 0.65), 'the factor floors at 65% from level 8');

console.log('3) fire size and patient fragility');
ok(fireHpScale(1) === 1 && close(fireHpScale(3), 1.24), 'fire hp grows 12% per level');
ok(close(fireHpScale(9), 1.96), 'level 9 fire has 1.96x hp');
ok(fireHpScale(10) === 2 && fireHpScale(40) === 2, 'fire hp caps at 2x');
ok(FRAGILE_PATIENT_LEVEL === 3 && patientFragility(1) === 0 && patientFragility(2) === 0, 'patients are sturdy before level 3');
ok(patientFragility(3) === 1.5 && patientFragility(5) === 2, 'fragility starts at 1.5 and grows 0.25 per level');
ok(patientFragility(9) === 3 && patientFragility(50) === 3, 'fragility caps at 3');

console.log('4) run validator timers follow the ladder');
for (const job of ['taxi', 'pizza', 'ambulance', 'fire']) {
  const timer = JOB_RULES[job].timer;
  ok(timer(1000, 1, 4) === Math.round(timer(1000, 1, 0) * 0.8), `${job}: the 5th job gets 80% of the level-1 timer`);
  ok(Math.abs(timer(1000, 0.7, 2) - timer(1000, 1, 0) * 0.7 * 0.9) <= 1, `${job}: ladder stacks with the tight-clock scale`);
}

console.log('5) sim helpers');
const context = vm.createContext({
  taxi: { rides: 7 }, pizza: { jobs: 3 }, rescue: { jobs: 0 }, firejob: { jobs: 9 }, trucker: { deliveries: 4 },
  TUNING: { jobTimerScale: 0.7 },
  t: (key, params) => `${key}:${params.level}`,
});
vm.runInContext(readSource('missions/job-ladder.js') + '\n' + readSource('missions/job-ladder-sim.js'), context);
const run = source => vm.runInContext(source, context);
ok(close(run('ladderTimerScale(4)'), 0.7 * 0.8), 'ladderTimerScale multiplies the mutator scale by the ladder factor');
ok(run("jobLevelLine('taxi', 0)") === '', 'no level line at level 1');
ok(run("jobLevelLine('taxi', 1)") === ' · jobs.level:2', 'generic level line from level 2');
ok(run("jobLevelLine('ambulance', 1)") === ' · jobs.level:2' && run("jobLevelLine('ambulance', 2)") === ' · rescue.levelFragile:3',
  'ambulance announces the fragile patient from level 3');
ok(run("jobLevelLine('fire', 1)") === ' · fire.levelBig:2', 'fire announces a bigger fire');
ok(run("jobLevelLineAt('taxi', 3)") === ' · jobs.level:3' && run("jobLevelLineAt('taxi', 1)") === '', 'jobLevelLineAt formats an explicit level');
run('resetJobLadder()');
ok(run('taxi.rides + pizza.jobs + rescue.jobs + firejob.jobs + trucker.deliveries') === 0, 'resetJobLadder zeroes the five job counters');

run('var ambulance = { health: 100 }; admitPatient(ambulance)');
ok(run('rescue.fragility') === 0 && run('rescue.condition') === 100, 'a level-1 patient is not fragile');
run('ambulance.health = 20');
ok(run('patientLost(ambulance)') === false && run('rescue.condition') === 100, 'a sturdy patient ignores crashes');
run('rescue.jobs = 4; ambulance.health = 100; admitPatient(ambulance)');
ok(run('rescue.fragility') === 2, 'level 5 patient has fragility 2');
run('ambulance.health = 80');
ok(run('patientLost(ambulance)') === false && run('rescue.condition') === 60, '20 damage costs 40 condition');
run('ambulance.health = 100');
ok(run('patientLost(ambulance)') === false && run('rescue.condition') === 60, 'repairs do not heal the patient');
run('ambulance.health = 70');
ok(run('patientLost(ambulance)') === true, '30 more damage loses the patient');

console.log('6) wiring');
const LADDER_FILES = ['missions/job-ladder.js', 'missions/job-ladder-sim.js', 'missions/freight-cargo.js', 'missions/missions.js'];
const missionsIndex = runtime.SIM_FILES.indexOf('missions/missions.js');
ok(LADDER_FILES.every((file, offset) => runtime.SIM_FILES[missionsIndex - 3 + offset] === file), 'SIM_FILES loads the ladder right before missions.js');
ok(readSource('sim-worker.js').includes(LADDER_FILES.map(file => `'${file}'`).join(', ')), 'the sim worker loads the ladder right before missions.js');
const indexHtml = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
ok(LADDER_FILES.every(file => indexHtml.includes(`<script src="js/${file}"></script>`)), 'index.html loads the ladder files');
const missions = readSource('missions/missions.js');
ok(!missions.includes('TUNING.jobTimerScale') && (missions.match(/ladderTimerScale\(/g) || []).length === 4, 'all four job timers use ladderTimerScale');
ok(/fireHpScale\(jobLevel\(firejob\.jobs\)\)/.test(missions), 'fire hp scales with the fire level');
ok(/patientLost\(c\)\) \{ cancelRescue\('rescue\.died', 'lost'\)/.test(missions), 'losing the patient fails the job with reason lost');
ok(/resetJobLadder\(\)/.test(readSource('runs/run.js')), 'startRun resets the job ladder');

console.log('7) travel pace follows the faster vehicles');
const OLD_TRAVEL_PX_PER_FRAME = { taxi: 2.5, pizza: 2.6, ambulance: 2.5, patrol: 2.2, fire: 2.2 };
const JOBS_WITH_BASE_FRAMES = { taxi: 240, pizza: 240, ambulance: 240, fire: 960 };
for (const [job, oldPace] of Object.entries(OLD_TRAVEL_PX_PER_FRAME)) {
  ok(Math.abs(JOB_TRAVEL_PX_PER_FRAME[job] - oldPace * 1.3) <= 0.05, `${job}: pace is 1.3x the pre-LIBRE-210 pace`);
}
for (const [job, baseFrames] of Object.entries(JOBS_WITH_BASE_FRAMES)) {
  const expected = Math.round(1800 / JOB_TRAVEL_PX_PER_FRAME[job]) + baseFrames;
  ok(JOB_RULES[job].timer(1800, 1, 0) === expected, `${job}: validator timer uses the shared pace`);
}
ok(JOB_RULES.patrol.timer(1800, 1, 0) === Math.round(1800 / JOB_TRAVEL_PX_PER_FRAME.patrol) + 840, 'patrol: validator timer uses the shared pace');
const clientTimerSources = missions + readSource('missions/patrol-mission.js');
ok(Object.keys(OLD_TRAVEL_PX_PER_FRAME).every(job => clientTimerSources.includes(`JOB_TRAVEL_PX_PER_FRAME.${job})`)),
  'client timers read the shared pace for every job');
ok(!/\/ 2\.[256]\)/.test(clientTimerSources), 'no client timer keeps a hardcoded old pace');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
