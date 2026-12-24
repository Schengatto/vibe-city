'use strict';

const arenaStore = require('./arenas');
const { validateArenaText, checkArenaCity } = require('./arena-validate');
const { isAdminToken } = require('./arena-admin');
const { registerApiRoute } = require('./http-api');
const {
  arenaOwnerKey, globalRetryAfterSeconds, chargeGlobalBucket, ownerPublishWait, chargeOwnerPublish,
} = require('./rate-limit');

const ARENA_ID_PATTERN = /^[0-9a-z]{12}$/;
const BEARER_PATTERN = /^Bearer (\S+)$/i;
const BAD_REQUEST = Object.freeze({ ok: false, error: 'bad_request' });
const BUSY = Object.freeze({ ok: false, error: 'busy' });
const NOT_FOUND = Object.freeze({ ok: false, error: 'not_found' });
const BAD_TOKEN = Object.freeze({ ok: false, error: 'bad_token' });
const REMOVE_FAILURES = { not_found: NOT_FOUND, bad_token: BAD_TOKEN };

const ownersWithPendingCheck = new Set();

const log = (...parts) => console.log(new Date().toISOString(), '[api]', ...parts);

function validateBody(body) {
  try { return validateArenaText(JSON.stringify(body)); } catch { return BAD_REQUEST; }
}

async function checkCityOncePerOwner(ownerKey, json) {
  if (ownersWithPendingCheck.has(ownerKey)) return BUSY;
  ownersWithPendingCheck.add(ownerKey);
  try { return await checkArenaCity(json); } finally { ownersWithPendingCheck.delete(ownerKey); }
}

function listArenas(req, res, { query }) {
  const limit = Number.parseInt(query.get('limit'), 10);
  return { ok: true, arenas: arenaStore.list(limit) };
}

function readArena(req, res, { params }) {
  if (!ARENA_ID_PATTERN.test(params.id)) return BAD_REQUEST;
  const stored = arenaStore.lookup(params.id);
  if (!stored) return NOT_FOUND;
  return { ok: true, id: params.id, arena: JSON.parse(stored.json) };
}

function answerForExistingId(id, json) {
  const stored = arenaStore.lookup(id);
  if (!stored) return null;
  return stored.json === json ? { ok: true, id, existing: true } : { ok: false, error: 'id_collision' };
}

async function publishArena(req, res, { body, ip, now }) {
  const validation = validateBody(body);
  if (!validation.ok) return validation;
  const { id, json, def } = validation;
  const existing = answerForExistingId(id, json);
  if (existing) return existing;
  const ownerKey = arenaOwnerKey(ip);
  const capacityError = arenaStore.capacityError(ownerKey, now);
  if (capacityError) return { ok: false, error: capacityError };
  const retryAfter = ownerPublishWait(ownerKey, now);
  if (retryAfter) return { ok: false, error: 'rate_limited', retryAfter };
  const cityCheck = await checkCityOncePerOwner(ownerKey, json);
  if (!cityCheck.ok) return cityCheck;
  const publishedAt = Date.now();
  const globalRetryAfter = globalRetryAfterSeconds('arenaPublish', publishedAt);
  if (globalRetryAfter) return { ok: false, error: 'rate_limited', retryAfter: globalRetryAfter };
  const published = arenaStore.publish({ id, json, name: def.name, size: def.size, ownerKey, now });
  if (published.error === 'exists') return answerForExistingId(id, json);
  if (!published.ok) return published;
  chargeGlobalBucket('arenaPublish', publishedAt);
  chargeOwnerPublish(ownerKey, now);
  log('publish', id, ownerKey);
  return { ok: true, id, token: published.token };
}

function deleteAsOperator(id) {
  if (arenaStore.removeAsOperator(id) !== 'deleted') return NOT_FOUND;
  log('operator delete', id);
  return { ok: true };
}

function deleteArena(req, res, { params }) {
  if (!ARENA_ID_PATTERN.test(params.id)) return BAD_REQUEST;
  const bearer = BEARER_PATTERN.exec(String(req.headers.authorization || ''));
  if (!bearer) return BAD_TOKEN;
  if (isAdminToken(bearer[1])) return deleteAsOperator(params.id);
  const result = arenaStore.remove(params.id, bearer[1]);
  if (result !== 'deleted') return REMOVE_FAILURES[result];
  log('delete', params.id);
  return { ok: true };
}

registerApiRoute('GET', '/arenas', listArenas, 'arenas');
registerApiRoute('GET', '/arenas/:id', readArena, 'arenas');
registerApiRoute('POST', '/arenas', publishArena, 'arenaPublish', { loopbackOnly: true });
registerApiRoute('DELETE', '/arenas/:id', deleteArena, 'arenaDelete', { loopbackOnly: true });

module.exports = { ARENA_ID_PATTERN, arenaOwnerKey };
