import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isServerDrained, waitForDrain } = require('./deploy-drain.js');

let failures = 0;
const ok = (cond, msg) => { console.log('  ' + (cond ? 'OK ' : 'FAIL ') + msg); if (!cond) failures++; };

const idleArena = { code: 'PARENA', state: 'idle', players: 0 };
const runningArena = { code: 'PARENA', state: 'running', players: 2 };

console.log('\n1) isServerDrained');
ok(isServerDrained({ live: 0, publicArena: idleArena }), 'no live rooms and idle arena is drained');
ok(isServerDrained({ live: 0, publicArena: null }), 'no live rooms and no arena is drained');
ok(!isServerDrained({ live: 1, publicArena: idleArena }), 'a live room is not drained');
ok(!isServerDrained({ live: 0, publicArena: runningArena }), 'a running arena round is not drained');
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

const unreachable = fakeClock([new Error('ECONNREFUSED')]);
ok(await waitForDrain({ ...unreachable.deps, timeoutMs: 60_000, pollMs: 10_000 }) === 'drained', 'unreachable server does not block the deploy');
ok(unreachable.sleeps.length === 0, 'no wait when the server is unreachable');

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall deploy drain checks passed');
