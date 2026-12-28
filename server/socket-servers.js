'use strict';

const { WebSocketServer } = require('ws');
const {
  HOST_MODE, HOST_LINK_PATH, HOST_LINK_MAX_PAYLOAD, HOST_LINK_HELLO_MS, HOST_LINK_MESSAGE_BURST,
  HOST_LINK_PING_MS, SNAPSHOT_FRAME_BYTE, HEARTBEAT_MS, MAX_PAYLOAD,
} = require('./server-config');
const { now, sendRaw, pongFor } = require('./server-util');
const {
  pingHostLinks, onHostLinkHello, withinHostLinkRate, onHostLinkMessage, onHostLinkClose,
} = require('./host-link');
const { removeFromQueue, onQueueDisconnect } = require('./room-queue');
const { handleCreate, handleJoin } = require('./room-join');
const { staleCityGenReply } = require('./city-gen-version');
const { onGameMessage, onDisconnect } = require('./game-messages');
const { noteHeard } = require('./reachability');
const { server } = require('./http-server');
const { clientIp } = require('./http-api');

const perMessageDeflate = {
  threshold: 256,
  zlibDeflateOptions: { level: 3, memLevel: 8 },
  clientNoContextTakeover: true, serverNoContextTakeover: false,
  concurrencyLimit: 10,
};
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate });
const hostLinkWss = new WebSocketServer({
  noServer: true, maxPayload: HOST_LINK_MAX_PAYLOAD,
  perMessageDeflate: { ...perMessageDeflate, clientNoContextTakeover: false },
});

function requestPathname(req) {
  try { return new URL(req.url, 'http://localhost').pathname; } catch { return ''; }
}
function notePlayerHeard(ws) {
  const player = ws._room?.players.get(ws._pid);
  if (player && player.ws === ws) noteHeard(player);
}
function rejectUpgrade(socket) {
  try { socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); } catch {}
  socket.destroy();
}
server.on('upgrade', (req, socket, head) => {
  const target = requestPathname(req) === HOST_LINK_PATH ? (HOST_MODE ? hostLinkWss : null) : wss;
  if (!target) { rejectUpgrade(socket); return; }
  target.handleUpgrade(req, socket, head, ws => target.emit('connection', ws, req));
});

hostLinkWss.on('connection', ws => {
  ws.isAlive = true;
  ws._rateTokens = HOST_LINK_MESSAGE_BURST;
  ws._rateCheckedAt = now();
  const helloTimer = setTimeout(() => { if (!ws._hostRoom) ws.terminate(); }, HOST_LINK_HELLO_MS);
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data, isBinary) => {
    const binaryAllowed = ws._hostRoom && data[0] === SNAPSHOT_FRAME_BYTE;
    if ((isBinary && !binaryAllowed) || !withinHostLinkRate(ws)) { ws.terminate(); return; }
    if (ws._hostRoom) onHostLinkMessage(ws, data, isBinary);
    else onHostLinkHello(ws, data);
  });
  ws.on('close', code => { clearTimeout(helloTimer); onHostLinkClose(ws, code); });
  ws.on('error', () => onHostLinkClose(ws, 'error'));
});

wss.on('connection', (ws, req) => {
  ws.isAlive = true;
  ws._ip = clientIp(req);
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    notePlayerHeard(ws);
    if (m.t === 'ping') { sendRaw(ws, pongFor(m, ws._room)); return; }
    if (!ws._pid) {
      const staleGenReply = staleCityGenReply(m);
      if (staleGenReply) sendRaw(ws, staleGenReply);
      else if (m.t === 'create') handleCreate(ws, m);
      else if (m.t === 'join') handleJoin(ws, m);
      else if (m.t === 'unqueue') { removeFromQueue(ws); try { ws.close(); } catch {} }
      else if (m.t !== 'hostlink') ws.close();
      return;
    }
    onGameMessage(ws, m);
  });
  ws.on('close', code => { onQueueDisconnect(ws); onDisconnect(ws, code); });
  ws.on('error', () => { onQueueDisconnect(ws); onDisconnect(ws, 'error'); });
});

const heartbeat = setInterval(() => {
  for (const ws of [...wss.clients, ...hostLinkWss.clients]) {
    if (ws.isAlive === false) { try { ws.terminate(); } catch {} continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, HEARTBEAT_MS);
const hostLinkPingTimer = HOST_MODE ? setInterval(pingHostLinks, HOST_LINK_PING_MS) : null;
wss.on('close', () => { clearInterval(heartbeat); clearInterval(hostLinkPingTimer); });

module.exports = { wss, hostLinkWss };
