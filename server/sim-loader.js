'use strict';

let createRoomSim = null, accumulateSimTime = null;
try { ({ createRoomSim, accumulateSimTime } = require('./sim-runtime')); }
catch (e) { console.error('sim-runtime non caricato, resto in modalità relay (Fase 1):', e.message); }
if (createRoomSim) { try { createRoomSim('WARMUP'); } catch (e) { console.error('warmup sim fallito:', e.message); createRoomSim = null; } }

module.exports = { createRoomSim, accumulateSimTime };
