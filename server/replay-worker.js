'use strict';

const { parentPort } = require('node:worker_threads');
const { lowerWorkerPriority } = require('./replay-priority');

lowerWorkerPriority();

const { warmReplayRuntime, replayRun, unpackReplayPayload } = require('./replay-runtime');

const MICROSECONDS_PER_MS = 1000;

function threadCpuMs() {
  const usage = process.threadCpuUsage();
  return (usage.user + usage.system) / MICROSECONDS_PER_MS;
}

const failure = (reason, detail, cpuMs) => ({ ok: false, reason, detail, cpuMs });

function replayOutcome({ replay, budgetMs }) {
  const baselineMs = threadCpuMs();
  const unpacked = unpackReplayPayload(replay);
  if (!unpacked.ok) return failure(unpacked.reason, unpacked.detail, threadCpuMs() - baselineMs);
  const header = { frames: unpacked.header.frames, boot: unpacked.header.boot };
  const run = replayRun(header, unpacked.records, { cpuMs: threadCpuMs, startedAt: baselineMs, budgetMs });
  const cpuMs = threadCpuMs() - baselineMs;
  if (!run.ok) return failure(run.reason, run.detail, cpuMs);
  return { ok: true, hashes: run.hashes, score: run.score, runEnd: run.runEnd, ticks: run.ticks, cpuMs };
}

function safeOutcome(job) {
  try {
    return replayOutcome(job);
  } catch (error) {
    return failure('replay_error', String(error && error.message), 0);
  }
}

parentPort.on('message', message => {
  if (message.type === 'job') parentPort.postMessage({ type: 'result', jobId: message.jobId, result: safeOutcome(message) });
});

warmReplayRuntime();
parentPort.postMessage({ type: 'ready' });
