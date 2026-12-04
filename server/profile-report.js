'use strict';

const { performance } = require('node:perf_hooks');
const { log } = require('./server-util');
const { PROFILE, PROFILE_MS, prof, profAdd } = require('./room-sim');
const { rooms } = require('./room-state');

if (PROFILE) {
  let last = performance.now();
  const lagTimer = setInterval(() => {
    const p = performance.now();
    const lag = (p - last) - 500;
    last = p;
    if (lag > 0) profAdd('lag', lag);
  }, 500);
  const reportTimer = setInterval(() => {
    const tickAvg = prof.tickN ? prof.tickSum / prof.tickN : 0;
    const lagAvg = prof.lagN ? prof.lagSum / prof.lagN : 0;
    const cpu = (prof.tickSum / PROFILE_MS) * 100;
    log('[profile]',
      `rooms=${rooms.size}`,
      `ticks=${prof.tickN}`,
      `tick(ms) avg=${tickAvg.toFixed(2)} max=${prof.tickMax.toFixed(1)}`,
      `cpu=${cpu.toFixed(1)}%`,
      `loop-lag(ms) avg=${lagAvg.toFixed(1)} max=${prof.lagMax.toFixed(1)}`,
      prof.genN ? `gen(ms) n=${prof.genN} avg=${(prof.genSum / prof.genN).toFixed(1)} max=${prof.genMax.toFixed(1)}` : 'gen=—');
    prof.tickN = prof.tickSum = prof.tickMax = 0;
    prof.genN = prof.genSum = prof.genMax = 0;
    prof.lagN = prof.lagSum = prof.lagMax = 0;
  }, PROFILE_MS);
  lagTimer.unref?.(); reportTimer.unref?.();
  log('profilazione attiva (SIM_PROFILE): report ogni', PROFILE_MS + 'ms');
}
