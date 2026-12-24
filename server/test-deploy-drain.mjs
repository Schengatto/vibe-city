import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isServerDrained, waitForDrain, replaysPendingOf, DEFAULT_TIMEOUT_MS, REPLAY_DRAIN_MAX_MS } = require('./deploy-drain.js');
const { MAX_ROOM_MS } = require('./server-config.js');
const { readFileSync } = require('node:fs');

let failures = 0;
const ok = (cond, msg) => { console.log('  ' + (cond ? 'OK ' : 'FAIL ') + msg); if (!cond) failures++; };

const idleArena = { code: 'PARENA', state: 'idle', players: 0 };
const runningArena = { code: 'PARENA', state: 'running', players: 2 };

console.log('\n1) isServerDrained');
ok(isServerDrained({ live: 0, publicArena: idleArena }), 'no live rooms and idle arena is drained');
ok(isServerDrained({ live: 0, publicArena: null }), 'no live rooms and no arena is drained');
ok(!isServerDrained({ live: 1, publicArena: idleArena }), 'a live room is not drained');
ok(isServerDrained({ live: 0, publicArena: runningArena }), 'a running arena round does not block the deploy');
ok(!isServerDrained({ live: 1, publicArena: runningArena }), 'a live private room still blocks the deploy');
const lifecycleSource = readFileSync(new URL('./room-lifecycle.js', import.meta.url), 'utf8');
ok(/function liveRooms\(\) \{[^}]*if \(!r\.ended && !r\.alwaysOn\) n\+\+;/.test(lifecycleSource), 'the live room count leaves the public arena out');
ok(isServerDrained(null), 'unreachable health counts as drained');

function fakeClock(healthSequence) {
  let clockMs = 0;
  const sleeps = [];
  const logs = [];
  let call = 0;
  return {
    sleeps, logs,
    deps: {
      fetchHealth: async () => {
        const next = healthSequence[Math.min(call++, healthSequence.length - 1)];
        if (next instanceof Error) throw next;
        return next;
      },
      sleep: async ms => { sleeps.push(ms); clockMs += ms; },
      now: () => clockMs,
      log: message => logs.push(message),
    },
  };
}

console.log('\n2) waitForDrain');
const drainsLater = fakeClock([{ live: 2, publicArena: idleArena }, { live: 1, publicArena: runningArena }, { live: 0, publicArena: idleArena }]);
ok(await waitForDrain({ ...drainsLater.deps, timeoutMs: 60_000, pollMs: 10_000 }) === 'drained', 'waits until the rooms end');
ok(drainsLater.sleeps.length === 2 && drainsLater.logs.length === 2, `polled twice before draining (${drainsLater.sleeps.length})`);

const neverDrains = fakeClock([{ live: 1, publicArena: idleArena }]);
ok(await waitForDrain({ ...neverDrains.deps, timeoutMs: 35_000, pollMs: 10_000 }) === 'timeout', 'gives up at the timeout');
ok(neverDrains.sleeps.reduce((sum, ms) => sum + ms, 0) <= 35_000, 'never sleeps past the timeout');

const arenaOnly = fakeClock([{ live: 0, publicArena: runningArena }]);
ok(await waitForDrain({ ...arenaOnly.deps, timeoutMs: 60_000, pollMs: 10_000 }) === 'drained' && arenaOnly.sleeps.length === 0, 'a running arena with no live rooms drains at once');

console.log('\n3) timeouts');
ok(DEFAULT_TIMEOUT_MS === 66 * 60_000 && DEFAULT_TIMEOUT_MS > MAX_ROOM_MS, `the drain waits out the longest room (${DEFAULT_TIMEOUT_MS / 60_000} min > ${MAX_ROOM_MS / 60_000} min)`);
const deployJobTimeout = Number(readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8').match(/timeout-minutes: (\d+)\r?\n\s+environment: production/)?.[1]);
ok(deployJobTimeout >= 85 && deployJobTimeout * 60_000 > DEFAULT_TIMEOUT_MS, `the deploy job outlives the drain (${deployJobTimeout} min)`);

const unreachable = fakeClock([new Error('ECONNREFUSED')]);
ok(await waitForDrain({ ...unreachable.deps, timeoutMs: 60_000, pollMs: 10_000 }) === 'drained', 'unreachable server does not block the deploy');
ok(unreachable.sleeps.length === 0, 'no wait when the server is unreachable');

console.log('\n4) replays pending');
const idle = { live: 0, publicArena: idleArena };
ok(isServerDrained({ ...idle, replaysPending: 5 }), 'isServerDrained keeps its meaning: replays do not count as live rooms');
ok(replaysPendingOf({ replaysPending: 3 }) === 3 && replaysPendingOf({}) === 0 && replaysPendingOf(null) === 0 && replaysPendingOf({ replaysPending: 'x' }) === 0 && replaysPendingOf({ replaysPending: -2 }) === 0, 'a missing, invalid or negative field reads as 0');
ok(REPLAY_DRAIN_MAX_MS === 12 * 60_000, 'the replay wait is 12 minutes');
const oldServer = fakeClock([idle]);
ok(await waitForDrain({ ...oldServer.deps, timeoutMs: 60_000, pollMs: 10_000 }) === 'drained' && oldServer.sleeps.length === 0, 'a server without the field drains at once');
const replaysFinish = fakeClock([{ ...idle, replaysPending: 3 }, { ...idle, replaysPending: 1 }, { ...idle, replaysPending: 0 }]);
ok(await waitForDrain({ ...replaysFinish.deps, timeoutMs: 3_600_000, pollMs: 10_000 }) === 'drained' && replaysFinish.sleeps.length === 2, 'waits until the replays finish');
ok(/3 replay\(s\) pending/.test(replaysFinish.logs[0]) && /1 replay\(s\) pending/.test(replaysFinish.logs[1]), 'the waiting log prints the replay count');
const replaysStuck = fakeClock([{ ...idle, replaysPending: 2 }]);
ok(await waitForDrain({ ...replaysStuck.deps, timeoutMs: 3_600_000, pollMs: 60_000 }) === 'drained', 'gives up on replays at the limit');
const stuckWaited = replaysStuck.sleeps.reduce((sum, ms) => sum + ms, 0);
ok(stuckWaited === REPLAY_DRAIN_MAX_MS, `waited exactly the 12 minutes (${stuckWaited / 60_000} min)`);
ok(/^::warning::2 replay\(s\) still pending/.test(replaysStuck.logs[replaysStuck.logs.length - 1]), 'a warning names the replays still pending');
const shortTotal = fakeClock([{ ...idle, replaysPending: 2 }]);
ok(await waitForDrain({ ...shortTotal.deps, timeoutMs: 300_000, pollMs: 60_000 }) === 'timeout', 'the total limit still ends the wait before the replay limit');
ok(shortTotal.sleeps.reduce((sum, ms) => sum + ms, 0) <= 300_000, 'never sleeps past the total limit');
const liveThenReplays = fakeClock([{ live: 1, publicArena: idleArena, replaysPending: 4 }, { live: 1, publicArena: idleArena, replaysPending: 4 }, { ...idle, replaysPending: 4 }]);
ok(await waitForDrain({ ...liveThenReplays.deps, timeoutMs: 3_600_000, pollMs: 60_000 }) === 'drained', 'rooms first, then replays');
ok(liveThenReplays.sleeps.reduce((sum, ms) => sum + ms, 0) === 2 * 60_000 + REPLAY_DRAIN_MAX_MS, 'the 12 minutes start at the first reading with no live room');
const restartedMatch = fakeClock([{ ...idle, replaysPending: 4 }, ...Array(15).fill({ live: 1, publicArena: idleArena, replaysPending: 4 }), { ...idle, replaysPending: 0 }]);
ok(await waitForDrain({ ...restartedMatch.deps, timeoutMs: 3_600_000, pollMs: 60_000 }) === 'drained', 'a match that starts during the replay wait is still drained');
ok(restartedMatch.sleeps.every(ms => ms === 60_000), 'a live match after the replay limit never turns the wait into a busy loop');

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall deploy drain checks passed');
