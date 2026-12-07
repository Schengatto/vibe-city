'use strict';

const leaderboard = require('./leaderboard');
const boards = require('./boards');
const arenas = require('./arenas');
require('./http-api');
const ghostStore = require('./ghost-store');
const { buildRaceCities } = require('./race-cities');
const { warmXmasHouseDoors } = require('./xmas-city');
require('./public-arena');
require('./validators');
require('./arena-api');
const stats = require('./stats-store');
require('./stats-api');
require('./sim-loader');
const { PORT, HOST, STATIC_DIR } = require('./server-config');
require('./server-build');
const { log } = require('./server-util');
require('./room-sim');
const { PUBLIC_ARENA } = require('./room-state');
const { installIdleArena } = require('./room-lifecycle');
const { server } = require('./http-server');
require('./socket-servers');
require('./profile-report');

if (PUBLIC_ARENA.enabled) installIdleArena();
server.listen(PORT, HOST, () => {
  log(`Vibe City server in ascolto su ${HOST}:${PORT}`
    + (STATIC_DIR ? ` · serve i file statici da ${STATIC_DIR}` : ' · solo WebSocket'));
  buildRaceCities();
  setImmediate(warmXmasHouseDoors);
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => shutdown(sig));
}
process.on('message', message => { if (message === 'shutdown') shutdown('ipc'); });
function shutdown(reason) { log('shutdown', reason); leaderboard.flush(); boards.flush(); arenas.flush(); stats.flush(); ghostStore.flush(); server.close(); process.exit(0); }
