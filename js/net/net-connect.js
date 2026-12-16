const NET_SHIRTS = ['#e0533a', '#3a72d2', '#37a05a', '#c9a227', '#8a3ad2', '#e06a2a', '#2ab0b0', '#d94a90', '#8bc34a', '#f4f1e6', '#a0522d', '#7a1f2b'];

const net = {
  mode: null,
  sock: null,
  url: null,
  players: new Map(),
  myId: null, token: null,
  hostId: null,
  pass: '', maxPlayers: 4,
  hello: null, rejoin: null, _open: null,
  clockLeft: null,
  reconnT: null, reconnDelay: 0, wantOpen: false, dropped: false,
  qtoken: null,
  queue: null,
  queueT: null,
  wake: null,
  kills: 0, deaths: 0, score: 0, streak: 0, bounty: 0,
  lastHitBy: null, lastHitT: -9999,
  looseCars: new Map(),
  carSeq: 0,
  remoteCops: new Map(),
  copSeq: 0,
  authoritative: false,
  snap: null,
  lastSnapTick: -1,
  snapshotRing: new Map(),
  snapshotAckTick: null,
  trainOffset: null, trainOffsetTarget: 0, trainSlewFrame: 0,
  inSeq: 0,
  firePending: false, enterEdge: false, hornEdge: false, weaponReq: null, vestReq: false, oilReq: false,
  wcars: new Map(), wpeds: new Map(),
  wbullets: [], wrockets: [],
  predBullets: [], predictedShots: [],
};
const netActive = () => net.mode !== null;

const NET_PROD_SERVER = '';
function netServerUrl() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  const meta = document.querySelector('meta[name="vc-server"]');
  if (meta && meta.content.trim()) return meta.content.trim();
  if (window.VIBE_CITY_SERVER) return window.VIBE_CITY_SERVER;
  const h = location.hostname;
  if (!h || h === 'localhost' || h === '127.0.0.1') return 'ws://' + (h || 'localhost') + ':8787';
  return NET_PROD_SERVER || null;
}

function netRankLevel(value) {
  return Number.isInteger(value) ? Math.max(0, Math.min(RANK_LEVEL_MAX, value)) : 0;
}
function makeGhost(id, name, shirtIdx, rank = 0, title = null) {
  return {
    id, name: String(name || 'Ospite').slice(0, 14), rank: netRankLevel(rank), title: typeof title === 'string' ? title : null,
    shirtIdx: shirtIdx || 0, shirt: NET_SHIRTS[(shirtIdx || 0) % NET_SHIRTS.length],
    skin: '#f6c79a', hair: '#3a2410',
    x: player.x, y: player.y, tx: player.x, ty: player.y,
    aim: 0, walk: 0, moving: false, gun: false, hp: 100, down: false,
    punchT: 0, car: null,
    stats: { k: 0, d: 0, c: 0, s: 0, b: 0 },
  };
}

function netStartHost(pass, maxPlayers, police, done, options) {
  const url = netServerUrl();
  if (!url) { done('noserver'); return; }
  net.mode = 'host'; net.url = url;
  net.pass = pass || ''; net.maxPlayers = clamp(maxPlayers || 4, 2, 8);
  player.shirt = NET_SHIRTS[0];
  document.body.classList.add('mp');
  net.rejoin = { code: ROOM_CODE, name: playerName, pass: net.pass };
  net.hello  = { t: 'create', code: ROOM_CODE, name: playerName, pass: net.pass,
                 max: net.maxPlayers, minutes: gameMinutes, police,
                 dayNight: !(options && options.dayNight === false),
                 title: (options && options.title) || '', public: !!(options && options.isPublic) };
  if (ACTIVE_ARENA_ID) net.hello.arenaId = ACTIVE_ARENA_ID;
  netDial(done);
}
function netJoin(code, pass, done) {
  const url = netServerUrl();
  if (!url) { done('noserver'); return; }
  net.mode = 'client'; net.url = url;
  net.pass = pass || '';
  document.body.classList.add('mp');
  net.rejoin = { code, name: playerName, pass: net.pass };
  net.hello  = { t: 'join', code, name: playerName, pass: net.pass };
  netDial(done);
}

function netDial(done) {
  net.wantOpen = true; net.dropped = false; net.reconnDelay = 0;
  let settled = false;
  const status = txt => { const el = document.getElementById('joinStatus'); if (el && !settled) el.textContent = txt; };
  const timer = setTimeout(() => { if (!settled) { settled = true; netShutdown(); done('timeout'); } }, 15000);

  const open = () => {
    if (!net.wantOpen) return;
    let ws;
    try { ws = new WebSocket(net.url); }
    catch (e) { if (!settled) { settled = true; clearTimeout(timer); netShutdown(); done('offline'); } return; }
    ws.binaryType = 'arraybuffer';
    net.sock = ws;
    ws.onopen = () => {
      net.reconnDelay = 0;
      const hello = net.token ? { ...net.rejoin, t: 'join', token: net.token }
                  : net.qtoken ? { ...net.hello, qtoken: net.qtoken }
                  : net.hello;
      ws.send(JSON.stringify({ ...hello, ...netClientInfo() }));
    };
    ws.onmessage = ev => {
      if (ev.data instanceof ArrayBuffer) {
        const snapshot = settled ? netDecodeBinarySnapshot(ev.data) : null;
        if (snapshot) onServerMessage(snapshot);
        return;
      }
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || typeof m !== 'object' || netForgedSnapshotFrame(ev.data, m)) return;
      if (!settled) {
        if (m.t === 'ok' && arenaRoomMismatch(m)) { settled = true; clearTimeout(timer); netQueueEnd(); arenaRoomRedirect(m); return; }
        if (m.t === 'ok') { settled = true; clearTimeout(timer); netQueueEnd(); netOnJoined(m); netWakeLock(); done(null); return; }
        if (m.t === 'no' && m.r === 'reload' && netCityGenReloadAllowed(m.gen)) { settled = true; clearTimeout(timer); netQueueEnd(); netReloadForCityGen(m.gen); return; }
        if (m.t === 'no') { settled = true; clearTimeout(timer); netQueueEnd(); netShutdown(); done(m.r); return; }
        if (m.t === 'queued') { clearTimeout(timer); netOnQueued(m); return; }
        return;
      }
      onServerMessage(m);
    };
    ws.onclose = () => {
      if (ws !== net.sock) return;
      if (!settled) { status(t('net.retry')); netScheduleReconnect(); return; }
      if (net.wantOpen) {
        if (!net.dropped) { net.dropped = true; toast(t('net.lost')); netRefreshBadge(); }
        netScheduleReconnect();
      }
    };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  };
  net._open = open;
  open();
}
function netClientInfo() {
  const info = { dev: usingTouch ? 'touch' : 'desktop', build: window.LC_BUILD || null, gen: CITY_GEN_VERSION, rank: currentRankLevel() };
  if (typeof currentLook === 'function') info.look = currentLook();
  return info;
}

const CITY_GEN_RELOAD_KEY = 'cityGenReload';
function netCityGenReloadAllowed(serverGen) {
  return store.get(CITY_GEN_RELOAD_KEY, null) !== serverGen;
}
function netReloadForCityGen(serverGen) {
  const code = net.hello.code, pass = net.pass, joining = net.mode === 'client';
  netShutdown();
  store.set(CITY_GEN_RELOAD_KEY, serverGen);
  if (joining) arenaRoomRejoin(code, pass, ACTIVE_ARENA_ID);
  else location.reload();
}
