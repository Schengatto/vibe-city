import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = name => fs.readFileSync(path.join(rootDir, name), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const plain = value => JSON.parse(JSON.stringify(value));

const definition = { v: 1, name: 'Test', size: 'P', seed: 7, edits: { roads: [], blocks: [], landmarks: [] } };
const jsonResponse = (status, body) => ({ status, json: async () => body });
const answering = (status, body) => async () => jsonResponse(status, body);

function createHarness({ storeThrows = false } = {}) {
  const storage = new Map();
  const calls = [];
  const timers = [];
  const harness = { calls, timers, storage, nextFetch: null, apiBase: 'https://api.test' };
  const context = vm.createContext({
    runApiBase: () => harness.apiBase,
    canonicalArenaJson: def => JSON.stringify(def),
    store: {
      get: (key, fallback) => { if (storeThrows) throw new Error('unavailable'); return storage.has(key) ? storage.get(key) : fallback; },
      set: (key, value) => { if (storeThrows) throw new Error('unavailable'); storage.set(key, value); },
    },
    AbortController,
    setTimeout: (callback, ms) => { timers.push({ callback, ms, cleared: false }); return timers.length - 1; },
    clearTimeout: handle => { if (timers[handle]) timers[handle].cleared = true; },
    fetch: (url, options) => { calls.push({ url, options }); return harness.nextFetch(url, options); },
  });
  for (const file of ['js/arena/arena-editor-errors.js', 'js/arena/arena-publish.js']) vm.runInContext(readSource(file), context, { filename: file });
  harness.send = def => vm.runInContext('arenaPublishSend(def)', Object.assign(context, { def }));
  return harness;
}

console.log('success');
{
  const h = createHarness();
  h.nextFetch = answering(200, { ok: true, id: 'abc', token: 'tok1' });
  h.storage.set('arenaTokens', { old: 'tokOld' });
  const result = plain(await h.send(definition));
  ok(h.calls.length === 1 && h.calls[0].url === 'https://api.test/arenas' && h.calls[0].options.method === 'POST', 'posts to /arenas');
  ok(h.calls[0].options.headers['content-type'] === 'application/json' && h.calls[0].options.body === JSON.stringify(definition), 'posts canonical json to /arenas with json content type');
  ok(JSON.stringify(result) === JSON.stringify({ ok: true, id: 'abc', existing: false }), 'success reports id');
  ok(JSON.stringify(h.storage.get('arenaTokens')) === JSON.stringify({ old: 'tokOld', abc: 'tok1' }), 'success stores token under arenaTokens keyed by id');
}
{
  const h = createHarness();
  h.nextFetch = answering(200, { ok: true, id: 'abc', existing: true });
  const result = plain(await h.send(definition));
  ok(result.ok && result.existing === true && !h.storage.has('arenaTokens'), 'existing:true stores nothing and reports existing');
}
{
  const h = createHarness({ storeThrows: true });
  h.nextFetch = answering(200, { ok: true, id: 'abc', token: 'tok1' });
  const result = plain(await h.send(definition));
  ok(result.ok === true && result.id === 'abc', 'unavailable store does not break a successful publish');
}
{
  const h = createHarness();
  h.storage.set('arenaTokens', ['junk']);
  h.nextFetch = answering(200, { ok: true, id: 'abc', token: 'tok1' });
  await h.send(definition);
  ok(JSON.stringify(h.storage.get('arenaTokens')) === JSON.stringify({ abc: 'tok1' }), 'corrupt token store is replaced');
}

console.log('refusals');
{
  const h = createHarness();
  h.nextFetch = answering(422, { ok: false, error: 'invalid_arena', errors: [{ code: 'block-unreachable', at: [1, 2] }] });
  const result = plain(await h.send(definition));
  ok(result.ok === false && result.error === 'invalid_arena' && result.errors.length === 1 && result.errors[0].code === 'block-unreachable', '422 returns invalid_arena with errors array');
}
for (const [status, error] of [[429, 'rate_limited'], [429, 'owner_full'], [503, 'busy'], [503, 'check_failed'], [507, 'store_full'], [413, 'too_large']]) {
  const h = createHarness();
  h.nextFetch = answering(status, { ok: false, error });
  const result = plain(await h.send(definition));
  ok(result.ok === false && result.error === error && !('errors' in result), status + ' ' + error + ' returns its error code');
}
{
  const h = createHarness();
  h.nextFetch = answering(400, { ok: false, error: 'bad_json' });
  ok((await h.send(definition)).error === 'bad_request', '400 returns bad_request');
}
for (const error of ['id_collision', 'not_found', 'bad_token', 'something_new']) {
  const h = createHarness();
  h.nextFetch = answering(409, { ok: false, error });
  ok((await h.send(definition)).error === 'server_error', 'unlisted server code ' + error + ' returns server_error');
}
{
  const h = createHarness();
  h.nextFetch = async () => ({ status: 502, json: async () => { throw new Error('not json'); } });
  ok((await h.send(definition)).error === 'server_error', 'non-json body returns server_error');
  h.nextFetch = answering(200, null);
  ok((await h.send(definition)).error === 'server_error', 'empty json body returns server_error');
  h.nextFetch = answering(200, { ok: true });
  ok((await h.send(definition)).error === 'server_error', 'success without id returns server_error');
}

console.log('network');
{
  const h = createHarness();
  h.nextFetch = async () => { throw new TypeError('failed to fetch'); };
  ok((await h.send(definition)).error === 'network', 'fetch rejection returns network');
}
{
  const h = createHarness();
  h.apiBase = null;
  ok((await h.send(definition)).error === 'network' && h.calls.length === 0, 'missing server url returns network without a request');
}
{
  const h = createHarness();
  h.nextFetch = (url, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const pending = h.send(definition);
  ok(h.timers.length === 1 && h.timers[0].ms === 8000, 'request arms an 8 s abort timer');
  h.timers[0].callback();
  ok((await pending).error === 'network' && h.timers[0].cleared, 'timeout aborts the request, returns network and clears the timer');
  h.nextFetch = answering(200, { ok: true, id: 'again' });
  ok((await h.send(definition)).ok === true && h.calls.length === 2, 'a call after a timeout sends again');
}

console.log('in flight');
{
  const h = createHarness();
  let release;
  h.nextFetch = () => new Promise(resolve => { release = () => resolve(jsonResponse(200, { ok: true, id: 'abc', token: 't' })); });
  const first = h.send(definition);
  const second = h.send(definition);
  ok(first === second && h.calls.length === 1, 'double call while in flight sends one request');
  release();
  await first;
  h.nextFetch = answering(200, { ok: true, id: 'abc', existing: true });
  const third = await h.send(definition);
  ok(third.ok && h.calls.length === 2, 'a call after completion sends a new request');
}
{
  const h = createHarness();
  h.nextFetch = async () => { throw new Error('boom'); };
  await h.send(definition);
  h.nextFetch = answering(200, { ok: true, id: 'x' });
  ok((await h.send(definition)).ok === true && h.calls.length === 2, 'a call after a failure sends again');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
