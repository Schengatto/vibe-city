'use strict';

const arenaStore = require('./arenas');
const { validateArenaText, checkArenaCity } = require('./arena-validate');
const { registerApiRoute, hashIp, rateLimitKey } = require('./http-api');

const ARENA_ID_PATTERN = /^[0-9a-z]{12}$/;
const BEARER_PATTERN = /^Bearer (\S+)$/;
const BAD_REQUEST = Object.freeze({ ok: false, error: 'bad_request' });
const NOT_FOUND = Object.freeze({ ok: false, error: 'not_found' });
const BAD_TOKEN = Object.freeze({ ok: false, error: 'bad_token' });
const REMOVE_FAILURES = { not_found: NOT_FOUND, bad_token: BAD_TOKEN };

const log = (...parts) => console.log(new Date().toISOString(), '[api]', ...parts);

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
  const validation = validateArenaText(JSON.stringify(body));
  if (!validation.ok) return validation;
  const { id, json, def } = validation;
  const existing = answerForExistingId(id, json);
  if (existing) return existing;
  const ownerKey = hashIp(rateLimitKey(ip));
  const capacityError = arenaStore.capacityError(ownerKey);
  if (capacityError) return { ok: false, error: capacityError };
  const cityCheck = await checkArenaCity(json);
  if (!cityCheck.ok) return cityCheck;
  const published = arenaStore.publish({ id, json, name: def.name, size: def.size, ownerKey, now });
  if (published.error === 'exists') return answerForExistingId(id, json);
  if (!published.ok) return published;
  log('publish', id, ownerKey);
  return { ok: true, id, token: published.token };
}

function deleteArena(req, res, { params }) {
  if (!ARENA_ID_PATTERN.test(params.id)) return BAD_REQUEST;
  const bearer = BEARER_PATTERN.exec(String(req.headers.authorization || ''));
  if (!bearer) return BAD_TOKEN;
  const result = arenaStore.remove(params.id, bearer[1]);
  if (result !== 'deleted') return REMOVE_FAILURES[result];
  log('delete', params.id);
  return { ok: true };
}

registerApiRoute('GET', '/arenas', listArenas, 'arenas');
registerApiRoute('GET', '/arenas/:id', readArena, 'arenas');
registerApiRoute('POST', '/arenas', publishArena, 'arenaPublish');
registerApiRoute('DELETE', '/arenas/:id', deleteArena, 'arenaDelete');

module.exports = { ARENA_ID_PATTERN };
