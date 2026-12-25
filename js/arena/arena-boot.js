const ARENA_ROOM_HASH_KEY = 'arena';
const ARENA_ROOM_ID_PATTERN = /^[0-9a-z]{12}$/;
const ARENA_ROOM_CACHE_KEY = 'arenaRoomCache';

function arenaRoomReadCache() {
  try {
    const raw = localStorage.getItem('vibeCity.' + ARENA_ROOM_CACHE_KEY);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function arenaRoomCheckCache(id, cached) {
  const result = cached && cached.id === id ? parseArenaJson(cached.json, arenaGenerationErrors) : null;
  return result && result.ok && result.id === id ? { state: 'ready', id, json: result.json } : { state: 'missing', id, json: null };
}

function arenaRoomBootState(hash, readCache) {
  const id = parseHashParams(hash).get(ARENA_ROOM_HASH_KEY);
  if (id === null) return { state: 'none', id: null, json: null };
  if (!ARENA_ROOM_ID_PATTERN.test(id)) return { state: 'bad', id: null, json: null };
  return arenaRoomCheckCache(id, readCache());
}

function raceMapOfPendingRun(roomCode) {
  try {
    const intent = JSON.parse(localStorage.getItem('vibeCity.spIntent'));
    const startsRaceHere = !!intent && intent.code === roomCode && !!intent.runConfig && intent.runConfig.mode === 'race';
    return startsRaceHere ? raceMapFor(roomCode) : null;
  } catch {
    return null;
  }
}

const ARENA_ROOM_BOOT = arenaRoomBootState(location.hash, arenaRoomReadCache);
const ACTIVE_ARENA_ID = ARENA_ROOM_BOOT.state === 'ready' ? ARENA_ROOM_BOOT.id : null;
if (ACTIVE_ARENA_ID) globalThis.ARENA_JSON = ARENA_ROOM_BOOT.json;
const RACE_MAP_BOOT = ARENA_ROOM_BOOT.state === 'none' ? raceMapOfPendingRun(ROOM_FROM_URL) : null;
if (RACE_MAP_BOOT) globalThis.ARENA_JSON = canonicalArenaJson(RACE_MAP_BOOT.arena);
