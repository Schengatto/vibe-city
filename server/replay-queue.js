'use strict';

const REPLAY_QUEUE_MAX = 32;

const droppedResult = detail => ({ ok: false, reason: 'replay_dropped', detail, cpuMs: 0 });
const serverBusy = () => Object.assign(new Error('server_busy'), { code: 'server_busy' });

function createReplayQueue({ run, maxPending = REPLAY_QUEUE_MAX }) {
  const waiting = [];
  const inFlightKeys = new Set();
  let running = null;
  let pumping = false;

  const size = () => waiting.length + (running ? 1 : 0);

  function position(nonce) {
    if (running && running.nonce === nonce) return 0;
    const index = waiting.findIndex(entry => entry.nonce === nonce);
    return index < 0 ? -1 : index + 1;
  }

  async function execute(entry) {
    try {
      if (entry.shouldRun && !(await entry.shouldRun())) return droppedResult('should_run_false');
    } catch {
      return droppedResult('should_run_failed');
    }
    try {
      return await run(entry.replay);
    } catch {
      return droppedResult('run_failed');
    }
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    while (waiting.length) {
      running = waiting.shift();
      const entry = running;
      const result = await execute(entry);
      running = null;
      inFlightKeys.delete(entry.ipKey);
      entry.resolve(result);
    }
    pumping = false;
  }

  function submit({ nonce, ipKey, replay, shouldRun }) {
    if (size() >= maxPending || (ipKey !== undefined && inFlightKeys.has(ipKey))) throw serverBusy();
    if (ipKey !== undefined) inFlightKeys.add(ipKey);
    return new Promise(resolve => {
      waiting.push({ nonce, ipKey, replay, shouldRun, resolve });
      pump();
    });
  }

  return { submit, position, size };
}

module.exports = { createReplayQueue, REPLAY_QUEUE_MAX };
