import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { REPLAY_CPU_BUDGET_MS } = require('../replay-pool.js');
const { REPLAY_OUTCOMES, REPLAY_ENGINES, REPLAY_RUN_MODES } = require('../replay-stats.js');

export const DECIDING_ENGINES = ['chromium', 'firefox', 'webkit'];
export const MIN_DAYS = 14;
export const MIN_RUNS_PER_ENGINE = 200;
export const MIN_RUNS_PER_RUN_MODE = 30;
export const MAX_WEEKLY_CPU_SHARE = 0.6;
const FAILURE_OUTCOMES = ['replay-error', 'replay-budget', 'replay-crash', 'replay-shape', 'replay-toolong'];
const COMPARED_OUTCOMES = ['replay-ok', 'replay-diverged', 'replay-score'];

const sumOutcomes = (outcomes, names) => names.reduce((total, name) => total + (outcomes[name] || 0), 0);
const rateBelowHalfPercent = (count, base) => count === 0 || count * 1000 < base * 5;
const emptyGroup = () => ({ outcomes: {}, ticks: 0, cpuMs: 0, maxCpuMsRun: 0 });

function addCell(group, cell) {
  for (const outcome of REPLAY_OUTCOMES) group.outcomes[outcome] = (group.outcomes[outcome] || 0) + (cell.outcomes[outcome] || 0);
  group.ticks += cell.ticks;
  group.cpuMs += cell.cpuMs;
  group.maxCpuMsRun = Math.max(group.maxCpuMsRun, cell.maxCpuMsRun);
}

function describeGroup(group) {
  const compared = sumOutcomes(group.outcomes, COMPARED_OUTCOMES);
  const failures = sumOutcomes(group.outcomes, FAILURE_OUTCOMES);
  return {
    compared,
    diverged: group.outcomes['replay-diverged'] || 0,
    scoreMismatches: group.outcomes['replay-score'] || 0,
    failures,
    failureBase: compared + failures,
    skipped: group.outcomes['replay-skipped'] || 0,
    missing: group.outcomes['replay-missing'] || 0,
    staleBuild: group.outcomes['replay-stale-build'] || 0,
    msPerTick: group.ticks > 0 ? group.cpuMs / group.ticks : 0,
    maxCpuMsRun: group.maxCpuMsRun,
  };
}

export function summarize(stats, { from = '', to = '9999-12-31', budgetMs = REPLAY_CPU_BUDGET_MS } = {}) {
  const engines = Object.fromEntries(REPLAY_ENGINES.map(name => [name, emptyGroup()]));
  const runModes = Object.fromEntries(REPLAY_RUN_MODES.map(name => [name, emptyGroup()]));
  const daysWithCompared = new Set();
  for (const [day, dayEngines] of Object.entries((stats && stats.days) || {})) {
    if (day < from || day > to) continue;
    for (const [engine, engineRunModes] of Object.entries(dayEngines)) {
      for (const [runMode, replayModes] of Object.entries(engineRunModes)) {
        const cell = replayModes.shadow;
        if (!cell) continue;
        addCell(engines[engine], cell);
        if (DECIDING_ENGINES.includes(engine)) addCell(runModes[runMode], cell);
        if (DECIDING_ENGINES.includes(engine) && sumOutcomes(cell.outcomes, COMPARED_OUTCOMES) > 0) daysWithCompared.add(day);
      }
    }
  }
  const engineRows = Object.fromEntries(REPLAY_ENGINES.map(name => [name, describeGroup(engines[name])]));
  const runModeRows = Object.fromEntries(REPLAY_RUN_MODES.map(name => [name, describeGroup(runModes[name])]));
  const deciding = [...DECIDING_ENGINES.map(name => engineRows[name]), ...Object.values(runModeRows)];
  const weeklyShare = budgetMs > 0 ? runModeRows.weekly.maxCpuMsRun / budgetMs : 0;
  const conditions = [
    { name: `at least ${MIN_DAYS} days with a compared run`, value: daysWithCompared.size, pass: daysWithCompared.size >= MIN_DAYS },
    { name: `at least ${MIN_RUNS_PER_ENGINE} compared runs per engine`, value: DECIDING_ENGINES.map(name => engineRows[name].compared), pass: DECIDING_ENGINES.every(name => engineRows[name].compared >= MIN_RUNS_PER_ENGINE) },
    { name: `at least ${MIN_RUNS_PER_RUN_MODE} compared runs per run mode`, value: REPLAY_RUN_MODES.map(name => runModeRows[name].compared), pass: REPLAY_RUN_MODES.every(name => runModeRows[name].compared >= MIN_RUNS_PER_RUN_MODE) },
    { name: 'divergence below 0.5% per engine and per run mode', value: deciding.map(row => row.diverged), pass: deciding.every(row => rateBelowHalfPercent(row.diverged, row.compared)) },
    { name: 'no replay-score', value: deciding.reduce((total, row) => total + row.scoreMismatches, 0), pass: deciding.every(row => row.scoreMismatches === 0) },
    { name: 'failures below 0.5% per engine and per run mode', value: deciding.map(row => row.failures), pass: deciding.every(row => rateBelowHalfPercent(row.failures, row.failureBase)) },
    { name: 'highest weekly run CPU at most 60% of the budget', value: Math.round(weeklyShare * 1000) / 10, pass: weeklyShare <= MAX_WEEKLY_CPU_SHARE },
  ];
  return { engines: engineRows, runModes: runModeRows, days: daysWithCompared.size, conditions, pass: conditions.every(condition => condition.pass) };
}

const percent = (part, base) => (base > 0 ? ((part / base) * 100).toFixed(2) : '0.00') + '%';

function formatRow(label, row) {
  return `${label.padEnd(9)} compared ${String(row.compared).padStart(6)}  divergence ${percent(row.diverged, row.compared).padStart(7)}  failures ${String(row.failures).padStart(4)} (${percent(row.failures, row.failureBase)})  skipped ${row.skipped}  missing ${row.missing}  stale-build ${row.staleBuild}  ${row.msPerTick.toFixed(3)} ms/tick`;
}

export function formatReport(summary) {
  const lines = ['Engines (other is printed and does not decide)'];
  for (const [name, row] of Object.entries(summary.engines)) lines.push('  ' + formatRow(name, row));
  lines.push('Run modes (chromium, firefox and webkit only)');
  for (const [name, row] of Object.entries(summary.runModes)) lines.push('  ' + formatRow(name, row));
  lines.push(`Days with a compared run: ${summary.days}`, 'Conditions');
  for (const condition of summary.conditions) lines.push(`  ${condition.pass ? 'PASS' : 'FAIL'} ${condition.name} (${JSON.stringify(condition.value)})`);
  lines.push(summary.pass ? 'OVERALL PASS' : 'OVERALL FAIL');
  return lines;
}

function runCli(argv) {
  const [file, from, to] = argv;
  if (!file) {
    console.error('usage: node server/tools/replay-report.mjs <file> [from YYYY-MM-DD] [to YYYY-MM-DD]');
    return 2;
  }
  const summary = summarize(JSON.parse(readFileSync(file, 'utf8')), { from, to });
  console.log(formatReport(summary).join('\n'));
  return summary.pass ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = runCli(process.argv.slice(2));
