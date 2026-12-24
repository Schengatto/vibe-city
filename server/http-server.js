'use strict';

const http = require('node:http');
const { monitorEventLoopDelay, PerformanceObserver } = require('node:perf_hooks');
const leaderboard = require('./leaderboard');
const { handleApi } = require('./http-api');
const { STATIC_DIR, MAX_ROOMS } = require('./server-config');
const { rooms, queue } = require('./room-state');
const { activeCount, liveRooms, publicArenaHealth } = require('./room-lifecycle');
const { publicRoomList } = require('./public-rooms');
const { serveStatic } = require('./static-files');
const { pendingReplayCount } = require('./replay-flow');

const EVENT_LOOP_WINDOW_MS = 10_000;
const eventLoopDelay = monitorEventLoopDelay({ resolution: 10 });
eventLoopDelay.enable();
let gcPauseMaxMs = 0;
let gcPauseTotalMs = 0;
new PerformanceObserver(list => {
  for (const entry of list.getEntries()) {
    gcPauseMaxMs = Math.max(gcPauseMaxMs, entry.duration);
    gcPauseTotalMs += entry.duration;
  }
}).observe({ entryTypes: ['gc'] });
const nanosecondsToMs = nanoseconds => Math.round(nanoseconds / 1e5) / 10;
const roundMs = milliseconds => Math.round(milliseconds * 10) / 10;
let eventLoopReport = { p50: 0, p99: 0, max: 0, gcMax: 0, gcTotal: 0 };
setInterval(() => {
  eventLoopReport = {
    p50: nanosecondsToMs(eventLoopDelay.percentile(50)),
    p99: nanosecondsToMs(eventLoopDelay.percentile(99)),
    max: nanosecondsToMs(eventLoopDelay.max),
    gcMax: roundMs(gcPauseMaxMs),
    gcTotal: roundMs(gcPauseTotalMs),
  };
  eventLoopDelay.reset();
  gcPauseMaxMs = 0;
  gcPauseTotalMs = 0;
}, EVENT_LOOP_WINDOW_MS).unref();

const server = http.createServer((req, res) => {
  const [route, qs] = req.url.split('?');
  if (route === '/health') {
    const players = [...rooms.values()].reduce((n, r) => n + activeCount(r), 0);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, live: liveRooms(), max: MAX_ROOMS,
                             queue: queue.length, players, loop: eventLoopReport, publicArena: publicArenaHealth(),
                             replaysPending: pendingReplayCount() }));
    return;
  }
  if (route === '/leaderboard') {
    const limit = Number(new URLSearchParams(qs || '').get('limit')) || 20;
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8',
                         'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify(leaderboard.snapshot(limit)));
    return;
  }
  if (route === '/rooms') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8',
                         'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ rooms: publicRoomList() }));
    return;
  }
  if (handleApi(req, res)) return;
  if (STATIC_DIR && (req.method === 'GET' || req.method === 'HEAD')) { serveStatic(req, res); return; }
  res.writeHead(404); res.end();
});

module.exports = { server };
