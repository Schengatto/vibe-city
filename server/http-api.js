'use strict';

const rateLimit = require('./rate-limit');
const runRoutes = require('./run-routes');
const { loopbackOnlyHeaders } = require('./arena-cors');

const { BUCKET_RATES, hashIp, retryAfterSeconds, resetRateLimits, pruneIdleBuckets } = rateLimit;
const { startRun, submitRun, readBoard } = runRoutes;

const MAX_BODY_BYTES = 65_536;
const DEFAULT_BODY_TIMEOUT_MS = 10_000;
const ID_SEGMENT_SUFFIX = '/:id';

const ERROR_STATUS = {
  bad_request: 400, unsupported_mode: 400, bad_name: 400, challenge_mismatch: 400, mutators_not_allowed: 400,
  race_unknown: 400, bad_token: 401, not_found: 404, method_not_allowed: 405, timeout: 408, challenge_not_current: 409, event_closed: 409,
  id_collision: 409, token_expired: 410, too_large: 413, unsupported_type: 415, rejected: 422, invalid_arena: 422,
  rate_limited: 429, owner_full: 429, server_error: 500, store_full: 507, busy: 503, check_failed: 503,
};
const API_HEADERS = {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
  'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff',
};
const PREFLIGHT_HEADERS = {
  ...API_HEADERS, 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '600',
};

const log = (...parts) => console.log(new Date().toISOString(), '[api]', ...parts);

const routes = new Map();
const idRoutes = new Map();
let bodyTimeoutMs = DEFAULT_BODY_TIMEOUT_MS;

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { ...(res.apiHeaders || API_HEADERS), ...extraHeaders });
  res.end(JSON.stringify(payload));
}
function sendError(res, error, extraHeaders, errors) {
  const payload = Array.isArray(errors) ? { ok: false, error, errors } : { ok: false, error };
  sendJson(res, ERROR_STATUS[error] || 400, payload, extraHeaders);
}
function sendErrorAndClose(res, error) {
  sendError(res, error, { connection: 'close' });
}

function clientIp(req) {
  const forwarded = process.env.TRUST_PROXY === '1' ? String(req.headers['x-real-ip'] || '').trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function readJsonBody(req) {
  return new Promise(resolve => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return resolve({ error: 'unsupported_type' });
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return resolve({ error: 'too_large' });
    const chunks = [];
    let receivedBytes = 0, settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ error: 'timeout' }), bodyTimeoutMs);
    req.on('data', chunk => {
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_BODY_BYTES) finish({ error: 'too_large' });
      else chunks.push(chunk);
    });
    req.on('error', () => finish({ error: 'bad_request' }));
    req.on('end', () => {
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return finish({ error: 'bad_request' }); }
      finish(body && typeof body === 'object' && !Array.isArray(body) ? { body } : { error: 'bad_request' });
    });
  });
}

function registerApiRoute(method, routePath, handler, bucketName = null, { loopbackOnly = false } = {}) {
  if (bucketName !== null && !BUCKET_RATES[bucketName]) throw new Error(`unknown rate bucket ${bucketName}`);
  const isIdRoute = routePath.endsWith(ID_SEGMENT_SUFFIX);
  const table = isIdRoute ? idRoutes : routes;
  const key = isIdRoute ? routePath.slice(0, -ID_SEGMENT_SUFFIX.length + 1) : routePath;
  if (!table.has(key)) table.set(key, new Map());
  table.get(key).set(method, { handler, bucketName, loopbackOnly });
}

function matchRoute(pathname) {
  const exact = routes.get(pathname);
  if (exact) return { methods: exact, params: {} };
  const prefixEnd = pathname.lastIndexOf('/') + 1;
  const id = pathname.slice(prefixEnd);
  const methods = id && idRoutes.get(pathname.slice(0, prefixEnd));
  return methods ? { methods, params: { id } } : null;
}

async function dispatch(req, res, route, url, params) {
  const ip = clientIp(req);
  if (route.loopbackOnly) res.apiHeaders = loopbackOnlyHeaders(API_HEADERS, req.headers.origin);
  let body = null;
  if (req.method === 'POST') {
    const parsed = await readJsonBody(req);
    if (parsed.error) return sendErrorAndClose(res, parsed.error);
    body = parsed.body;
  }
  const retryAfter = retryAfterSeconds(ip, route.bucketName, Date.now());
  if (retryAfter) return sendError(res, 'rate_limited', { 'retry-after': String(retryAfter) });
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

function _setBodyTimeoutMs(ms) { bodyTimeoutMs = ms; }
function _reset() {
  resetRateLimits();
  bodyTimeoutMs = DEFAULT_BODY_TIMEOUT_MS;
}

registerApiRoute('POST', '/runs/start', startRun, 'start');
registerApiRoute('POST', '/runs/submit', submitRun, 'submit');
registerApiRoute('GET', '/boards', readBoard, 'boards');
setInterval(() => pruneIdleBuckets(), rateLimit.MINUTE_MS).unref?.();

module.exports = {
  handleApi, registerApiRoute, normalizeName: runRoutes.normalizeName, clientIp, rateLimitKey: rateLimit.rateLimitKey,
  hashIp, pruneIdleBuckets, _setBodyTimeoutMs, _reset,
  MAX_BODY_BYTES, MAX_TRACKED_IPS: rateLimit.MAX_TRACKED_IPS, BUCKET_RATES,
  GLOBAL_BUCKET_RATES: rateLimit.GLOBAL_BUCKET_RATES, ERROR_STATUS,
};
