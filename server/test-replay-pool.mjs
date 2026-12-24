import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import {
  fixtureReplay, fixtureExpect, replayWithInputs, replayWithRecords, REPLAY_KIND, fakeFactory, answerWith, failWith, rampingCpu, fixedCpu, okResult,
  evalWorker, realWorker, HANG_JOB, EXIT_JOB, THROW_JOB,
} from './replay-pool-test-kit.mjs';

const require = createRequire(import.meta.url);
const { createReplayPool, replayPool, REPLAY_CPU_BUDGET_MS, REPLAY_WALL_LIMIT_MS, REPLAY_WORKER_JOBS, REPLAY_WORKER_OPTIONS } = require('./replay-pool.js');
const { createReplayQueue, REPLAY_QUEUE_MAX } = require('./replay-queue.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const startedAt = performance.now();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const fakePool = (options, ...behaviors) => { const factory = fakeFactory(...behaviors); return { ...factory, pool: createReplayPool({ createWorker: factory.createWorker, ...options }) }; };
const answering = (result = okResult) => ({ onJob: answerWith(result) });

console.log('1) constants and worker options');
ok(REPLAY_CPU_BUDGET_MS === 20000 && REPLAY_WALL_LIMIT_MS === 120000 && REPLAY_WORKER_JOBS === 20 && REPLAY_QUEUE_MAX === 32, 'budget 20 s, wall limit 120 s, 20 jobs per worker, 32 queued');
ok(JSON.stringify(REPLAY_WORKER_OPTIONS.env) === '{}' && REPLAY_WORKER_OPTIONS.resourceLimits.maxOldGenerationSizeMb === 256 && REPLAY_WORKER_OPTIONS.resourceLimits.stackSizeMb === 4, 'worker options: env {} and resourceLimits 256 MB old generation, 4 MB stack');
ok(typeof process.threadCpuUsage === 'function' && typeof Worker.prototype.cpuUsage === 'function', 'process.threadCpuUsage and Worker.prototype.cpuUsage exist');
const workerSource = fs.readFileSync(new URL('./replay-worker.js', import.meta.url), 'utf8');
ok(!/build/.test(workerSource), 'the worker never touches the build text');
ok(workerSource.indexOf('lowerWorkerPriority()') > 0 && workerSource.indexOf('lowerWorkerPriority()') < workerSource.indexOf('warmReplayRuntime()'), 'the worker lowers its priority before warming the runtime');
{
  const { lowerWorkerPriority } = require('./replay-priority.js');
  const calls = [];
  const record = (...args) => calls.push(args);
  ok(lowerWorkerPriority({ platform: 'linux', setPriority: record }) && JSON.stringify(calls) === '[[0,19]]', 'on linux the thread priority is set to 19');
  ok(!lowerWorkerPriority({ platform: 'win32', setPriority: record }) && calls.length === 1, 'on other platforms the priority is left alone');
  ok(lowerWorkerPriority({ platform: 'linux', setPriority: () => { throw new Error('denied'); } }) === false, 'a failing priority call is ignored');
}

console.log('2) fake worker: job flow');
{
  const { pool, created } = fakePool({}, { onJob: answerWith(okResult), silentStart: true });
  ok(created.length === 0, 'no worker starts before the first run');
  const pending = pool.run({ any: 1 });
  await pause(20);
  ok(created.length === 1 && created[0].posted.length === 0, 'the job is not sent before the ready message');
  created[0].emit('message', { type: 'ready' });
  const result = await pending;
  const sent = created[0].posted[0];
  ok(result.ok && result.score === 5 && result.cpuMs === 7, 'the worker result is returned with its cpuMs');
  ok(sent.type === 'job' && sent.budgetMs === REPLAY_CPU_BUDGET_MS && sent.replay.any === 1, 'the job carries the raw replay and the budget');
  ok(created[0].unrefs === 1, 'the idle worker is unreferenced');
  await pool.run({}); await pool.run({});
  ok(created.length === 1, 'three jobs run on the same worker');
  pool.stop();
}

console.log('3) fake worker: parent cpu watch');
{
  const { pool, created } = fakePool({ budgetMs: 100, watchIntervalMs: 5, wallLimitMs: 60000 }, { cpuUsage: rampingCpu(1000000) });
  const result = await pool.run({});
  ok(result.reason === 'replay_budget' && result.cpuMs >= 2100, `a job that never answers is stopped at budget + 2000 ms of cpu (${result.reason}, ${result.cpuMs} ms)`);
  ok(created.length === 1 && created[0].terminated === 1, 'no retry, the worker is terminated');
  const rejecting = fakePool({ budgetMs: 100, watchIntervalMs: 5, wallLimitMs: 150 }, { cpuUsage: () => Promise.reject(new Error('gone')) });
  const rejected = await rejecting.pool.run({});
  ok(rejected.reason === 'replay_load', 'a rejected cpu reading falls back to replay_load at the wall limit');
}

console.log('4) fake worker: wall limit');
{
  const slow = fakePool({ wallLimitMs: 30, watchIntervalMs: 1000 }, { cpuUsage: fixedCpu(1000) });
  const loaded = await slow.pool.run({});
  ok(loaded.reason === 'replay_load' && slow.created.length === 1, 'wall limit with cpu left is replay_load, no retry');
  const spent = fakePool({ budgetMs: 10, wallLimitMs: 30, watchIntervalMs: 1000 }, { cpuUsage: rampingCpu(20000) });
  ok((await spent.pool.run({})).reason === 'replay_budget', 'wall limit with the budget used is replay_budget');
}

{
  const hung = fakePool({ wallLimitMs: 30, watchIntervalMs: 20 }, { cpuUsage: () => new Promise(() => {}) }, answering());
  const started = performance.now();
  const loaded = await hung.pool.run({});
  ok(loaded.reason === 'replay_load' && performance.now() - started < 500, 'a cpu reading that never resolves still settles as replay_load after the wall limit');
  ok((await hung.pool.run({})).ok && hung.created.length === 2, 'the next job runs on a new worker');
}

console.log('5) fake worker: crash, retry, replacement');
{
  const retried = fakePool({}, { onJob: failWith('error') }, answering());
  ok((await retried.pool.run({})).ok && retried.created.length === 2 && retried.created[0].terminated === 1, 'crash then success on a fresh worker');
  const twice = fakePool({}, { onJob: failWith('exit') });
  const final = await twice.pool.run({});
  ok(final.reason === 'replay_crash' && twice.created.length === 2, 'two crashes give replay_crash after exactly two attempts');
  const aging = fakePool({ workerJobs: 3 }, answering());
  for (let job = 0; job < 4; job++) await aging.pool.run({});
  ok(aging.created.length === 2 && aging.created[0].terminated === 1, 'the worker is replaced after workerJobs jobs');
  for (const reason of ['replay_error', 'replay_budget']) {
    const bad = fakePool({}, answering({ ok: false, reason, detail: 'x', cpuMs: 1 }));
    await bad.pool.run({}); await bad.pool.run({});
    ok(bad.created.length === 2, `the worker is replaced after ${reason}`);
  }
  const shape = fakePool({ workerJobs: 2 }, answering({ ok: false, reason: 'replay_shape', detail: 'x', cpuMs: 0 }));
  for (let job = 0; job < 4; job++) await shape.pool.run({});
  ok(shape.created.length === 1, 'the worker is kept after replay_shape, which does not count as a job');
}

console.log('6) fake worker: stop');
{
  const { pool, created } = fakePool({}, { cpuUsage: fixedCpu(0) });
  const pending = pool.run({});
  await pause(10);
  pool.stop();
  ok((await pending).reason === 'replay_load' && created[0].terminated === 1, 'stop settles the running job as replay_load and terminates the worker');
  const after = await pool.run({});
  ok(after.reason === 'replay_load' && created.length === 1, 'a run after stop settles the same way without a worker');
  ok((await replayPool.run({})).ok === false, 'the lazy singleton can be stopped before it started a worker');
}

console.log('7) real worker');
{
  const realPool = options => createReplayPool(options);
  let created = 0;
  const counted = () => { created++; return realWorker(REPLAY_WORKER_OPTIONS)(); };
  const firstPool = realPool({});
  const first = await firstPool.run(fixtureReplay);
  ok(first.ok && first.score === fixtureExpect.score && JSON.stringify(first.hashes) === JSON.stringify(fixtureReplay.hashes), `a real replay gives the fixture score ${fixtureExpect.score} and hashes (${first.cpuMs && first.cpuMs.toFixed(0)} ms of cpu)`);
  const bomb = await firstPool.run(replayWithInputs(Buffer.alloc(8000000)));
  ok(!bomb.ok && bomb.reason === 'replay_shape', `an inflate bomb is replay_shape (${bomb.detail})`);
  const view = await firstPool.run(replayWithRecords([{ t: 3, kind: REPLAY_KIND.view, value: [10, 10] }]));
  ok(!view.ok && view.reason === 'replay_shape' && view.detail === 'view_record', 'a view record out of the boot limits is replay_shape');
  const weapon = await firstPool.run(replayWithRecords([{ t: 5, kind: REPLAY_KIND.action, value: 63 }]));
  ok(!weapon.ok && weapon.reason === 'replay_error', `a weapon code out of range is replay_error (${weapon.detail})`);
  firstPool.stop();

  let survivingWorkers = 0;
  const survivingPool = realPool({ createWorker: () => { survivingWorkers++; return realWorker(REPLAY_WORKER_OPTIONS)(); }, workerJobs: 2 });
  const deeplyNested = JSON.parse('['.repeat(20000) + ']'.repeat(20000));
  const unsendable = survivingPool.run({ ...fixtureReplay, extra: deeplyNested });
  const queuedBehind = survivingPool.run(fixtureReplay);
  const refused = await unsendable;
  ok(!refused.ok && refused.reason === 'replay_shape' && refused.detail.startsWith('post: '), `a payload that cannot be posted settles as replay_shape (${refused.detail})`);
  ok((await queuedBehind).ok && survivingWorkers === 1, 'the valid replay behind it runs on the same worker');
  ok((await survivingPool.run(fixtureReplay)).ok && survivingWorkers === 1, 'the refused payload does not count as a job of the worker');
  survivingPool.stop();

  const budgetPool = realPool({ budgetMs: 150 });
  const slow = await budgetPool.run(fixtureReplay);
  ok(!slow.ok && slow.reason === 'replay_budget' && slow.cpuMs >= 150 && slow.cpuMs < 2000, `a slow run is stopped inside the worker (${slow.cpuMs} ms)`);
  budgetPool.stop();

  const sharedBudgetMs = first.cpuMs / 0.4;
  const sharedPool = realPool({ budgetMs: sharedBudgetMs, createWorker: counted });
  const three = [await sharedPool.run(fixtureReplay), await sharedPool.run(fixtureReplay), await sharedPool.run(fixtureReplay)];
  ok(three.every(result => result.ok) && created === 1, 'three runs at about 40% of the budget pass on the same worker');
  sharedPool.stop();

  const walled = realPool({ wallLimitMs: 300 });
  const loaded = await walled.run(fixtureReplay);
  ok(loaded.reason === 'replay_load' && loaded.cpuMs < REPLAY_CPU_BUDGET_MS, `the wall limit gives replay_load (${loaded.cpuMs.toFixed(0)} ms of cpu)`);
  walled.stop();

  const hanging = realPool({ budgetMs: 200, watchIntervalMs: 50, createWorker: evalWorker(HANG_JOB) });
  const hangStart = performance.now();
  const hung = await hanging.run({});
  ok(hung.reason === 'replay_budget' && performance.now() - hangStart >= 2200 && performance.now() - hangStart < 8000, `a tick that never ends is stopped by the parent (${(performance.now() - hangStart).toFixed(0)} ms)`);
  hanging.stop();

  let attempts = 0;
  const mixed = realPool({ createWorker: () => (attempts++ === 0 ? evalWorker(EXIT_JOB)() : realWorker(REPLAY_WORKER_OPTIONS)()) });
  const retried = await mixed.run(fixtureReplay);
  ok(retried.ok && attempts === 2, 'a real worker that exits is retried once on a fresh worker');
  mixed.stop();
  const throwing = realPool({ createWorker: evalWorker(THROW_JOB) });
  const crashed = await throwing.run({});
  ok(crashed.reason === 'replay_crash', 'two real crashes give replay_crash');
  throwing.stop();
}

console.log('8) warm runtime opens no file');
{
  const { warmReplayRuntime, replayRun, unpackReplayPayload } = require('./replay-runtime.js');
  warmReplayRuntime();
  const unpacked = unpackReplayPayload(fixtureReplay);
  const touched = [];
  const names = ['readFileSync', 'openSync', 'existsSync', 'statSync', 'readdirSync'];
  const originals = names.map(name => fs[name]);
  names.forEach(name => { fs[name] = () => { touched.push(name); throw new Error('file access after warm'); }; });
  const run = replayRun({ frames: unpacked.header.frames, boot: unpacked.header.boot }, unpacked.records, {});
  names.forEach((name, index) => { fs[name] = originals[index]; });
  ok(run.ok && touched.length === 0, 'a replay after the warm function opens no file');
}

console.log('9) queue');
{
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const calls = [];
  const queue = createReplayQueue({ run: async replay => { calls.push(replay.name); await gate; return { ok: true, name: replay.name, cpuMs: 1 }; }, maxPending: 3 });
  const first = queue.submit({ nonce: 'a', ipKey: 'ip1', replay: { name: 'a' } });
  const second = queue.submit({ nonce: 'b', ipKey: 'ip2', replay: { name: 'b' } });
  const dropped = queue.submit({ nonce: 'c', ipKey: 'ip3', replay: { name: 'c' }, shouldRun: () => false });
  const refusal = job => { try { queue.submit(job); return null; } catch (error) { return error; } };
  ok(queue.position('a') === 0 && queue.position('b') === 1 && queue.position('c') === 2 && queue.position('zzz') === -1 && queue.size() === 3, 'positions: 0 running, 1.. waiting, -1 unknown');
  ok(refusal({ nonce: 'd', ipKey: 'ip1', replay: {} }).code === 'server_busy', 'a second job of the same ipKey is server_busy');
  ok(refusal({ nonce: 'e', ipKey: 'ip9', replay: {} }).code === 'server_busy', 'a job over the queue size is server_busy');
  release();
  const results = await Promise.all([first, second, dropped]);
  ok(results[0].name === 'a' && results[1].name === 'b' && calls.join() === 'a,b', 'jobs run one at a time in order');
  ok(results[2].ok === false && results[2].reason === 'replay_dropped' && results[2].cpuMs === 0, 'shouldRun false resolves replay_dropped without calling run');
  ok(queue.size() === 0 && queue.position('a') === -1, 'the queue is empty after the jobs');
  const faulty = createReplayQueue({ run: async replay => { if (replay.boom) throw new Error('x'); return { ok: true }; } });
  const throwingShouldRun = await faulty.submit({ nonce: 'f', replay: {}, shouldRun: () => { throw new Error('y'); } });
  const throwingRun = await faulty.submit({ nonce: 'g', replay: { boom: true } });
  const afterwards = await faulty.submit({ nonce: 'h', replay: {} });
  ok(throwingShouldRun.reason === 'replay_dropped' && throwingRun.reason === 'replay_dropped' && afterwards.ok && faulty.size() === 0, 'a throwing shouldRun or run frees the place and the next job still runs');
}

console.log(`\n${pass} passed, ${fail} failed (${((performance.now() - startedAt) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
