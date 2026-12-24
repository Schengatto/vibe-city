import os from 'node:os';
import zlib from 'node:zlib';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import { bootWith, loadReplayFixture } from './replay-test-kit.mjs';
import { realWorker } from './replay-pool-test-kit.mjs';

const require = createRequire(import.meta.url);
const { createReplayPool, REPLAY_WORKER_OPTIONS, REPLAY_CPU_BUDGET_MS } = require('./replay-pool.js');
const { loadPureScript } = require('./pure-scripts.js');
const { packReplay, REPLAY_HASH_EVERY } = loadPureScript('race/replay-pack.js', ['packReplay', 'REPLAY_HASH_EVERY']);

const REPLAYS = Number(process.argv[2]) || 20;
const BASELINE_MS = (Number(process.argv[3]) || 30) * 1000;
const WEEKLY_FRAMES = 36000;
const DELAY_RESOLUTION_MS = 10;
const HEAP_SAMPLE_MS = 100;
const HEAP_READ_LIMIT_MS = 2000;
const NANOSECONDS_PER_MS = 1e6;
const BYTES_PER_MB = 1024 * 1024;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const fixed = value => value.toFixed(1);
const sorted = values => [...values].sort((first, second) => first - second);
const spread = values => {
  const ordered = sorted(values);
  return `median ${fixed(ordered[Math.floor(ordered.length / 2)])}, min ${fixed(ordered[0])}, max ${fixed(ordered.at(-1))}`;
};

async function weeklyReplay() {
  const { header, records } = loadReplayFixture('replay-taxi');
  const rounds = Math.ceil(WEEKLY_FRAMES / header.frames);
  const weeklyRecords = Array.from({ length: rounds }, (_, round) => records.map(record => ({ ...record, t: record.t + round * header.frames })))
    .flat().filter(record => record.t < WEEKLY_FRAMES);
  const boot = bootWith({ mode: 'weekly', challengeId: 'weekly:2026-W49', minutes: 10, mutators: ['night'] });
  const hashes = Array(WEEKLY_FRAMES / REPLAY_HASH_EVERY).fill(0);
  return packReplay({ build: 'bench', frames: WEEKLY_FRAMES, boot, records: weeklyRecords, hashes }, { deflateRaw: bytes => zlib.deflateRawSync(bytes) });
}

async function eventLoopDelayDuring(action) {
  const histogram = monitorEventLoopDelay({ resolution: DELAY_RESOLUTION_MS });
  histogram.enable();
  await action();
  histogram.disable();
  return { p50: histogram.percentile(50) / NANOSECONDS_PER_MS, p99: histogram.percentile(99) / NANOSECONDS_PER_MS, max: histogram.max / NANOSECONDS_PER_MS };
}

const bootMs = [];
const heap = { worker: null, reading: false, samples: 0, missed: 0, usedPeak: 0, totalPeak: 0 };

function createMeasuredWorker() {
  const startedAt = performance.now();
  const worker = realWorker(REPLAY_WORKER_OPTIONS)();
  worker.on('message', message => { if (message.type === 'ready') bootMs.push(performance.now() - startedAt); });
  worker.on('exit', () => { if (heap.worker === worker) heap.worker = null; });
  heap.worker = worker;
  return worker;
}

const heapReadLimit = () => new Promise((_, reject) => setTimeout(() => reject(new Error('heap_reading_timeout')), HEAP_READ_LIMIT_MS).unref());

async function sampleHeap() {
  if (!heap.worker || heap.reading) return;
  heap.reading = true;
  try {
    const statistics = await Promise.race([heap.worker.getHeapStatistics(), heapReadLimit()]);
    heap.samples++;
    heap.usedPeak = Math.max(heap.usedPeak, statistics.used_heap_size);
    heap.totalPeak = Math.max(heap.totalPeak, statistics.total_heap_size);
  } catch {
    heap.missed++;
  }
  heap.reading = false;
}

const pool = createReplayPool({ createWorker: createMeasuredWorker });
const runs = [];

async function runReplays(replay) {
  for (let index = 0; index < REPLAYS; index++) {
    const startedAt = performance.now();
    const result = await pool.run(replay);
    const wallMs = performance.now() - startedAt;
    runs.push({ ...result, wallMs });
    console.log(`replay ${index + 1}/${REPLAYS}: ${result.ok ? 'ok' : `${result.reason} ${result.detail}`}, cpu ${fixed(result.cpuMs)} ms, wall ${fixed(wallMs)} ms, heap peak so far ${fixed(heap.usedPeak / BYTES_PER_MB)} MB`);
  }
}

const describeDelay = ({ p50, p99, max }) => `p50 ${p50.toFixed(2)}, p99 ${p99.toFixed(2)}, max ${max.toFixed(2)}`;

console.log(`node ${process.version}, ${process.platform}, cpus available ${os.availableParallelism()} of ${os.cpus().length} (${os.cpus()[0]?.model}), load average ${os.loadavg().map(fixed).join(' ')}`);
const replay = await weeklyReplay();
const idleDelay = await eventLoopDelayDuring(() => wait(BASELINE_MS));
const heapTimer = setInterval(sampleHeap, HEAP_SAMPLE_MS);
const loadedDelay = await eventLoopDelayDuring(() => runReplays(replay));
clearInterval(heapTimer);
pool.stop();

const complete = runs.filter(run => run.ok && run.ticks === WEEKLY_FRAMES && run.runEnd === 'time');
const identical = new Set(complete.map(run => JSON.stringify([run.hashes, run.score]))).size === 1;
console.log(`complete replays: ${complete.length}/${REPLAYS}, identical results: ${identical}`);
if (complete.length) {
  console.log(`cpu ms per tick: ${(complete.reduce((sum, run) => sum + run.cpuMs, 0) / (complete.length * WEEKLY_FRAMES)).toFixed(3)} (sim boot included)`);
  console.log(`cpu ms of a weekly run: ${spread(complete.map(run => run.cpuMs))} (budget ${REPLAY_CPU_BUDGET_MS})`);
  console.log(`wall ms of a weekly run: ${spread(complete.map(run => run.wallMs))}`);
}
console.log(`worker boot ms: ${bootMs.map(fixed).join(', ')}`);
console.log(`worker heap peak MB: used ${fixed(heap.usedPeak / BYTES_PER_MB)}, total ${fixed(heap.totalPeak / BYTES_PER_MB)} (${heap.samples} samples, ${heap.missed} missed)`);
console.log(`event loop delay ms, idle: ${describeDelay(idleDelay)}`);
console.log(`event loop delay ms, replays: ${describeDelay(loadedDelay)}`);
console.log(`event loop p99 growth ms: ${(loadedDelay.p99 - idleDelay.p99).toFixed(2)}`);
process.exit(complete.length === REPLAYS && identical ? 0 : 1);
