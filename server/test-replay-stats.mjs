import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { summarize, formatReport } from './tools/replay-report.mjs';

const require = createRequire(import.meta.url);
const { createReplayModeReader, readReplayMode, REPLAY_MODES } = require('./replay-mode.js');
const stats = require('./replay-stats.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-stats-'));
const inWork = name => path.join(workDir, name);
const quarantinedContents = file => fs.readdirSync(path.dirname(file))
  .filter(name => name.startsWith(`${path.basename(file)}.bad-`))
  .map(name => fs.readFileSync(path.join(path.dirname(file), name), 'utf8'));
const DAY_MS = 86400000;
const NOON = Date.UTC(2026, 11, 20, 12, 0, 0);

console.log('1) mode file');
{
  const modeFile = inWork('mode-a');
  const write = (content, seconds) => { fs.writeFileSync(modeFile, content); fs.utimesSync(modeFile, seconds, seconds); };
  let environment;
  const reader = createReplayModeReader({ file: modeFile, environmentMode: () => environment });
  ok(JSON.stringify(REPLAY_MODES) === '["off","shadow","enforce"]', 'the three modes');
  environment = undefined;
  ok(reader() === 'off', 'file missing and no environment: off');
  environment = 'shadow';
  ok(reader() === 'shadow', 'file missing: the environment mode');
  environment = 'bogus';
  ok(reader() === 'off', 'file missing and invalid environment: off');
  environment = 'shadow';
  write('enforce\n', 1000);
  ok(reader() === 'enforce', 'the file wins over the environment, content trimmed');
  write('  off  ', 2000);
  ok(reader() === 'off', 'changed mtime and size: read again');
  write('shadow', 3000);
  ok(reader() === 'shadow', 'valid content');
  write('enfoce', 3000);
  ok(reader() === 'shadow', 'same mtime and size: the file is not read again');
  write('enfoce', 4000);
  ok(reader() === 'shadow', 'unknown content: the last valid mode is kept');
  write('off', 3000);
  ok(reader() === 'off', 'same mtime as an earlier read but a new size: read again');
  fs.rmSync(modeFile);
  ok(reader() === 'shadow', 'file removed: the environment again');
  write('garbage', 5000);
  ok(reader() === 'shadow', 'unknown content and no valid file mode: the environment');
  const realRead = fs.readFileSync;
  write('enforce', 6000);
  fs.readFileSync = (target, ...rest) => { if (target === modeFile) throw new Error('EIO'); return realRead(target, ...rest); };
  ok(reader() === 'shadow', 'unreadable file: falls back, no throw');
  fs.readFileSync = realRead;
  ok(reader() === 'enforce', 'a failed read is tried again at the next call');
  fs.readFileSync = (target, ...rest) => { if (target === modeFile) throw new Error('EIO'); return realRead(target, ...rest); };
  write('off', 7000);
  ok(reader() === 'enforce', 'unreadable after a valid read: the last valid mode is kept');
  fs.readFileSync = realRead;
  const directoryReader = createReplayModeReader({ file: inWork('mode-dir'), environmentMode: 'shadow' });
  fs.mkdirSync(inWork('mode-dir'));
  ok(directoryReader() === 'shadow', 'a directory in place of the file: environment, no throw');
  ok(createReplayModeReader({ file: () => { throw new Error('boom'); }, environmentMode: 'enforce' })() === 'off', 'any internal error: off, no throw');
  const defaultFile = inWork('mode-default');
  process.env.REPLAY_MODE_FILE = defaultFile;
  process.env.REPLAY_MODE = 'enforce';
  ok(readReplayMode() === 'enforce', 'default reader: REPLAY_MODE read at call time');
  process.env.REPLAY_MODE = 'shadow';
  ok(readReplayMode() === 'shadow', 'default reader: environment change seen without a restart');
  fs.writeFileSync(defaultFile, 'off');
  ok(readReplayMode() === 'off', 'default reader: REPLAY_MODE_FILE');
  delete process.env.REPLAY_MODE_FILE;
  delete process.env.REPLAY_MODE;
}

console.log('2) daily counters');
process.env.REPLAY_STATS_FILE = inWork('stats.json');
{
  stats._reset();
  const base = { engine: 'chromium', runMode: 'weekly', replayMode: 'shadow', outcome: 'replay-ok', ticks: 1000, cpuMs: 250 };
  ok(stats.REPLAY_OUTCOMES.length === 11 && stats.REPLAY_ENGINES.join() === 'chromium,firefox,webkit,other' && stats.REPLAY_RUN_MODES.join() === 'shift,daily,weekly', 'fixed key lists');
  stats.record(base, NOON);
  stats.record({ ...base, outcome: 'replay-diverged', ticks: 500, cpuMs: 400 }, NOON + 1000);
  stats.record({ ...base, ticks: 2000, cpuMs: 300 }, NOON + 2000);
  const cell = stats.snapshot().days['2026-12-20'].chromium.weekly.shadow;
  ok(cell.outcomes['replay-ok'] === 2 && cell.outcomes['replay-diverged'] === 1, 'outcomes counted');
  ok(cell.ticks === 3500 && cell.cpuMs === 950, 'ticks and cpu ms summed');
  ok(cell.maxCpuMsPerTick === 0.8 && cell.maxCpuMsRun === 400, 'highest cpu per tick and per run');
  stats.record(base, NOON + DAY_MS - 12 * 3600000 + 1);
  ok(Object.keys(stats.snapshot().days).join() === '2026-12-20,2026-12-21', 'the day changes at UTC midnight');
  const before = JSON.stringify(stats.snapshot());
  const dropped = [{ ...base, engine: 'opera' }, { ...base, runMode: 'monthly' }, { ...base, replayMode: 'off' }, { ...base, outcome: 'replay-mystery' }, { ...base, engine: '__proto__' }, null, undefined, 'text'];
  ok(dropped.every(entry => { try { stats.record(entry, NOON); return true; } catch { return false; } }) && JSON.stringify(stats.snapshot()) === before, 'unknown engine, mode or outcome: dropped without a throw');
  stats.record({ ...base, outcome: 'replay-skipped', ticks: -5, cpuMs: NaN }, NOON);
  stats.record({ ...base, outcome: 'replay-skipped', ticks: 'x', cpuMs: Infinity }, NOON);
  const skipped = stats.snapshot().days['2026-12-20'].chromium.weekly.shadow;
  ok(skipped.outcomes['replay-skipped'] === 2 && skipped.ticks === 3500 && skipped.cpuMs === 950, 'bad numbers count the outcome and add nothing');
  stats.record({ ...base, ticks: 0, cpuMs: 50 }, NOON);
  ok(stats.snapshot().days['2026-12-20'].chromium.weekly.shadow.maxCpuMsPerTick === 0.8, 'zero ticks never divide');
  ok(stats.snapshot().days['2026-12-20'].chromium.weekly.shadow.cpuMs === 950, 'a run without ticks adds no cpu to the per tick total');
  stats.snapshot().days['2026-12-20'].chromium = null;
  ok(stats.snapshot().days['2026-12-20'].chromium !== null, 'snapshot is a copy');
}

console.log('3) file writing');
{
  const file = inWork('stats.json');
  stats.flush();
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(saved.v === 1 && saved.days['2026-12-20'].chromium.weekly.shadow.outcomes['replay-ok'] === 3, 'flush writes the counters');
  ok(!fs.existsSync(file + '.tmp'), 'no temporary file left after the rename');
  stats._reset();
  ok(stats.snapshot().days['2026-12-20'].chromium.weekly.shadow.cpuMs === 950, 'counters are loaded back from the file');
  stats.record({ engine: 'webkit', runMode: 'daily', replayMode: 'enforce', outcome: 'replay-ok', ticks: 10, cpuMs: 1 }, NOON);
  stats.flush();
  stats._reset();
  const merged = stats.snapshot().days['2026-12-20'];
  ok(merged.webkit.daily.enforce.outcomes['replay-ok'] === 1 && merged.chromium, 'new counters add to the loaded ones');

  const hostile = {
    v: 1,
    days: {
      '2026-12-19': { chromium: { weekly: { shadow: { outcomes: { 'replay-ok': 4, 'replay-evil': 9, 'replay-error': -1, 'replay-crash': 'x' }, ticks: 10, cpuMs: Infinity, maxCpuMsPerTick: -3, maxCpuMsRun: null, secret: 'user text' }, off: { outcomes: { 'replay-ok': 1 } } }, monthly: {} }, opera: {}, __proto__x: {} },
      'not-a-day': { chromium: {} },
      '2026-12-18': 'text',
    },
  };
  fs.writeFileSync(file, JSON.stringify(hostile));
  stats._reset();
  const cleaned = stats.snapshot().days;
  ok(Object.keys(cleaned).sort().join() === '2026-12-18,2026-12-19', 'only well formed day keys are kept');
  ok(JSON.stringify(cleaned['2026-12-19']) === JSON.stringify({ chromium: { weekly: { shadow: { outcomes: { 'replay-ok': 4 }, ticks: 10, cpuMs: 0, maxCpuMsPerTick: 0, maxCpuMsRun: 0 } } } }), 'the loader keeps only known keys with finite numbers >= 0');
  fs.writeFileSync(file, '{ broken');
  stats._reset();
  ok(Object.keys(stats.snapshot().days).length === 0, 'a corrupt file starts empty without a throw');
  stats.record({ engine: 'webkit', runMode: 'daily', replayMode: 'shadow', outcome: 'replay-ok', ticks: 10, cpuMs: 1 }, NOON);
  stats.flush();
  ok(quarantinedContents(file).join() === '{ broken' && JSON.parse(fs.readFileSync(file, 'utf8')).v === 1, 'the corrupt file is set aside, not overwritten');
  fs.rmSync(file);
  stats._reset();
  ok(Object.keys(stats.snapshot().days).length === 0, 'a missing file starts empty');
}

console.log('3b) unreadable stats files are never lost');
{
  const previousStatsFile = process.env.REPLAY_STATS_FILE;
  const useFile = (name, content) => {
    const file = inWork(name);
    process.env.REPLAY_STATS_FILE = file;
    fs.writeFileSync(file, content);
    stats._reset();
    return file;
  };
  const recordAndFlush = () => {
    stats.record({ engine: 'webkit', runMode: 'daily', replayMode: 'shadow', outcome: 'replay-ok', ticks: 10, cpuMs: 1 }, NOON);
    stats.flush();
  };
  const savedCount = file => JSON.parse(fs.readFileSync(file, 'utf8')).days['2026-12-20'].webkit.daily.shadow.outcomes['replay-ok'];
  const originalLog = console.log;
  const logged = [];
  const quietly = action => {
    console.log = (...parts) => logged.push(parts.join(' '));
    try { action(); } finally { console.log = originalLog; }
  };

  const twice = useFile('twice.json', '{ first');
  quietly(recordAndFlush);
  useFile('twice.json', '{ second');
  quietly(recordAndFlush);
  ok(quarantinedContents(twice).sort().join() === '{ first,{ second' && savedCount(twice) === 1, 'two unreadable files in a row are both kept');

  const frozenNow = Date.now();
  const originalNow = Date.now;
  const sameInstant = useFile('same-instant.json', '{ first');
  Date.now = () => frozenNow;
  try {
    quietly(recordAndFlush);
    useFile('same-instant.json', '{ second');
    quietly(recordAndFlush);
  } finally { Date.now = originalNow; }
  ok(quarantinedContents(sameInstant).sort().join() === '{ first,{ second', 'two unreadable files in the same millisecond are both kept');

  const locked = useFile('locked.json', '{ locked');
  const originalRename = fs.renameSync;
  const refuseToMove = refusedFile => {
    fs.renameSync = (source, target) => {
      if (source === refusedFile) throw Object.assign(new Error('rename refused'), { code: 'EPERM' });
      originalRename(source, target);
    };
  };
  refuseToMove(locked);
  logged.length = 0;
  try { quietly(() => { recordAndFlush(); recordAndFlush(); }); } finally { fs.renameSync = originalRename; }
  ok(fs.readFileSync(locked, 'utf8') === '{ locked' && !quarantinedContents(locked).length, 'the original is not overwritten while the rename fails');
  ok(logged.filter(line => line.includes('not set aside')).length === 1 && logged.filter(line => line.includes('not written')).length === 1, 'a failing rename is logged once, not at every flush');
  quietly(recordAndFlush);
  ok(quarantinedContents(locked).join() === '{ locked' && savedCount(locked) === 3, 'when the rename works again the original is kept and no counter is lost');

  const removed = useFile('removed.json', '{ removed');
  refuseToMove(removed);
  try { quietly(recordAndFlush); } finally { fs.renameSync = originalRename; }
  fs.rmSync(removed);
  quietly(recordAndFlush);
  ok(savedCount(removed) === 2, 'an unreadable file removed by hand does not stop the writes');

  for (const [index, content] of ['[1,2,3]', '{"v":1}', '{"days":[]}', '{"days":"x"}', 'null', '7'].entries()) {
    const file = useFile(`shape-${index}.json`, content);
    logged.length = 0;
    quietly(recordAndFlush);
    ok(logged.some(line => line.includes('stats file not loaded')) && quarantinedContents(file).join() === content && savedCount(file) === 1, `valid JSON of the wrong shape is logged and set aside: ${content}`);
  }
  const empty = useFile('empty-days.json', '{"v":1,"days":{}}');
  quietly(recordAndFlush);
  ok(!quarantinedContents(empty).length && savedCount(empty) === 1, 'a file with no day yet is valid');
  process.env.REPLAY_STATS_FILE = previousStatsFile;
  stats._reset();
}

console.log('4) ninety days');
{
  stats._reset();
  const now = Date.now();
  const entry = { engine: 'firefox', runMode: 'shift', replayMode: 'shadow', outcome: 'replay-ok', ticks: 1, cpuMs: 1 };
  stats.record(entry, now - 95 * DAY_MS);
  stats.record(entry, now - 89 * DAY_MS);
  stats.record(entry, now - 1 * DAY_MS);
  ok(Object.keys(stats.snapshot().days).length === 2, 'a day older than 90 days is dropped, the 90th day stays');
  stats.flush();
  stats._reset();
  ok(Object.keys(stats.snapshot().days).length === 2, 'the loader keeps the same days');
  fs.writeFileSync(inWork('stats.json'), JSON.stringify({ v: 1, days: { '2020-01-01': { firefox: { shift: { shadow: { outcomes: { 'replay-ok': 1 } } } } } } }));
  stats._reset();
  ok(Object.keys(stats.snapshot().days).length === 0, 'the loader drops days older than 90 days');
}

console.log('5) debounce, flush and disk errors');
{
  fs.rmSync(inWork('stats.json'), { force: true });
  stats._reset();
  stats.record({ engine: 'firefox', runMode: 'shift', replayMode: 'shadow', outcome: 'replay-ok', ticks: 1, cpuMs: 1 }, NOON);
  ok(!fs.existsSync(inWork('stats.json')), 'record does not write at once');
  await new Promise(resolve => setTimeout(resolve, 5300));
  ok(fs.existsSync(inWork('stats.json')), 'written after the 5 s debounce');
  stats._reset();

  const scriptFile = inWork('child.js');
  const childFile = inWork('child-stats.json');
  const childScript = flushAtEnd => `const s = require(${JSON.stringify(path.resolve('replay-stats.js'))}); s.record({ engine: 'chromium', runMode: 'shift', replayMode: 'shadow', outcome: 'replay-ok', ticks: 1, cpuMs: 1 }); ${flushAtEnd ? 's.flush();' : ''}`;
  fs.writeFileSync(scriptFile, childScript(false));
  const started = Date.now();
  const unflushed = spawnSync(process.execPath, [scriptFile], { env: { ...process.env, REPLAY_STATS_FILE: childFile }, timeout: 4000 });
  ok(unflushed.status === 0 && Date.now() - started < 3500 && !fs.existsSync(childFile), 'the debounce timer does not keep the process alive');
  fs.writeFileSync(scriptFile, childScript(true));
  spawnSync(process.execPath, [scriptFile], { env: { ...process.env, REPLAY_STATS_FILE: childFile }, timeout: 4000 });
  ok(fs.existsSync(childFile), 'flush at shutdown writes the file');

  process.env.REPLAY_STATS_FILE = path.join(childFile, 'inside', 'stats.json');
  stats._reset();
  const logged = [];
  const realLog = console.log;
  console.log = (...parts) => logged.push(parts.join(' '));
  let threw = false;
  try {
    stats.record({ engine: 'firefox', runMode: 'shift', replayMode: 'shadow', outcome: 'replay-ok', ticks: 1, cpuMs: 1 }, NOON);
    stats.flush();
    stats.flush();
  } catch { threw = true; }
  console.log = realLog;
  ok(!threw, 'a disk error is never thrown');
  ok(logged.filter(line => /\[replay-stats\] stats file not written/.test(line)).length === 1, 'a disk error is logged once');
  process.env.REPLAY_STATS_FILE = inWork('stats.json');
  stats._reset();
}

console.log('6) report rule');
const cellOf = (outcomes, ticks = 1000, cpuMs = 232, maxCpuMsRun = cpuMs) => ({ outcomes, ticks, cpuMs, maxCpuMsPerTick: cpuMs / ticks, maxCpuMsRun });
const dayLabel = index => new Date(Date.UTC(2026, 10, 1 + index)).toISOString().slice(0, 10);
function buildStats({ days = 14, okByMode = { shift: 5, daily: 5, weekly: 5 }, weeklyMaxCpuMs = 8400 } = {}) {
  const result = { v: 1, days: {} };
  for (let index = 0; index < days; index++) {
    result.days[dayLabel(index)] = {};
    for (const engine of ['chromium', 'firefox', 'webkit']) {
      result.days[dayLabel(index)][engine] = {};
      for (const [runMode, count] of Object.entries(okByMode)) {
        result.days[dayLabel(index)][engine][runMode] = { shadow: cellOf({ 'replay-ok': count }, 1000, 232, runMode === 'weekly' ? weeklyMaxCpuMs : 232) };
      }
    }
  }
  return result;
}
const withOutcomes = (data, engine, runMode, outcomes, day = dayLabel(0)) => {
  const cell = data.days[day][engine][runMode].shadow;
  for (const [name, count] of Object.entries(outcomes)) cell.outcomes[name] = (cell.outcomes[name] || 0) + count;
  return data;
};
const conditionOf = (summary, fragment) => summary.conditions.find(condition => condition.name.includes(fragment));
{
  const passing = summarize(buildStats());
  ok(passing.pass && passing.conditions.every(condition => condition.pass), 'passing set: every condition and the overall verdict pass');
  ok(passing.engines.chromium.compared === 210 && passing.runModes.weekly.compared === 210 && passing.days === 14, 'compared runs and days counted');
  ok(Math.abs(passing.engines.firefox.msPerTick - 0.232) < 1e-9, 'ms per tick');

  const thirteenDays = summarize(buildStats({ days: 13 }));
  ok(!conditionOf(thirteenDays, 'days').pass && !thirteenDays.pass, 'failing set: 13 days');
  const lateDays = buildStats({ days: 14 });
  delete lateDays.days[dayLabel(13)].chromium; delete lateDays.days[dayLabel(13)].firefox;
  ok(summarize(lateDays).days === 14, 'a day counts when any family compared a run');
  const emptyDay = buildStats({ days: 14 });
  for (const engine of ['chromium', 'firefox', 'webkit']) for (const runMode of ['shift', 'daily', 'weekly']) emptyDay.days[dayLabel(5)][engine][runMode].shadow.outcomes = { 'replay-skipped': 9 };
  ok(summarize(emptyDay).days === 13 && !conditionOf(summarize(emptyDay), 'days').pass, 'a day with no compared run does not count');

  const thinWebkit = buildStats();
  delete thinWebkit.days[dayLabel(1)].webkit; delete thinWebkit.days[dayLabel(2)].webkit;
  ok(summarize(thinWebkit).engines.webkit.compared === 180 && !conditionOf(summarize(thinWebkit), 'per engine').pass, 'failing set: 180 compared runs for webkit');
  const noWeekly = summarize(buildStats({ okByMode: { shift: 10, daily: 5, weekly: 0 } }));
  ok(conditionOf(noWeekly, 'per engine').pass && !conditionOf(noWeekly, 'per run mode').pass, 'failing set: no compared weekly run');

  const oneDivergence = summarize(withOutcomes(buildStats(), 'firefox', 'daily', { 'replay-diverged': 1 }));
  ok(conditionOf(oneDivergence, 'divergence').pass && oneDivergence.pass, 'passing set: 1 divergence in 211 runs (0.47%)');
  const twoDivergences = summarize(withOutcomes(buildStats(), 'firefox', 'daily', { 'replay-diverged': 2 }));
  ok(!conditionOf(twoDivergences, 'divergence').pass && !twoDivergences.pass, 'failing set: 2 divergences in 212 runs (0.94%) in one engine');
  const diverged = buildStats({ okByMode: { shift: 200, daily: 5, weekly: 5 } });
  withOutcomes(diverged, 'chromium', 'weekly', { 'replay-diverged': 3 });
  ok(summarize(diverged).engines.chromium.diverged / summarize(diverged).engines.chromium.compared < 0.005 && !conditionOf(summarize(diverged), 'divergence').pass, 'failing set: low on the total, but 3 in 38 weekly runs breaks the run mode');

  const scoreMismatch = summarize(withOutcomes(buildStats({ okByMode: { shift: 5000, daily: 5, weekly: 5 } }), 'chromium', 'shift', { 'replay-score': 1 }));
  ok(conditionOf(scoreMismatch, 'divergence').pass && !conditionOf(scoreMismatch, 'replay-score').pass && !scoreMismatch.pass, 'failing set: one replay-score');
  ok(passing.conditions.find(condition => condition.name === 'no replay-score').pass, 'passing set: no replay-score');

  const oneFailure = summarize(withOutcomes(buildStats(), 'webkit', 'shift', { 'replay-crash': 1 }));
  ok(conditionOf(oneFailure, 'failures').pass, 'passing set: 1 failure in 211 runs (0.47%)');
  const twoFailures = summarize(withOutcomes(buildStats(), 'webkit', 'shift', { 'replay-crash': 1, 'replay-toolong': 1 }));
  ok(!conditionOf(twoFailures, 'failures').pass, 'failing set: 2 failures in 212 runs');
  const failureKinds = ['replay-error', 'replay-budget', 'replay-crash', 'replay-shape', 'replay-toolong'].map(name => summarize(withOutcomes(buildStats(), 'chromium', 'daily', { [name]: 2 })));
  ok(failureKinds.every(summary => !conditionOf(summary, 'failures').pass), 'error, budget, crash, shape and toolong all count as failures');
  const exactly200 = buildStats({ days: 1, okByMode: { shift: 66, daily: 66, weekly: 66 } });
  withOutcomes(exactly200, 'chromium', 'shift', { 'replay-ok': 2 });
  ok(summarize(exactly200).engines.chromium.failureBase === 200, 'group of 200 runs');
  ok(conditionOf(summarize(withOutcomes(structuredClone(exactly200), 'chromium', 'shift', { 'replay-crash': 0 })), 'failures').pass, 'passing set: 200 runs and no failure');
  const base200 = buildStats({ days: 1, okByMode: { shift: 66, daily: 66, weekly: 66 } });
  withOutcomes(base200, 'chromium', 'shift', { 'replay-ok': 1, 'replay-error': 1 });
  ok(summarize(base200).engines.chromium.failureBase === 200 && !conditionOf(summarize(base200), 'failures').pass, 'failing set: 200 runs with 1 failure');
  const base201 = buildStats({ days: 1, okByMode: { shift: 66, daily: 66, weekly: 66 } });
  withOutcomes(base201, 'chromium', 'shift', { 'replay-ok': 2, 'replay-error': 1 });
  ok(summarize(base201).engines.chromium.failureBase === 201 && conditionOf(summarize(base201), 'failures').pass, 'passing set: 201 runs with 1 failure');
  const withSkipped = summarize(withOutcomes(buildStats(), 'webkit', 'shift', { 'replay-skipped': 5000, 'replay-crash': 1 }));
  ok(withSkipped.engines.webkit.failureBase === 211 && conditionOf(withSkipped, 'failures').pass, 'skipped runs are not in the failure base');

  ok(summarize(buildStats({ weeklyMaxCpuMs: 12000 })).pass, 'passing set: highest weekly run at exactly 60% of the budget');
  ok(!conditionOf(summarize(buildStats({ weeklyMaxCpuMs: 12001 })), '60%').pass, 'failing set: highest weekly run above 60% of the budget');
  ok(!conditionOf(summarize(buildStats({ weeklyMaxCpuMs: 9000 }), { budgetMs: 10000 }), '60%').pass, 'the budget can be given');

  const noisy = buildStats();
  noisy.days[dayLabel(0)].chromium.weekly.enforce = cellOf({ 'replay-diverged': 90, 'replay-score': 9 });
  noisy.days[dayLabel(0)].other = { weekly: { shadow: cellOf({ 'replay-diverged': 90, 'replay-score': 9, 'replay-error': 9 }, 1000, 99999) } };
  const noisySummary = summarize(noisy);
  ok(noisySummary.engines.other.diverged === 90 && noisySummary.engines.chromium.diverged === 0, 'only shadow counters are judged, and the engine other has its own row');
  ok(!conditionOf(noisySummary, 'replay-score').pass && !conditionOf(noisySummary, '60%').pass, 'a replay-score or an expensive weekly run of the engine other fails its run mode');
  const listedStats = withOutcomes(buildStats(), 'chromium', 'weekly', { 'replay-missing': 3, 'replay-stale-build': 4, 'replay-skipped': 5 });
  const listed = summarize(listedStats);
  ok(listed.engines.chromium.missing === 3 && listed.engines.chromium.staleBuild === 4 && listed.engines.chromium.skipped === 5 && listed.pass, 'missing, stale build and skipped are reported with their number and do not decide');

  const ranged = summarize(buildStats(), { from: dayLabel(2), to: dayLabel(4) });
  ok(ranged.days === 3 && ranged.engines.chromium.compared === 45, 'from and to are inclusive');
  ok(summarize(null).pass === false && summarize({}).days === 0, 'empty data fails without a throw');
}

console.log('7) report command');
{
  const lines = formatReport(summarize(buildStats()));
  ok(lines[lines.length - 1] === 'OVERALL PASS' && lines.some(line => /^\s+PASS days/.test(line) === false && /PASS at least 14 days/.test(line)), 'the text ends with the verdict and lists each condition');
  ok(lines.some(line => /^\s+chromium\s+compared\s+210/.test(line)) && lines.some(line => /weekly\s+compared\s+210/.test(line)) && lines.some(line => /0\.232 ms\/tick/.test(line)), 'one row per engine and run mode with the figures');
  const reportScript = path.resolve('tools', 'replay-report.mjs');
  fs.writeFileSync(inWork('good.json'), JSON.stringify(buildStats()));
  fs.writeFileSync(inWork('bad.json'), JSON.stringify(buildStats({ days: 3 })));
  const good = spawnSync(process.execPath, [reportScript, inWork('good.json')], { encoding: 'utf8' });
  const bad = spawnSync(process.execPath, [reportScript, inWork('bad.json'), '2026-11-01', '2026-11-30'], { encoding: 'utf8' });
  const usage = spawnSync(process.execPath, [reportScript], { encoding: 'utf8' });
  ok(good.status === 0 && /OVERALL PASS/.test(good.stdout), 'command: passing file exits 0');
  ok(bad.status === 1 && /OVERALL FAIL/.test(bad.stdout) && /FAIL at least 14 days/.test(bad.stdout), 'command: failing file exits 1');
  ok(usage.status === 2 && /usage/.test(usage.stderr), 'command: no file prints the usage');
  const imported = spawnSync(process.execPath, ['--input-type=module', '-e', `import ${JSON.stringify('file:///' + reportScript.replace(/\\/g, '/'))}; console.log('imported')`], { encoding: 'utf8' });
  ok(imported.stdout.trim() === 'imported' && imported.status === 0, 'importing the module does not run the command');
}

fs.rmSync(workDir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
