'use strict';

const rateLimit = require('./rate-limit');
const runRoutes = require('./run-routes');
const { loopbackOnlyHeaders } = require('./arena-cors');
const { readJsonBody } = require('./json-body');
const { loadPureScript } = require('./pure-scripts');

const { BUCKET_RATES, hashIp, retryAfterSeconds, globalRetryAfterSeconds, resetRateLimits, pruneIdleBuckets } = rateLimit;
const { startRun, submitRun, runStatus, readBoard, DEFAULT_MAX_LOG_BYTES } = runRoutes;
const { REPLAY_INPUTS_MAX_CHARS } = loadPureScript('race/replay-pack.js', ['REPLAY_INPUTS_MAX_CHARS']);

const MAX_BODY_BYTES = 65_536;
const DEFAULT_BODY_TIMEOUT_MS = 10_000;
const SUBMIT_ENVELOPE_BYTES = 4096;
const SUBMIT_MAX_BODY_BYTES = DEFAULT_MAX_LOG_BYTES + REPLAY_INPUTS_MAX_CHARS + SUBMIT_ENVELOPE_BYTES;
const SUBMIT_BODY_TIMEOUT_MS = 20_000;
const ID_SEGMENT_SUFFIX = '/:id';

const ERROR_STATUS = {
  bad_request: 400, unsupported_mode: 400, bad_name: 400, challenge_mismatch: 400, mutators_not_allowed: 400,
  race_unknown: 400, bad_token: 401, not_found: 404, method_not_allowed: 405, timeout: 408, challenge_not_current: 409, event_closed: 409,
  id_collision: 409, token_expired: 410, too_large: 413, unsupported_type: 415, rejected: 422, invalid_arena: 422,
  rate_limited: 429, owner_full: 429, server_error: 500, store_full: 507, busy: 503, check_failed: 503,
  server_busy: 503, stale_build: 409, unknown_run: 404,
};
const API_HEADERS = {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
  'access-control-allow-origin': '*', 'access-control-expose-headers': 'retry-after', 'x-content-type-options': 'nosniff',
};
const PREFLIGHT_HEADERS = {
  ...API_HEADERS, 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '600',
};

const log = (...parts) => console.log(new Date().toISOString(), '[api]', ...parts);

const routes = new Map();
const idRoutes = new Map();
let forcedBodyTimeoutMs = null;

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { ...(res.apiHeaders || API_HEADERS), ...extraHeaders });
  res.end(JSON.stringify(payload));
}
function sendError(res, error, extraHeaders, errors) {
  const payload = Array.isArray(errors) ? { ok: false, error, errors } : { ok: false, error };
  sendJson(res, ERROR_STATUS[error] || 400, payload, extraHeaders);
}
function sendErrorAndClose(res, error, extraHeaders) {
  sendError(res, error, { ...extraHeaders, connection: 'close' });
}

function clientIp(req) {
  const forwarded = process.env.TRUST_PROXY === '1' ? String(req.headers['x-real-ip'] || '').trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function registerApiRoute(method, routePath, handler, bucketName = null, options = {}) {
  const { loopbackOnly = false, maxBodyBytes = MAX_BODY_BYTES, bodyTimeoutMs = DEFAULT_BODY_TIMEOUT_MS } = options;
  if (bucketName !== null && !BUCKET_RATES[bucketName]) throw new Error(`unknown rate bucket ${bucketName}`);
  const isIdRoute = routePath.endsWith(ID_SEGMENT_SUFFIX);
  const table = isIdRoute ? idRoutes : routes;
  const key = isIdRoute ? routePath.slice(0, -ID_SEGMENT_SUFFIX.length + 1) : routePath;
  if (!table.has(key)) table.set(key, new Map());
  table.get(key).set(method, { handler, bucketName, loopbackOnly, maxBodyBytes, bodyTimeoutMs });
}

function matchRoute(pathname) {
  const exact = routes.get(pathname);
  if (exact) return { methods: exact, params: {} };
  const prefixEnd = pathname.lastIndexOf('/') + 1;
  const id = pathname.slice(prefixEnd);
  const methods = id && idRoutes.get(pathname.slice(0, prefixEnd));
  return methods ? { methods, params: { id } } : null;
}

function refuseRateLimited(req, res, retryAfter) {
  const retryHeaders = { 'retry-after': String(retryAfter) };
  if (req.method !== 'POST') return sendError(res, 'rate_limited', retryHeaders);
  sendErrorAndClose(res, 'rate_limited', retryHeaders);
  req.resume();
}

async function dispatch(req, res, route, url, params) {
  const ip = clientIp(req);
  if (route.loopbackOnly) res.apiHeaders = loopbackOnlyHeaders(API_HEADERS, req.headers.origin);
  const retryAfter = retryAfterSeconds(ip, route.bucketName, Date.now());
  if (retryAfter) return refuseRateLimited(req, res, retryAfter);
  let body = null;
  if (req.method === 'POST') {
    const parsed = await readJsonBody(req, { maxBodyBytes: route.maxBodyBytes, timeoutMs: forcedBodyTimeoutMs ?? route.bodyTimeoutMs });
    if (parsed.error) return sendErrorAndClose(res, parsed.error);
    body = parsed.body;
    const globalRetryAfter = globalRetryAfterSeconds(route.bucketName, Date.now());
    if (globalRetryAfter) return sendError(res, 'rate_limited', { 'retry-after': String(globalRetryAfter) });
  }
  const payload = await route.handler(req, res, { body, query: url.searchParams, ip, now: Date.now(), params });
  if (!payload || res.headersSent) return;
  if (payload.ok === false) sendError(res, payload.error, payload.retryAfter ? { 'retry-after': String(payload.retryAfter) } : undefined, payload.errors);
  else sendJson(res, 200, payload);
}

function handleApi(req, res) {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return false; }
  const matched = matchRoute(url.pathname);
  if (!matched) return false;
  if (req.method === 'OPTIONS') {
    const requestedRoute = matched.methods.get(String(req.headers['access-control-request-method'] || '').toUpperCase());
    res.writeHead(204, requestedRoute?.loopbackOnly ? loopbackOnlyHeaders(PREFLIGHT_HEADERS, req.headers.origin) : PREFLIGHT_HEADERS);
    res.end();
    return true;
  }
  const route = matched.methods.get(req.method);
  if (!route) {
    sendError(res, 'method_not_allowed', { allow: [...matched.methods.keys(), 'OPTIONS'].join(', ') });
    return true;
  }
  dispatch(req, res, route, url, matched.params).catch(error => {
    log('api-error', url.pathname, error && error.message);
    if (!res.headersSent) sendError(res, 'server_error');
  });
  return true;
}

function _setBodyTimeoutMs(ms) { forcedBodyTimeoutMs = ms; }
function _reset() {
  resetRateLimits();
  forcedBodyTimeoutMs = null;
}

registerApiRoute('POST', '/runs/start', startRun, 'start');
registerApiRoute('POST', '/runs/submit', submitRun, 'submit', { maxBodyBytes: SUBMIT_MAX_BODY_BYTES, bodyTimeoutMs: SUBMIT_BODY_TIMEOUT_MS });
registerApiRoute('POST', '/runs/status', runStatus, 'status');
registerApiRoute('GET', '/boards', readBoard, 'boards');
setInterval(() => pruneIdleBuckets(), rateLimit.MINUTE_MS).unref?.();

module.exports = {
  handleApi, registerApiRoute, normalizeName: runRoutes.normalizeName, clientIp, rateLimitKey: rateLimit.rateLimitKey,
  hashIp, pruneIdleBuckets, _setBodyTimeoutMs, _reset,
  MAX_BODY_BYTES, SUBMIT_MAX_BODY_BYTES, MAX_TRACKED_IPS: rateLimit.MAX_TRACKED_IPS, BUCKET_RATES,
  GLOBAL_BUCKET_RATES: rateLimit.GLOBAL_BUCKET_RATES, ERROR_STATUS,
};
