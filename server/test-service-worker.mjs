import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildServiceWorkerSource } = require('../build-service-worker.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const ORIGIN = 'https://vibecity.schengatto.com';
const HASHED_SCRIPT = 'js/main.0123456789.js';
const PRECACHE = ['./', 'index.html', 'manifest.webmanifest', HASHED_SCRIPT, 'icons/icon-192.png'];

function loadServiceWorker() {
  const listeners = {};
  const cachedBodies = new Map([[`${ORIGIN}/${HASHED_SCRIPT}`, 'cached-script']]);
  const networkCalls = [];
  const scope = {
    location: new URL(`${ORIGIN}/sw.js`),
    URL,
    Response: { error: () => 'response-error' },
    caches: {
      match: async (req) => cachedBodies.get(req.url),
      open: async () => ({ match: async () => undefined, put: () => {} }),
    },
    fetch: async (req) => { networkCalls.push(req.url); return { ok: true, clone: () => ({}) }; },
  };
  scope.self = { addEventListener: (type, handler) => { listeners[type] = handler; } };
  vm.runInNewContext(buildServiceWorkerSource('testbuild', PRECACHE), scope);
  return { listeners, networkCalls };
}

function dispatchFetch(listeners, path, { method = 'GET', mode = 'cors' } = {}) {
  const url = new URL(path, `${ORIGIN}/`).href;
  const event = { request: { url, method, mode }, responded: null };
  event.respondWith = (promise) => { event.responded = promise; };
  listeners.fetch(event);
  return event;
}

const { listeners, networkCalls } = loadServiceWorker();

for (const apiPath of ['/boards?id=x', '/boards?id=xmas%3A2026&limit=50', '/rooms', '/health', '/runs/start']) {
  ok(dispatchFetch(listeners, apiPath).responded === null, `same-origin API ${apiPath} is not intercepted`);
}
ok(dispatchFetch(listeners, '/version.json').responded === null, 'version.json is not intercepted');
ok(dispatchFetch(listeners, '/boards', { method: 'POST' }).responded === null, 'non-GET is not intercepted');

const scriptEvent = dispatchFetch(listeners, `/${HASHED_SCRIPT}`);
ok(scriptEvent.responded !== null, 'hashed JS is intercepted');
ok(await scriptEvent.responded === 'cached-script', 'hashed JS is served cache-first');
ok(!networkCalls.includes(`${ORIGIN}/${HASHED_SCRIPT}`), 'cached hashed JS does not hit the network');

for (const assetPath of ['/icons/icon-192.png', '/manifest.webmanifest', '/js/other.abcdef1234.js']) {
  ok(dispatchFetch(listeners, assetPath).responded !== null, `static asset ${assetPath} stays cache-first`);
}
ok(dispatchFetch(listeners, '/').responded !== null, 'precached root "./" stays cache-first');
ok(dispatchFetch(listeners, '/boards', { mode: 'navigate' }).responded !== null, 'navigations stay network-first with fallback');
ok(dispatchFetch(listeners, 'https://fonts.gstatic.com/s/font.woff2').responded !== null, 'cross-origin stays stale-while-revalidate');

console.log(`\n${pass} ok, ${fail} failed`);
if (fail) process.exit(1);
