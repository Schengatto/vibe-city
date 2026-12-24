'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');

const REPLAY_CPU_BUDGET_MS = 20000;
const REPLAY_WALL_LIMIT_MS = 120000;
const REPLAY_WORKER_JOBS = 20;
const REPLAY_WATCH_INTERVAL_MS = 1000;
const PARENT_KILL_GRACE_MS = 2000;
const MICROSECONDS_PER_MS = 1000;
const REPLAY_WORKER_PATH = path.join(__dirname, 'replay-worker.js');
const REPLAY_WORKER_OPTIONS = Object.freeze({ env: {}, resourceLimits: { maxOldGenerationSizeMb: 256, stackSizeMb: 4 } });
const WORKER_REPLACING_REASONS = new Set(['replay_budget', 'replay_error', 'replay_crash', 'replay_load']);

const failure = (reason, detail, cpuMs = 0) => ({ ok: false, reason, detail, cpuMs });
const cpuMsOf = usage => (usage.user + usage.system) / MICROSECONDS_PER_MS;
const describe = error => String(error && error.message);
const createDefaultWorker = () => new Worker(REPLAY_WORKER_PATH, REPLAY_WORKER_OPTIONS);

function createReplayPool({ createWorker = createDefaultWorker, budgetMs = REPLAY_CPU_BUDGET_MS, wallLimitMs = REPLAY_WALL_LIMIT_MS, workerJobs = REPLAY_WORKER_JOBS, watchIntervalMs = REPLAY_WATCH_INTERVAL_MS } = {}) {
  let slot = null;
  let stopped = false;
  let nextJobId = 1;
  let tail = Promise.resolve();

  function readCpuMs(target) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('cpu_reading_timeout')), watchIntervalMs);
      Promise.resolve().then(() => target.worker.cpuUsage()).then(cpuMsOf).then(resolve, reject).finally(() => clearTimeout(timer));
    });
  }

  function retire(target) {
    if (target.retired) return;
    target.retired = true;
    if (slot === target) slot = null;
    Promise.resolve().then(() => target.worker.terminate()).catch(() => {});
  }

  function settle(target, job, result) {
    if (job.settled) return;
    job.settled = true;
    clearTimeout(job.wallTimer);
    clearInterval(job.watchTimer);
    if (target.job === job) target.job = null;
    if (result.reason !== 'replay_shape') target.jobs++;
    if (WORKER_REPLACING_REASONS.has(result.reason) || target.jobs >= workerJobs) retire(target);
    else if (target.worker.unref) target.worker.unref();
    job.resolve(result);
  }

  function watch(target, job) {
    if (job.reading) return;
    job.reading = true;
    readCpuMs(target).then(now => {
      job.reading = false;
      job.lastCpuMs = now - job.baselineMs;
      if (!job.settled && job.lastCpuMs >= budgetMs + PARENT_KILL_GRACE_MS) settle(target, job, failure('replay_budget', 'parent_cpu', job.lastCpuMs));
    }, () => { job.reading = false; });
  }

  function onWallLimit(target, job) {
    if (job.settled) return;
    clearInterval(job.watchTimer);
    readCpuMs(target).then(now => (job.baselineMs === null ? job.lastCpuMs : now - job.baselineMs), () => job.lastCpuMs).then(cpuMs => {
      const reason = cpuMs >= budgetMs ? 'replay_budget' : 'replay_load';
      settle(target, job, failure(reason, 'wall_limit', cpuMs));
    });
  }

  function postJob(target, job) {
    try {
      target.worker.postMessage({ type: 'job', jobId: job.id, replay: job.replay, budgetMs });
      return true;
    } catch (error) {
      settle(target, job, failure('replay_shape', 'post: ' + describe(error)));
      return false;
    }
  }

  function startJob(target, job) {
    job.started = true;
    readCpuMs(target).then(baselineMs => baselineMs, () => null).then(baselineMs => {
      if (job.settled) return;
      job.baselineMs = baselineMs;
      if (postJob(target, job) && baselineMs !== null) job.watchTimer = setInterval(() => watch(target, job), watchIntervalMs);
    });
  }

  function onMessage(target, message) {
    if (target.retired || !message) return;
    const job = target.job;
    if (message.type === 'ready') {
      target.ready = true;
      if (job && !job.started) startJob(target, job);
      return;
    }
    if (message.type === 'result' && job && message.jobId === job.id) settle(target, job, { ...message.result, cpuMs: message.result.cpuMs ?? job.lastCpuMs });
  }

  function onWorkerLost(target, detail) {
    if (target.retired) return;
    if (target.job) settle(target, target.job, failure('replay_crash', detail, target.job.lastCpuMs));
    retire(target);
  }

  function spawn() {
    const target = { worker: createWorker(), ready: false, retired: false, jobs: 0, job: null };
    target.worker.on('message', message => onMessage(target, message));
    target.worker.on('error', error => onWorkerLost(target, 'worker_error: ' + describe(error)));
    target.worker.on('exit', code => onWorkerLost(target, 'worker_exit: ' + code));
    return target;
  }

  function attempt(replay) {
    if (!slot) slot = spawn();
    const target = slot;
    if (target.worker.ref) target.worker.ref();
    return new Promise(resolve => {
      const job = { id: nextJobId++, replay, resolve, settled: false, started: false, reading: false, baselineMs: null, lastCpuMs: 0 };
      target.job = job;
      job.wallTimer = setTimeout(() => onWallLimit(target, job), wallLimitMs);
      if (target.ready) startJob(target, job);
    });
  }

  async function safeAttempt(replay) {
    try {
      return await attempt(replay);
    } catch (error) {
      return failure('replay_crash', 'spawn: ' + describe(error));
    }
  }

  async function runWithRetry(replay) {
    if (stopped) return failure('replay_load', 'stopped');
    const first = await safeAttempt(replay);
    if (first.reason !== 'replay_crash' || stopped) return first;
    return safeAttempt(replay);
  }

  function run(replay) {
    const result = tail.then(() => runWithRetry(replay));
    tail = result.then(() => {}, () => {});
    return result;
  }

  function stop() {
    stopped = true;
    const target = slot;
    if (!target) return;
    if (target.job) settle(target, target.job, failure('replay_load', 'stopped', target.job.lastCpuMs));
    retire(target);
  }

  return { run, stop };
}

let sharedPool = null;
const lazyPool = () => sharedPool || (sharedPool = createReplayPool());
const replayPool = { run: replay => lazyPool().run(replay), stop: () => lazyPool().stop() };

module.exports = { createReplayPool, replayPool, REPLAY_CPU_BUDGET_MS, REPLAY_WALL_LIMIT_MS, REPLAY_WORKER_JOBS, REPLAY_WORKER_OPTIONS, REPLAY_WATCH_INTERVAL_MS };
