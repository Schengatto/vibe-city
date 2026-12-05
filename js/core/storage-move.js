const STORAGE_PREFIX = 'vibeCity.';
const LEGACY_STORAGE_PREFIX = 'libreCity.';
const LEGACY_HOST = 'libre-city.schengatto.com';
const CANONICAL_ORIGIN = 'https://vibecity.schengatto.com';
const IMPORT_FRAGMENT_KEY = 'vc-import';
const ROOM_FRAGMENT_KEY = 'room';
const CHALLENGE_FRAGMENT_KEY = 'ch';
const ROOM_CODE_PATTERN = /^[a-z0-9]{4,12}$/i;
const IMPORT_MAX_ENCODED_LENGTH = 200000;
const IMPORT_LANGUAGES = ['it', 'en'];
const CHALLENGE_LINK_PATTERN = /^[A-Za-z0-9_-]{1,512}$/;

function listStorageKeys(storage, prefix) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

function migrateStoragePrefix(storage) {
  let moved = 0;
  for (const legacyKey of listStorageKeys(storage, LEGACY_STORAGE_PREFIX)) {
    const key = STORAGE_PREFIX + legacyKey.slice(LEGACY_STORAGE_PREFIX.length);
    if (storage.getItem(key) === null) { storage.setItem(key, storage.getItem(legacyKey)); moved++; }
    storage.removeItem(legacyKey);
  }
  return moved;
}

function textToBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToText(encoded) {
  const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function encodeStorageExport(storage) {
  try {
    const entries = {};
    for (const key of Object.keys(IMPORT_VALIDATORS)) {
      const text = storage.getItem(key);
      if (text !== null) entries[key] = text;
    }
    if (!Object.keys(entries).length) return '';
    const encoded = textToBase64Url(JSON.stringify(entries));
    return encoded.length > IMPORT_MAX_ENCODED_LENGTH ? '' : encoded;
  } catch { return ''; }
}

const IMPORT_VALIDATORS = {
  [STORAGE_PREFIX + 'name']: isImportedName,
  [STORAGE_PREFIX + 'minutes']: value => [0, 5, 10, 15, 30, 60].includes(value),
  [STORAGE_PREFIX + 'audio']: value => typeof value === 'boolean',
  [STORAGE_PREFIX + 'music']: value => typeof value === 'boolean',
  [STORAGE_PREFIX + 'lang']: value => IMPORT_LANGUAGES.includes(value),
  [STORAGE_PREFIX + 'scores']: value => sanitizeImportedScores(value) !== null,
  [STORAGE_PREFIX + 'save']: value => isPlainObject(value) && typeof value.code === 'string' && (value.name === undefined || typeof value.name === 'string'),
  [STORAGE_PREFIX + 'shiftBests']: isImportedShiftBests,
  [STORAGE_PREFIX + 'raceBests']: isImportedRaceBests,
  [STORAGE_PREFIX + 'mutatorsPick']: isImportedMutatorsPick,
  ...Object.fromEntries(Object.entries(IMPORT_CAREER_VALIDATORS).map(([name, check]) => [STORAGE_PREFIX + name, check])),
  [STORAGE_PREFIX + 'achievements']: value => typeof achSanitizeImport === 'function' && achSanitizeImport(value) !== null,
  [STORAGE_PREFIX + 'survivalBest']: isValidSurvivalBest,
  [STORAGE_PREFIX + 'dailyBests']: value => typeof isImportedDailyBests === 'function' && isImportedDailyBests(value),
};

function validatedImportText(key, text) {
  if (typeof text !== 'string' || !Object.prototype.hasOwnProperty.call(IMPORT_VALIDATORS, key)) return null;
  try {
    const value = JSON.parse(text);
    if (!IMPORT_VALIDATORS[key](value)) return null;
    const sanitize = IMPORT_SANITIZERS[key.slice(STORAGE_PREFIX.length)];
    return sanitize ? JSON.stringify(sanitize(value)) : text;
  } catch { return null; }
}

function decodeStorageImport(encoded) {
  try {
    if (typeof encoded !== 'string' || encoded.length > IMPORT_MAX_ENCODED_LENGTH || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
    const parsed = JSON.parse(base64UrlToText(encoded));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const entries = {};
    for (const key of Object.keys(parsed)) {
      const text = validatedImportText(key, parsed[key]);
      if (text !== null) entries[key] = text;
    }
    return entries;
  } catch { return null; }
}

function importStorage(storage, entries) {
  const writtenKeys = [];
  try {
    if (listStorageKeys(storage, STORAGE_PREFIX).length) return false;
    const keys = Object.keys(entries).filter(key => key.startsWith(STORAGE_PREFIX));
    for (const key of keys) {
      storage.setItem(key, entries[key]);
      writtenKeys.push(key);
    }
    return keys.length > 0;
  } catch {
    try { for (const key of writtenKeys) storage.removeItem(key); } catch {}
    return false;
  }
}

function parseHashParams(hash) {
  return new URLSearchParams((hash || '').replace(/^#/, ''));
}

function roomCodeFromHash(hash) {
  const room = parseHashParams(hash).get(ROOM_FRAGMENT_KEY);
  return room !== null && ROOM_CODE_PATTERN.test(room) ? room : null;
}

function challengeLinkFromHash(hash) {
  const challengeLink = parseHashParams(hash).get(CHALLENGE_FRAGMENT_KEY);
  return challengeLink !== null && CHALLENGE_LINK_PATTERN.test(challengeLink) ? challengeLink : null;
}

function hashWithout(hash, key) {
  const keptParts = (hash || '').replace(/^#/, '').split('&')
    .filter(part => part !== '' && part.split('=')[0] !== key);
  return keptParts.length ? `#${keptParts.join('&')}` : '';
}

function carriedHashParts(hash) {
  const room = roomCodeFromHash(hash);
  const challengeLink = challengeLinkFromHash(hash);
  const parts = [];
  if (room) parts.push(`${ROOM_FRAGMENT_KEY}=${room}`);
  if (challengeLink) parts.push(`${CHALLENGE_FRAGMENT_KEY}=${challengeLink}`);
  return parts;
}

function legacyHostRedirectUrl(locationLike, storage) {
  if (locationLike.hostname !== LEGACY_HOST) return null;
  const encoded = encodeStorageExport(storage);
  const fragmentParts = encoded ? [`${IMPORT_FRAGMENT_KEY}=${encoded}`] : [];
  fragmentParts.push(...carriedHashParts(locationLike.hash));
  return `${CANONICAL_ORIGIN}/${locationLike.search}${fragmentParts.length ? `#${fragmentParts.join('&')}` : ''}`;
}

function bootStorageMove(storage, locationLike, historyLike) {
  const onLegacyHost = locationLike.hostname === LEGACY_HOST;
  if (!onLegacyHost) {
    try {
      const encodedImport = parseHashParams(locationLike.hash).get(IMPORT_FRAGMENT_KEY);
      if (encodedImport !== null) {
        importStorage(storage, decodeStorageImport(encodedImport) || {});
        const carriedParts = carriedHashParts(locationLike.hash);
        historyLike.replaceState(null, '', locationLike.pathname + locationLike.search + (carriedParts.length ? `#${carriedParts.join('&')}` : ''));
      }
    } catch {}
  }
  try { migrateStoragePrefix(storage); } catch {}
  if (onLegacyHost) {
    const redirectUrl = legacyHostRedirectUrl(locationLike, storage);
    if (typeof window !== 'undefined' && typeof window.stop === 'function') window.stop();
    locationLike.replace(redirectUrl);
  }
}

try {
  if (typeof location !== 'undefined') {
    let browserStorage = null;
    try { browserStorage = localStorage; } catch {}
    bootStorageMove(browserStorage, location, history);
  }
} catch {}
