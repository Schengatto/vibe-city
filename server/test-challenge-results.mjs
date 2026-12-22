import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const read = file => fs.readFileSync(path.join(jsDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const NOW = Date.UTC(2026, 11, 20, 12);
const context = vm.createContext({ console });
vm.runInContext(`
  var nowForTest = ${NOW};
  Date.now = () => nowForTest;
  var t = (key, params) => (params ? key + ':' + Object.values(params).join(',') : key);
  var storedValues = {};
  var store = { get: (key, fallback) => (key in storedValues ? JSON.parse(storedValues[key]) : fallback), set: (key, value) => { storedValues[key] = JSON.stringify(value); } };
  var runModes = { shift: {} };
  var runConfig = null;
  var shiftEndTitleKey = outcome => 'shift.end.' + outcome;
  var SHIFT_JOB_ICONS = {};
`, context);
for (const file of ['core/game-events.js', 'core/import-validators.js', 'missions/job-score.js', 'challenges/challenge-def.js', 'challenges/challenge-results.js', 'challenges/challenge-run.js', 'runs/run-client.js']) {
  vm.runInContext(read(file), context, { filename: file });
}
const run = source => vm.runInContext(source, context);
const ids = run(`currentChallengeIds(${NOW})`);
const record = (bests, id, score) => { context.__bests = bests; return run(`recordDailyBest(__bests, ${JSON.stringify(id)}, ${score}, 777, ${NOW})`); };

console.log('1) best update');
const first = record({}, ids.daily, 3000);
ok(first.bestBefore === null && first.newBest === true && first.bests[ids.daily].score === 3000 && first.bests[ids.daily].at === 777, 'first run records the best');
const higher = record(first.bests, ids.daily, 4000);
ok(higher.bestBefore === 3000 && higher.newBest === true && higher.bests[ids.daily].score === 4000, 'a higher score replaces the best');
const lower = record(higher.bests, ids.daily, 2000);
ok(lower.bestBefore === 4000 && lower.newBest === false && lower.bests[ids.daily].score === 4000, 'a lower score keeps the best');
const equal = record({ [ids.daily]: { score: 4000, at: 1 } }, ids.daily, 4000);
ok(equal.newBest === false && equal.bests[ids.daily].at === 1, 'an equal score keeps the older best');
ok(record({}, ids.weekly, 0).newBest === false && !(ids.weekly in record({}, ids.weekly, 0).bests), 'a zero score records nothing');

console.log('2) pruning');
const pruned = record({ 'daily:2026-12-13': { score: 5, at: 1 }, 'daily:2026-12-14': { score: 6, at: 1 }, 'weekly:2026-W45': { score: 7, at: 1 }, [ids.weekly]: { score: 8, at: 1 } }, ids.daily, 100);
ok(Object.keys(pruned.bests).sort().join() === [ids.daily, 'daily:2026-12-14', ids.weekly].sort().join(), 'expired ids are pruned and retained ones kept');
ok(Object.keys(record({ 'daily:2026-12-14': { score: 1.5, at: 1 }, bogus: { score: 1, at: 1 } }, ids.daily, 100).bests).join() === ids.daily, 'invalid entries are dropped');
ok(Object.keys(record('corrupt', ids.daily, 100).bests).join() === ids.daily, 'a corrupt stored value reads as no bests');
const expired = record({}, 'daily:2026-12-13', 100);
ok(expired.newBest === false && Object.keys(expired.bests).length === 0, 'a run of an expired challenge records nothing');

console.log('3) medal normalization');
ok(run("challengeMedal('taxi', 11000, 5)") === 'gold', 'a 5 minute daily uses the shift thresholds');
ok(run("challengeMedal('taxi', 12000, 10)") === 'silver' && run("challengeMedal('taxi', 11998, 10)") === 'bronze', 'a 10 minute weekly is normalized to 5 minutes');
ok(run("challengeMedal('patrol', 100, 10)") === null, 'a low score earns no medal');

console.log('4) rank line');
ok(run(`challengeRankLine({ id: '${ids.daily}', rank: 4, total: 37 })`) === 'chal.rankDaily:4,37', 'daily rank reads #N of M');
ok(run(`challengeRankLine({ id: '${ids.weekly}', rank: 1, total: 2 })`) === 'chal.rankWeekly:1,2', 'weekly rank uses the weekly key');
ok(run(`challengeRankLine({ id: '${ids.daily}', rank: null, total: 100 })`) === 'chal.rankDailyBeyond', 'no rank reads 100+');
ok(run(`runBoardRankText([{ id: '${ids.weekly}', rank: null, best: null, improved: false, total: 100 }], 'taxi')`) === 'chal.rankWeeklyBeyond', 'the board status line uses the challenge rank line');
ok(run(`runBoardRankText([{ id: 'shift:taxi:all', rank: 3, improved: false }], 'taxi')`) === 'board.rankAll:3,shift.job.taxi', 'shift boards keep their rank line');

console.log('5) practice and run results');
const dailyConfig = { mode: 'daily', challengeId: ids.daily, job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: ['night'] };
ok(run(`rankedRunRequest(${JSON.stringify({ ...dailyConfig, practice: true })})`) === null, 'practice asks no token');
ok(run(`rankedRunRequest(${JSON.stringify(dailyConfig)})`).challengeId === ids.daily, 'ranked daily asks a token');
const trucker = { mode: 'shift', job: 'trucker', roomCode: 'PSHIFT', mutators: [] };
ok(run(`rankedRunRequest(${JSON.stringify({ ...trucker, practice: true })})`) === null, 'practice shift asks no token');
ok(run(`rankedRunRequest(${JSON.stringify(trucker)})`).job === 'trucker', 'ranked shift asks a token');
const finish = (config, score, outcome) => run(`(() => {
  runConfig = ${JSON.stringify(config)};
  return runModes[runConfig.mode].result({ mode: runConfig.mode, job: 'taxi', score: ${score}, jobsDone: 3, jobsFailed: 0 }, '${outcome}');
})()`);
const practiceResult = finish({ ...dailyConfig, practice: true }, 6500, 'time');
ok(practiceResult.medal === 'silver' && practiceResult.bestBefore === null && practiceResult.newBest === true, 'a complete practice run gets medal and best');
ok(JSON.parse(run("storedValues.dailyBests"))[ids.daily].score === 6500, 'the best is stored in dailyBests');
const quitResult = finish(dailyConfig, 9000, 'quit');
ok(quitResult.medal === null && quitResult.newBest === false && JSON.parse(run("storedValues.dailyBests"))[ids.daily].score === 6500, 'a quit run records nothing');
const weeklyResult = finish({ ...dailyConfig, mode: 'weekly', challengeId: ids.weekly, minutes: 10 }, 12000, 'time');
ok(weeklyResult.medal === 'silver' && weeklyResult.titleKey === 'chal.done.weekly', 'the weekly result normalizes the medal');
const againResult = finish(dailyConfig, 5000, 'time');
ok(againResult.bestBefore === 6500 && againResult.newBest === false, 'a lower rerun keeps the stored best');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
