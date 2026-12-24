'use strict';

const leaderboard = require('./leaderboard');
const boards = require('./boards');
const arenas = require('./arenas');
require('./http-api');
const ghostStore = require('./ghost-store');
const { buildRaceCities } = require('./race-cities');
const { warmXmasHouseDoors } = require('./xmas-city');
const { warmShiftCity } = require('./shift-city');
require('./public-arena');
require('./validators');
require('./arena-api');
const stats = require('./stats-store');
const replayStats = require('./replay-stats');
const { replayPool } = require('./replay-pool');
require('./stats-api');
require('./sim-loader');
const { PORT, HOST, STATIC_DIR } = require('./server-config');
require('./server-build');
const { log } = require('./server-util');
require('./room-sim');
const { PUBLIC_ARENA } = require('./room-state');
const { installIdleArena } = require('./room-lifecycle');
const { server } = require('./http-server');
const { wss, hostLinkWss } = require('./socket-servers');
const { notifyShutdown, SHUTDOWN_FLUSH_MS } = require('./shutdown-notice');
require('./profile-report');

if (PUBLIC_ARENA.enabled) installIdleArena();
server.listen(PORT, HOST, () => {
  log(`Vibe City server in ascolto su ${HOST}:${PORT}`
    + (STATIC_DIR ? ` · serve i file statici da ${STATIC_DIR}` : ' · solo WebSocket'));
  buildRaceCities();
  setImmediate(warmXmasHouseDoors);
  setImmediate(warmShiftCity);
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => shutdown(sig));
}
process.on('message', message => { if (message === 'shutdown') shutdown('ipc'); });
let shuttingDown = false;
function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('shutdown', reason);
  leaderboard.flush(); boards.flush(); arenas.flush(); stats.flush(); ghostStore.flush();
  replayPool.stop();
  replayStats.flush();
  const notified = notifyShutdown([...wss.clients], [...hostLinkWss.clients]);
  log('shutdown notice sent to', notified, 'client(s)');
  server.close();
  setTimeout(() => { boards.flush(); replayStats.flush(); process.exit(0); }, notified ? SHUTDOWN_FLUSH_MS : 0);
}
