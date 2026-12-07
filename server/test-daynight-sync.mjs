import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readSource, readNetSource } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const serverUtil = require('./server-util.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function createClockWorld() {
  const world = vm.createContext({ Number });
  vm.runInContext('let netIsActive = false; const netActive = () => netIsActive; let matchElapsedFrames = 0;', world);
  vm.runInContext(readSource('net/net-day-clock.js'), world);
  return code => vm.runInContext(code, world);
}

{
  const run = createClockWorld();
  ok(run('matchElapsedFrames = 500; dayNightElapsedFrames(1000)') === 500, 'single player uses the local match frames');
  ok(run('netIsActive = true; dayNightElapsedFrames(1000)') === 500, 'multiplayer without a server sample falls back to the local frames');
  run('netSyncDayClock(36000, 1000)');
  ok(run('dayNightElapsedFrames(1000)') === 36000, 'multiplayer uses the server room clock');
  ok(run('dayNightElapsedFrames(1500)') === 36030, 'the server clock advances 60 frames per wall second');
  ok(run('matchElapsedFrames = 9; dayNightElapsedFrames(2000)') === 36060, 'local frame count does not move the multiplayer clock');
  run('netSyncDayClock(undefined, 3000)');
  ok(run('dayNightElapsedFrames(2000)') === 36060, 'a pong without the clock field keeps the last sample');
  run('netSyncDayClock(36120, 2000)');
  ok(run('dayNightElapsedFrames(2000)') === 36120, 'a new sample replaces the old one');
  run('netResetDayClock()');
  ok(run('dayNightElapsedFrames(2000)') === 9, 'leaving the room drops the server clock');
}

{
  const lateJoiner = createClockWorld();
  const veteran = createClockWorld();
  lateJoiner('netIsActive = true; matchElapsedFrames = 0; netSyncDayClock(20000, 5000)');
  veteran('netIsActive = true; matchElapsedFrames = 19000; netSyncDayClock(20000, 70000)');
  ok(lateJoiner('dayNightElapsedFrames(9000)') === veteran('dayNightElapsedFrames(74000)'), 'two clients with different local frames and clocks agree on the room time');
}

{
  const realNow = Date.now;
  Date.now = () => 100_000;
  const room = { startAt: 90_000 };
  ok(serverUtil.roomElapsedFrames(room) === 600, 'room elapsed frames count 60 per wall second since startAt');
  ok(serverUtil.roomElapsedFrames({ startAt: 110_000 }) === 0, 'room elapsed frames never go negative');
  const pong = serverUtil.pongFor({ t: 'ping', c: 12.5 }, room);
  ok(pong.t === 'pong' && pong.c === 12.5 && pong.e === 600, 'pong of a player in a room carries the room clock');
  ok(!('e' in serverUtil.pongFor({ t: 'ping', c: 1 })), 'pong outside a room has no room clock');
  Date.now = realNow;
}

{
  const roomJoin = readSource('../server/room-join.js');
  const handshakes = roomJoin.match(/t: 'ok',[^}]*\}/g) || [];
  ok(handshakes.length === 2 && handshakes.every(body => body.includes('elapsed: roomElapsedFrames(room)')), 'new and resumed join handshakes carry the room clock');
  const sockets = readSource('../server/socket-servers.js');
  ok(sockets.includes('pongFor(m, ws._room)'), 'the socket ping handler passes the room to pongFor');
  const netSource = readNetSource();
  ok(netSource.includes('netSyncDayClock(m.elapsed, performance.now())'), 'join handshake seeds the day clock');
  ok(netSource.includes("case 'pong': netStatsOnPong(net.stats, m.c, performance.now()); netSyncDayClock(m.e, performance.now());"), 'every pong resyncs the day clock');
  ok(/function netShutdown\(\)[\s\S]*?netResetDayClock\(\);/.test(netSource), 'netShutdown resets the day clock');
  ok(readSource('world/daynight.js').includes('dayCycleFrame(dayNightElapsedFrames(performance.now()))'), 'drawDayNight reads the synced day clock');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
