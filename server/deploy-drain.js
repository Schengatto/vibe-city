'use strict';

const DEFAULT_TIMEOUT_MS = 66 * 60_000;
const DEFAULT_POLL_MS = 15_000;
const HEALTH_TIMEOUT_MS = 10_000;
const REPLAY_DRAIN_MAX_MS = 12 * 60_000;

function isServerDrained(health) {
  if (!health || typeof health !== 'object') return true;
  return !(health.live > 0);
}

function replaysPendingOf(health) {
  const pending = health && Number(health.replaysPending);
  return pending > 0 ? pending : 0;
}

async function waitForDrain({ fetchHealth, sleep, now, log, timeoutMs = DEFAULT_TIMEOUT_MS, pollMs = DEFAULT_POLL_MS, replayMaxMs = REPLAY_DRAIN_MAX_MS }) {
  const deadline = now() + timeoutMs;
  let replayDeadline = null;
  for (;;) {
    const health = await fetchHealth().catch(() => null);
    const pending = replaysPendingOf(health);
    if (isServerDrained(health) && pending === 0) return 'drained';
    let waitMs = pollMs;
    if (isServerDrained(health)) {
      replayDeadline = replayDeadline === null ? now() + replayMaxMs : replayDeadline;
      if (now() >= replayDeadline) {
        log(`::warning::${pending} replay(s) still pending after the replay drain limit, restarting anyway`);
        return 'drained';
      }
      waitMs = Math.min(pollMs, replayDeadline - now());
    }
    if (now() + pollMs > deadline) return 'timeout';
    const arena = health.publicArena ? health.publicArena.state : 'off';
    log(`waiting: ${health.live} live match(es), ${pending} replay(s) pending, arena ${arena}`);
    await sleep(waitMs);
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
  if (outcome === 'timeout') console.log('::warning::matches or replays still pending after the drain timeout, restarting anyway');
  else console.log('no live matches, ready to restart');
}

if (require.main === module) runCli(process.argv[2], process.env);

module.exports = { isServerDrained, replaysPendingOf, waitForDrain, DEFAULT_TIMEOUT_MS, REPLAY_DRAIN_MAX_MS };
