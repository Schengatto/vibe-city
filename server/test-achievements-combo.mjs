import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { ACH_CATALOGUE, achInitial, achSessionInitial, achEvaluate } = require(path.resolve(here, '..', 'js', 'achievements', 'achievements.js'));

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const NOW = 1700000000000;
const runEvents = events => {
  let progress = achInitial();
  let session = achSessionInitial();
  const unlocked = [];
  for (const [type, payload] of events) {
    const result = achEvaluate(progress, session, type, payload, {}, NOW);
    progress = result.progress;
    session = result.session;
    unlocked.push(...result.unlocked);
  }
  return { progress, session, unlocked };
};
const unlocks = (events, id) => runEvents(events).unlocked.includes(id);
const change = multiplier => ['combo:change', { multiplier, streak: multiplier * 2 }];
const comboBreak = ['combo:break', { reason: 'fail', multiplier: 3 }];
const shiftEnd = (changes = {}) => ['run:end', { mode: 'shift', job: 'taxi', score: 900, medal: 'gold', complete: true, newBest: false, bestBefore: 0, jobsDone: 8, jobsFailed: 0, ...changes }];
const runStart = ['run:start', { mode: 'shift', job: 'taxi' }];

console.log('1) catalogue rows');
const comboRows = ACH_CATALOGUE.filter(row => row.cat === 'combo');
ok(comboRows.map(row => row.id).join() === 'comboX3,comboX5,comboShift', 'combo rows are comboX3, comboX5, comboShift');
ok(comboRows.every(row => row.kind === 'flag' && row.goal === 1), 'combo rows are flags with goal 1');

console.log('2) comboX3');
ok(unlocks([change(3)], 'comboX3'), 'x3 unlocks comboX3');
ok(unlocks([change(4)], 'comboX3'), 'x4 unlocks comboX3');
ok(!unlocks([change(2)], 'comboX3'), 'x2 does not unlock comboX3');
ok(!unlocks([change(1), change(2)], 'comboX3'), 'x1 then x2 does not unlock comboX3');

console.log('3) comboX5');
ok(unlocks([change(5)], 'comboX5'), 'x5 unlocks comboX5');
ok(!unlocks([change(4)], 'comboX5'), 'x4 does not unlock comboX5');
const maxed = runEvents([change(5)]);
ok(maxed.unlocked.includes('comboX3') && maxed.unlocked.includes('comboX5'), 'x5 unlocks comboX3 and comboX5 together');
ok(runEvents([change(3), change(3)]).unlocked.filter(id => id === 'comboX3').length === 1, 'comboX3 unlocks once');

console.log('4) comboShift');
ok(unlocks([runStart, change(3), shiftEnd()], 'comboShift'), 'complete shift of 8 jobs without a break unlocks comboShift');
ok(unlocks([runStart, shiftEnd({ jobsDone: 12 })], 'comboShift'), 'complete shift of 12 jobs without a break unlocks comboShift');
ok(!unlocks([runStart, change(2), comboBreak, shiftEnd()], 'comboShift'), 'a combo break blocks comboShift');
ok(!unlocks([runStart, shiftEnd({ jobsDone: 7 })], 'comboShift'), '7 jobs do not unlock comboShift');
ok(!unlocks([runStart, shiftEnd({ complete: false })], 'comboShift'), 'an incomplete shift does not unlock comboShift');
ok(!unlocks([runStart, shiftEnd({ mode: 'daily' })], 'comboShift'), 'a daily run does not unlock comboShift');

console.log('5) session transitions');
const broken = runEvents([runStart, comboBreak, comboBreak]);
ok(broken.session.runComboBreaks === 2, 'each combo:break increments runComboBreaks');
const restarted = runEvents([runStart, comboBreak, runStart]);
ok(restarted.session.runComboBreaks === 0, 'run:start resets runComboBreaks');
ok(unlocks([runStart, comboBreak, runStart, shiftEnd()], 'comboShift'), 'a break in a previous run does not block comboShift');
const initial = achSessionInitial();
ok(achEvaluate(achInitial(), initial, 'combo:change', { multiplier: 2, streak: 2 }, {}, NOW).session === initial, 'combo:change keeps the session reference');

console.log('6) load order');
const html = fs.readFileSync(path.resolve(here, '..', 'index.html'), 'utf8');
const rulesAt = html.indexOf('<script src="js/achievements/achievements-rules.js"></script>');
ok(rulesAt >= 0 && rulesAt < html.indexOf('<script src="js/achievements/achievements.js"></script>'), 'index.html loads achievements-rules.js before achievements.js');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
