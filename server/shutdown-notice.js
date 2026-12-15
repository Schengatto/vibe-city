'use strict';

const SHUTDOWN_CLOSE_CODE = 1012;
const SHUTDOWN_CLOSE_REASON = 'server restart';
const SHUTDOWN_FLUSH_MS = 500;
const OPEN_SOCKET_STATE = 1;

function notifyShutdown(gameSockets, hostLinkSockets = []) {
  const notice = JSON.stringify({ t: 'shutdown' });
  let notified = 0;
  for (const ws of gameSockets) {
    if (ws.readyState !== OPEN_SOCKET_STATE) continue;
    try { ws.send(notice); notified++; } catch {}
  }
  for (const ws of [...gameSockets, ...hostLinkSockets]) {
    try { ws.close(SHUTDOWN_CLOSE_CODE, SHUTDOWN_CLOSE_REASON); } catch {}
  }
  return notified;
}

module.exports = { notifyShutdown, SHUTDOWN_CLOSE_CODE, SHUTDOWN_FLUSH_MS };
