'use strict';

const DEFAULT_TIMEOUT_MS = 35 * 60_000;
const DEFAULT_POLL_MS = 15_000;
const HEALTH_TIMEOUT_MS = 10_000;

function isServerDrained(health) {
  if (!health || typeof health !== 'object') return true;
  const arenaRunning = !!health.publicArena && health.publicArena.state === 'running';
  return !(health.live > 0) && !arenaRunning;
}

async function waitForDrain({ fetchHealth, sleep, now, log, timeoutMs = DEFAULT_TIMEOUT_MS, pollMs = DEFAULT_POLL_MS }) {
  const deadline = now() + timeoutMs;
  for (;;) {
    const health = await fetchHealth().catch(() => null);
    if (isServerDrained(health)) return 'drained';
    if (now() + pollMs > deadline) return 'timeout';
    log(`waiting: ${health.live} live match(es), arena ${health.publicArena ? health.publicArena.state : 'off'}`);
    await sleep(pollMs);
  }
}

async function fetchHealthJson(healthUrl) {
  const response = await fetch(healthUrl, { cache: 'no-store', signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

async function runCli(healthUrl, env) {
  const outcome = await waitForDrain({
    fetchHealth: () => fetchHealthJson(healthUrl),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    now: Date.now,
    log: message => console.log(message),
    timeoutMs: Number(env.DRAIN_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
    pollMs: Number(env.DRAIN_POLL_MS) || DEFAULT_POLL_MS,
  });
  if (outcome === 'timeout') console.log('::warning::matches still live after the drain timeout, restarting anyway');
  else console.log('no live matches, ready to restart');
}

if (require.main === module) runCli(process.argv[2], process.env);

module.exports = { isServerDrained, waitForDrain };
