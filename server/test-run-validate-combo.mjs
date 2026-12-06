import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-combo-validator-')), 'boards.json');

const { validateRun } = require('./run-validate.js');
require('./validators');
const { shiftScoreExtras } = require('./validators/shift.js');
const { shiftComboBonus } = require('./validators/shift-combo.js');
const { validateChallenge, currentChallenge } = require('./validators/challenge.js');
const { PURE_FILES, loadPureScript } = require('./pure-scripts.js');
const { jobScore, SHIFT_MINUTES } = loadPureScript('missions/job-score.js', ['jobScore', 'SHIFT_MINUTES']);

const EXPECTED_COMBO_STEPS = [0, 2, 4, 7, 11];
const TAXI_DISTANCE = 1000;
const TAXI_PAY = 15 + Math.round(TAXI_DISTANCE * 0.022 / 5) * 5;
const TAXI_TIMER = Math.round(TAXI_DISTANCE / 3.5) + 240;
const taxiTimer = completed => Math.round(TAXI_TIMER * Math.max(0.65, 1 - 0.05 * completed));
const STARTED_AT = Date.UTC(2026, 10, 25, 12);
const NOW = STARTED_AT + SHIFT_MINUTES * 60_000 + 5000;

const expectedMultiplier = streak => EXPECTED_COMBO_STEPS.filter(step => step <= streak).length;
const clientPoints = (completion, multiplier) => Math.round(jobScore(completion) * multiplier);

function addJob(fixture, { late = false } = {}) {
  const timerTotal = taxiTimer(fixture.applied.length);
  const travelFrames = late ? timerTotal + 60 : Math.ceil(TAXI_DISTANCE / 6);
  const timerLeft = Math.max(0, timerTotal - travelFrames);
  const tip = timerLeft > 0 ? Math.ceil(TAXI_PAY * 0.5 / 5) * 5 : 0;
  const start = fixture.frame, end = start + travelFrames;
  fixture.events.push(['jp', start, 1200, 1300], ['js', start, 1200, 1300, TAXI_PAY, timerTotal],
    ['jc', end, 2200, 1300, TAXI_PAY, tip, timerLeft, timerTotal, TAXI_DISTANCE]);
  const applied = expectedMultiplier(fixture.streak);
  fixture.applied.push(applied);
  fixture.score += clientPoints({ job: 'taxi', pay: TAXI_PAY, tip, timerLeft, timerTotal }, applied);
  fixture.frame = end + 100;
  if (late) return;
  fixture.streak++;
  const reached = expectedMultiplier(fixture.streak);
  if (reached > applied) fixture.events.push(['cc', end, reached, fixture.streak]);
}

function addBreak(fixture, sourceTuples, reason) {
  const frame = fixture.frame;
  fixture.events.push(...sourceTuples.map(([type, ...values]) => [type, frame, ...values]));
  if (reason && fixture.streak > 0) fixture.events.push(['cb', frame, reason, expectedMultiplier(fixture.streak)]);
  if (reason) fixture.streak = 0;
  fixture.frame = frame + 60;
}

const STEPS = {
  job: fixture => addJob(fixture),
  late: fixture => addJob(fixture, { late: true }),
  crash: fixture => addBreak(fixture, [['vd', 8]], 'crash'),
  bump: fixture => addBreak(fixture, [['vd', 7]], null),
  fail: fixture => addBreak(fixture, [['js', 1200, 1300, TAXI_PAY, TAXI_TIMER], ['jf', 'abandon']], 'fail'),
  down: fixture => addBreak(fixture, [['pd', 'dead']], 'down'),
  downAndFail: fixture => addBreak(fixture, [['js', 1200, 1300, TAXI_PAY, TAXI_TIMER], ['pd', 'busted'], ['jf', 'down']], 'down'),
  wanted: fixture => addBreak(fixture, [], 'wanted'),
};

function comboLog(steps, { minutes = SHIFT_MINUTES, mutators = [] } = {}) {
  const fixture = { events: [], score: 0, frame: 120, streak: 0, applied: [] };
  for (const step of steps) STEPS[step](fixture);
  const log = { v: 1, rules: 4, job: 'taxi', minutes, frames: minutes * 3600, score: fixture.score, mutators, events: fixture.events };
  return { log, applied: fixture.applied };
}

const jobs = count => Array.from({ length: count }, () => 'job');
const runFor = () => ({ mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', mutators: [], startedAt: STARTED_AT, nonce: 'nonce' });
const verdictOf = log => validateRun({ run: runFor(), log, name: 'FEDE', now: NOW });
const reasonOf = log => verdictOf(log).reason;
const mutated = (log, change) => { const copy = structuredClone(log); change(copy); return copy; };
const comboTuples = log => log.events.filter(([type]) => type === 'cc' || type === 'cb');
const plainScore = log => log.events.filter(([type]) => type === 'jc').reduce((sum, [, , , , pay, tip, timerLeft, timerTotal]) =>
  sum + jobScore({ job: log.job, pay, tip, timerLeft, timerTotal }), 0);

console.log('# wiring');
{
  ok(PURE_FILES.includes('runs/combo.js'), 'combo.js is staged as a pure file');
  ok(shiftScoreExtras.includes(shiftComboBonus), 'shift-combo.js registers its recompute in shiftScoreExtras');
}

console.log('# clean run accepted');
{
  const { log, applied } = comboLog(jobs(12));
  const verdict = verdictOf(log);
  ok(applied.join() === '1,1,2,2,3,3,3,4,4,4,4,5', `applied multipliers follow the steps (${applied.join()})`);
  ok(comboTuples(log).map(tuple => tuple[2]).join() === '2,3,4,5', 'one cc per step up, up to x5');
  ok(verdict.ok && verdict.value === log.score && log.score > plainScore(log), `12 clean jobs accepted with the combo score ${verdict.value}`);
  ok(verdict.meta && verdict.meta.jobs === 12, 'meta.jobs counts every completion');
  const { log: short } = comboLog(jobs(2));
  ok(verdictOf(short).value === plainScore(short), 'a run that never leaves x1 scores the plain sum');
}

console.log('# per-job rounding matches the client');
{
  const { log, applied } = comboLog([...jobs(5), 'late', ...jobs(2)]);
  const completions = log.events.filter(([type]) => type === 'jc');
  const clientScore = completions.reduce((sum, [, , , , pay, tip, timerLeft, timerTotal], index) =>
    sum + clientPoints({ job: 'taxi', pay, tip, timerLeft, timerTotal }, applied[index]), 0);
  ok(verdictOf(log).value === clientScore, 'value = sum of Math.round(jobScore x applied) per job');
  ok(applied.join() === '1,1,2,2,3,3,3,3', 'a late job scores at the current multiplier without a step');
}

console.log('# breaks');
{
  for (const kind of ['crash', 'fail', 'down', 'wanted', 'downAndFail']) {
    const { log } = comboLog([...jobs(4), kind, ...jobs(3)]);
    const breaks = comboTuples(log).filter(([type]) => type === 'cb');
    ok(breaks.length === 1 && verdictOf(log).value === log.score, `${kind}: one break, score accepted`);
  }
  const { log: bumped } = comboLog([...jobs(4), 'bump', ...jobs(3)]);
  ok(verdictOf(bumped).value === bumped.score && !comboTuples(bumped).some(([type]) => type === 'cb'), 'damage 7 never breaks');
  const { log: early } = comboLog(['crash', ...jobs(3)]);
  ok(verdictOf(early).value === early.score && !comboTuples(early).some(([type]) => type === 'cb'), 'a break at streak 0 logs no cb');
}

console.log('# forged combo rejected');
{
  const { log } = comboLog(jobs(8));
  const ccIndex = log.events.findIndex(([type]) => type === 'cc');
  ok(reasonOf(mutated(log, copy => { copy.score += 1; })) === 'combo_mismatch', 'score off by one -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events[ccIndex][2] = 3; })) === 'combo_mismatch', 'forged cc multiplier -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events[ccIndex][3] += 1; })) === 'combo_mismatch', 'forged cc streak -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events.splice(ccIndex, 1); })) === 'combo_mismatch', 'missing cc -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events.splice(ccIndex + 1, 0, ['cc', copy.events[ccIndex][1], 3, 2]); })) === 'combo_mismatch',
    'extra combo:change -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.score = plainScore(log) * 2; })) === 'combo_mismatch', 'forged x2 on every job -> combo_mismatch');
}

console.log('# break sources must match');
{
  const { log } = comboLog([...jobs(4), 'crash', ...jobs(3)]);
  const damageIndex = log.events.findIndex(([type]) => type === 'vd');
  const breakIndex = log.events.findIndex(([type]) => type === 'cb');
  ok(reasonOf(mutated(log, copy => { copy.events.splice(damageIndex, 1); })) === 'combo_mismatch', 'cb without its vd -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events.splice(breakIndex, 1); })) === 'combo_mismatch', 'vd 8 without its cb -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events[breakIndex][3] = 2; })) === 'combo_mismatch', 'cb with the wrong lost multiplier -> combo_mismatch');
  ok(reasonOf(mutated(log, copy => { copy.events[breakIndex][2] = 'down'; })) === 'combo_mismatch', 'cb with the wrong reason -> combo_mismatch');
  const { log: clean } = comboLog(jobs(4));
  ok(reasonOf(mutated(clean, copy => { copy.events.push(['cb', copy.events.at(-1)[1] + 10, 'wanted', 2]); })) === 'combo_mismatch',
    'wanted cb with a forged multiplier -> combo_mismatch');
}

console.log('# multiplier cap');
{
  const { log } = comboLog(jobs(12));
  ok(Number.isNaN(shiftComboBonus([{ type: 'cc', frame: 10, multiplier: 6, streak: 0 }], 'taxi')), 'cc above COMBO_MAX -> NaN before the replay');
  ok(reasonOf(mutated(log, copy => { copy.events.findLast(([type]) => type === 'cc')[2] = 6; })) === 'combo_mismatch',
    'x6 step -> combo_mismatch');
}

console.log('# rules version');
{
  const { log } = comboLog(jobs(4));
  ok(reasonOf({ ...log, rules: 1 }) === 'rules_version', 'rules-1 log -> rules_version');
}

console.log('# daily challenge log');
{
  const startedAt = Date.UTC(2026, 11, 3, 12);
  const def = currentChallenge('daily', startedAt);
  const { log } = comboLog([...jobs(5), 'crash', ...jobs(4)], { minutes: def.minutes, mutators: [...def.mutators] });
  const run = { mode: 'daily', job: def.job, roomCode: def.roomCode, challengeId: def.id, race: null, mutators: [...def.mutators], startedAt, nonce: 'nonce' };
  const verdict = validateChallenge({ run, log, now: startedAt + def.minutes * 60_000 + 5000 });
  ok(def.job === 'taxi' && verdict.ok && verdict.value === log.score && log.score > plainScore(log), `daily ${def.id} accepted with the combo score`);
  const forged = validateChallenge({ run, log: { ...log, score: plainScore(log) * 3 }, now: startedAt + def.minutes * 60_000 + 5000 });
  ok(forged.reason === 'combo_mismatch', 'daily with a forged multiplier -> combo_mismatch');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
