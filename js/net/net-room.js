const NET_SNAPSHOT_FRAME_PREFIX = '{"t":"w"';
function netDecodeBinarySnapshot(data) {
  const decoded = snapshotDecode(new Uint8Array(data));
  return decoded && typeof decoded === 'object' && decoded.t === 'w' ? decoded : null;
}
function netForgedSnapshotFrame(raw, m) {
  return typeof raw === 'string' && raw.startsWith(NET_SNAPSHOT_FRAME_PREFIX) && m.t !== 'w';
}
function netScheduleReconnect(immediate) {
  if (!net.wantOpen || !net._open) return;
  clearTimeout(net.reconnT);
  net.reconnDelay = immediate ? 0 : Math.min((net.reconnDelay || 400) * 1.6, 8000);
  net.reconnT = setTimeout(() => { if (net.wantOpen) net._open(); }, net.reconnDelay);
}

function netOnQueued(m) {
  net.qtoken = m.qtoken || net.qtoken;
  net.queue = { pos: m.pos | 0, eta: Math.max(0, m.eta | 0), rooms: m.rooms | 0, max: m.max | 0, at: Date.now() };
  if (!net.queueT) net.queueT = setInterval(updateQueuePanel, 1000);
  showQueuePanel();
}
function netOnServerShutdown() {
  net.wantOpen = false;
  clearTimeout(net.reconnT);
  simHostStop();
  if (started) endGame('restart');
  else netShutdown();
}
function netQueueEta() {
  if (!net.queue) return 0;
  return Math.max(0, net.queue.eta - (Date.now() - net.queue.at));
}
function netQueueEnd() {
  clearInterval(net.queueT); net.queueT = null;
  net.queue = null; net.qtoken = null;
}
function netCancelQueue() {
  netSend({ t: 'unqueue' });
  netQueueEnd();
  netShutdown();
}

function netOnJoined(m) {
  const resumed = !!m.resumed;
  net.myId = m.id;
  if (m.token) net.token = m.token;
  net.authoritative = !!m.sim;
  net.hostId = m.host ?? null;
  netResetSnapshotBaseline();
  netSyncHostRole();
  player.shirt = NET_SHIRTS[m.shirtIdx % NET_SHIRTS.length];
  if (m.minutes != null) gameMinutes = m.minutes;
  policeOn = m.police !== false;
  dayNightOn = m.dayNight !== false;
  net.clockLeft = m.left;
  netSyncDayClock(m.elapsed, performance.now());
  if (resumed && started && gameMinutes > 0) {
    timeLeft = net.clockLeft;
    matchElapsedFrames = gameMinutes * 60 * 60 - net.clockLeft;
  }
  for (const p of (m.players || [])) if (!net.players.has(p.id)) net.players.set(p.id, makeGhost(p.id, p.name, p.shirtIdx, p.rank, p.title));
  if (!resumed && !net.authoritative) {
    player.x += 26 * m.shirtIdx;
    unstick(player, player.r, player.r);
  } else if (net.dropped) {
    net.dropped = false; toast(t('net.back'));
  }
  netRefreshBadge();
  if (m.build && window.LC_BUILD && m.build !== window.LC_BUILD) netUpdatePrompt();
}
function netSyncHostRole() {
  if (net.hostId !== null && net.hostId === net.myId) {
    if (!simHostActive()) simHostStart();
    rtcGuestClose();
    net.stats.transport = 'host';
  } else {
    simHostStop();
    if (net.hostId !== null) rtcGuestConnect(net.hostId);
    else rtcGuestClose();
  }
}

function netUpdatePrompt() {
  if (net.updatePrompted) return;
  net.updatePrompted = true;
  let el = document.getElementById('updateBanner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'updateBanner';
    el.textContent = t('net.update');
    el.addEventListener('click', () => location.reload());
    document.body.appendChild(el);
  }
  el.classList.add('show');
}

function onServerMessage(m) {
  switch (m.t) {
    case 'ok': netOnJoined(m); break;
    case 'join':
      net.players.set(m.id, makeGhost(m.id, m.name, m.shirtIdx, m.rank, m.title));
      toast(t('net.joined', { name: m.name })); sfx.coin(); netRefreshBadge();
      break;
    case 'leave': {
      const g = net.players.get(m.id);
      if (g) { net.players.delete(m.id); netDropCarsOf(m.id); toast(t('net.left', { name: g.name })); }
      netRefreshBadge();
      break;
    }
    case 'rtc': if (simHostActive()) rtcHostOnSignal(m.from, m.k, m.d); else rtcGuestOnSignal(m.from, m.k, m.d); break;
    case 'host': {
      const hostChanged = (m.id ?? null) !== net.hostId;
      net.hostId = m.id ?? null;
      netResetSnapshotBaseline();
      netSyncHostRole();
      if (hostChanged) netStatsResetHostRtt(net.stats);
      if (hostChanged && net.hostId !== null && net.hostId !== net.myId) toast(t('net.newHost', { name: m.name }));
      break;
    }
    case 'end': simHostStop(); if (started) endGame('time'); break;
    case 'shutdown': netOnServerShutdown(); break;
    case 'no':
      if (m.r === 'notfound' || m.r === 'reload') { net.wantOpen = false; clearTimeout(net.reconnT); if (started) endGame('time'); }
      if (m.r === 'reload') netUpdatePrompt();
      break;
    case 'kill': netScoreKill(m.id); break;
    case 'w': netOnSnapshot(m); break;
    case 'pong': netStatsOnPong(net.stats, m.c, performance.now()); netSyncDayClock(m.e, performance.now()); break;
    case 'hpong': netStatsOnHostPong(net.stats, m.c, performance.now()); break;
    case 'emo': onRemoteEmote(m.id, m.e); break;
    default: if (m.id && m.id !== net.myId) netApplyRemote(m.id, m);
  }
}

function netShutdown() {
  net.wantOpen = false; net.dropped = false;
  simHostStop(); rtcGuestClose(); net.hostId = null; netResetSnapshotBaseline();
  clearTimeout(net.reconnT); net.reconnT = null;
  clearInterval(net.queueT); net.queueT = null; net.queue = null; net.qtoken = null;
  try { if (net.wake) net.wake.release(); } catch (e) {}
  net.wake = null;
  if (net.sock) { try { net.sock.onclose = null; net.sock.onerror = null; net.sock.close(); } catch (e) {} }
  net.sock = null; net._open = null; net.hello = null; net.rejoin = null;
  net.players.clear(); net.looseCars.clear(); net.remoteCops.clear();
  net.mode = null; net.myId = null; net.token = null; net.clockLeft = null;
  net.trainOffset = null;
  netResetDayClock();
  net.predBullets.length = 0; net.predictedShots.length = 0;
  crates.length = 0; oilSlicks.length = 0; player.armor = 0; player.spawnProtT = 0; updateHealth();
  net.stats = createNetStats();
  net.score = 0; net.streak = 0; net.bounty = 0; updateBountyHud(0);
  policeOn = true;
  closeEmoteBar();
  document.body.classList.remove('mp');
  netRefreshBadge();
}

function netWakeLock() {
  if (!netActive() || !navigator.wakeLock) return;
  navigator.wakeLock.request('screen').then(w => { net.wake = w; }, () => {});
}
function netWakeIfNeeded() {
  if (!netActive()) return;
  netWakeLock();
  if (!net.sock || net.sock.readyState > 1) netScheduleReconnect(true);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) netWakeIfNeeded(); });
addEventListener('pageshow', netWakeIfNeeded);
