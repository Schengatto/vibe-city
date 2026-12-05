function arenaRoomHash(code, arenaId) {
  return 'room=' + code + (arenaId ? '&' + ARENA_ROOM_HASH_KEY + '=' + arenaId : '');
}

function arenaRoomReload(code, arenaId) {
  location.hash = arenaRoomHash(code, arenaId);
  location.reload();
}

function arenaRoomRejoin(code, pass, arenaId) {
  store.set('joinIntent', { code, pass, auto: true });
  arenaRoomReload(code, arenaId);
}

function arenaRoomMismatch(message) {
  return (message.arenaId || null) !== ACTIVE_ARENA_ID;
}

function arenaRoomBackToMenu() {
  location.hash = hashWithout(location.hash, ARENA_ROOM_HASH_KEY);
  location.reload();
}

function arenaRoomRedirect(message) {
  const code = net.hello.code, pass = net.pass;
  netSend({ t: 'leave' });
  netShutdown();
  arenaRoomRejoin(code, pass, message.arenaId || null);
}

function arenaRoomVerify(id, body) {
  if (!body || body.ok !== true || body.id !== id || !body.arena || typeof body.arena !== 'object') return null;
  const result = parseArenaJson(JSON.stringify(body.arena), arenaGenerationErrors);
  return result.ok && result.id === id ? result.json : null;
}

async function arenaRoomDownload(id) {
  const base = runApiBase();
  if (!base) return null;
  try {
    const response = await fetch(base + '/arenas/' + id, { cache: 'no-store' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function arenaRoomFetch(id) {
  if (!ARENA_ROOM_ID_PATTERN.test(id)) return { ok: false, error: 'arenabad' };
  const body = await arenaRoomDownload(id);
  if (!body) return { ok: false, error: 'noarena' };
  const json = arenaRoomVerify(id, body);
  if (!json) return { ok: false, error: 'arenabad' };
  store.set(ARENA_ROOM_CACHE_KEY, { id, json });
  const stored = arenaRoomCheckCache(id, arenaRoomReadCache());
  return stored.state === 'ready' ? { ok: true, id, json } : { ok: false, error: 'noarena' };
}

function arenaRoomBoot() {
  showJoinPanel();
  if (ARENA_ROOM_BOOT.state === 'bad') { reportJoinError('arenabad'); return; }
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  arenaRoomFetch(ARENA_ROOM_BOOT.id).then(result => {
    if (result.ok) location.reload();
    else reportJoinError(result.error);
  });
}
