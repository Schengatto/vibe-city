'use strict';

const { performance } = require('node:perf_hooks');
const { createRoomSim, accumulateSimTime } = require('./sim-loader');
const { SIM_HZ, SNAP_EVERY } = require('./server-config');

const PROFILE = !!process.env.SIM_PROFILE;
const PROFILE_MS = Number(process.env.SIM_PROFILE_MS) || 10_000;
const prof = { tickN: 0, tickSum: 0, tickMax: 0, genN: 0, genSum: 0, genMax: 0, lagN: 0, lagSum: 0, lagMax: 0 };
function profAdd(k, ms) { prof[k + 'N']++; prof[k + 'Sum'] += ms; if (ms > prof[k + 'Max']) prof[k + 'Max'] = ms; }
function makeSim(code, arenaJson) {
  if (!PROFILE) return createRoomSim(code, { arenaJson });
  const t0 = performance.now();
  const sim = createRoomSim(code, { arenaJson });
  profAdd('gen', performance.now() - t0);
  return sim;
}
function startSim(room) {
  if (!createRoomSim) return;
  try { room.sim = makeSim(room.code, room.arenaJson); }
  catch (e) { console.error('sim non avviata per', room.code, '—', e.message); room.sim = null; return; }
  room.sim.setPolice(room.police);
  room.simTick = 0;
  const STEP = 1000 / SIM_HZ;
  room.simAcc = 0;
  room.simLast = performance.now();
  room.simTimer = setInterval(() => {
    const t0 = PROFILE ? performance.now() : 0;
    const t = performance.now();
    room.simAcc = accumulateSimTime(room.simAcc, t - room.simLast);
    room.simLast = t;
    let doSnap = false;
    try {
      while (room.simAcc >= STEP) {
        room.sim.tick();
        room.simAcc -= STEP;
        if (++room.simTick % SNAP_EVERY === 0) doSnap = true;
      }
      if (doSnap) {
        for (const p of room.players.values()) {
          if (p.gone || !p.ws || p.ws.readyState !== 1) continue;
          const snap = room.sim.snapshotFor(p.id);
          if (snap) { snap.sc = room.sim.scores(); try { p.ws.send(JSON.stringify(snap)); } catch {} }
        }
        room.sim.clearFx();
      }
    } catch (e) { console.error('tick error', room.code, e.message); }
    if (PROFILE) profAdd('tick', performance.now() - t0);
  }, Math.round(1000 / SIM_HZ));
}
function stopSim(room) {
  clearInterval(room.simTimer); room.simTimer = null; room.sim = null;
}

module.exports = { PROFILE, PROFILE_MS, prof, profAdd, startSim, stopSim };
