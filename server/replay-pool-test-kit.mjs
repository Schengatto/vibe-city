import fs from 'node:fs';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
const { encodeInputs, REPLAY_KIND, replayBytesToBase64Url } = loadPureScript('race/replay-pack.js', ['encodeInputs', 'REPLAY_KIND', 'replayBytesToBase64Url']);

export { REPLAY_KIND };
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/replay-taxi.json', import.meta.url), 'utf8'));
export const fixtureReplay = fixture.replay;
export const fixtureExpect = fixture.expect;

export const replayWithInputs = bytes => ({ ...fixtureReplay, inputs: replayBytesToBase64Url(zlib.deflateRawSync(bytes)) });
export const replayWithRecords = records => replayWithInputs(encodeInputs(records));

export class FakeWorker extends EventEmitter {
  constructor(behavior) {
    super();
    Object.assign(this, { behavior, posted: [], terminated: 0, unrefs: 0, cpuMicros: 0 });
    setImmediate(() => { if (!behavior.silentStart) this.emit('message', { type: 'ready' }); });
  }
  postMessage(message) { this.posted.push(message); if (this.behavior.onJob) this.behavior.onJob(this, message); }
  terminate() { this.terminated++; return Promise.resolve(0); }
  unref() { this.unrefs++; }
  ref() {}
  cpuUsage() { return this.behavior.cpuUsage ? this.behavior.cpuUsage(this) : Promise.resolve({ user: 0, system: 0 }); }
}

export function fakeFactory(...behaviors) {
  const created = [];
  const createWorker = () => {
    const worker = new FakeWorker(behaviors[Math.min(created.length, behaviors.length - 1)]);
    created.push(worker);
    return worker;
  };
  return { createWorker, created };
}

export const answerWith = result => (worker, message) => setImmediate(() => worker.emit('message', { type: 'result', jobId: message.jobId, result }));
export const failWith = event => (worker) => setImmediate(() => event === 'exit' ? worker.emit('exit', 1) : worker.emit('error', new Error('boom')));
export const rampingCpu = stepMicros => worker => { worker.cpuMicros += stepMicros; return Promise.resolve({ user: worker.cpuMicros, system: 0 }); };
export const fixedCpu = micros => () => Promise.resolve({ user: micros, system: 0 });
export const okResult = { ok: true, hashes: [1], score: 5, runEnd: 'time', ticks: 10, cpuMs: 7 };

const WORKER_PREAMBLE = "const { parentPort } = require('node:worker_threads'); parentPort.postMessage({ type: 'ready' });";
export const evalWorker = onJob => () => new Worker(`${WORKER_PREAMBLE} parentPort.on('message', () => { ${onJob} });`, { eval: true });
const REPLAY_WORKER_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'replay-worker.js');
export const realWorker = options => () => new Worker(REPLAY_WORKER_PATH, options);
export const HANG_JOB = 'for (;;) {}';
export const EXIT_JOB = 'process.exit(3);';
export const THROW_JOB = "throw new Error('boom');";
