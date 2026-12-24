import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import { loadReplayFixture } from './replay-test-kit.mjs';

const require = createRequire(import.meta.url);
const { createReplaySim, replayRun, REPLAY_CPU_BUDGET_MS } = require('./replay-runtime.js');

const BENCH_TICKS = 18000;
const STOP_GATE_MS_PER_TICK = 0.33;

const fixture = loadReplayFixture('replay-taxi');
const fixtureFrames = fixture.header.frames;
const repeats = Math.ceil(BENCH_TICKS / fixtureFrames);
const records = Array.from({ length: repeats }, (_, round) => fixture.records.map(record => ({ ...record, t: record.t + round * fixtureFrames })))
  .flat().filter(record => record.t < BENCH_TICKS);
const header = { ...fixture.header, frames: BENCH_TICKS, boot: { ...fixture.header.boot, police: false } };

const timed = action => { const startedAt = performance.now(); const value = action(); return { value, ms: performance.now() - startedAt }; };

const coldBoot = timed(() => createReplaySim(header));
const warmBoot = timed(() => createReplaySim(header));
const run = timed(() => replayRun(header, records, { budgetMs: Infinity }));
const result = run.value;
if (!result.ok) throw new Error(`bench replay failed: ${result.reason} ${result.detail}`);
const tickMs = run.ms - warmBoot.ms;
const msPerTick = tickMs / result.ticks;

console.log(`machine: ${os.cpus()[0].model.trim()} x${os.cpus().length}, ${os.platform()} ${os.arch()}, node ${process.version}`);
console.log(`ticks: ${result.ticks} (run end: ${result.runEnd}, score ${result.score}, hashes ${result.hashes.length})`);
console.log(`boot ms: cold ${coldBoot.ms.toFixed(1)} (compile + boot), warm ${warmBoot.ms.toFixed(1)}`);
console.log(`ms/tick: ${msPerTick.toFixed(3)} (stop gate ${STOP_GATE_MS_PER_TICK}: ${msPerTick <= STOP_GATE_MS_PER_TICK ? 'PASS' : 'OVER'})`);
console.log(`total ms: ${run.ms.toFixed(0)} (budget ${REPLAY_CPU_BUDGET_MS}: ${run.ms <= REPLAY_CPU_BUDGET_MS ? 'within' : 'OVER'})`);
