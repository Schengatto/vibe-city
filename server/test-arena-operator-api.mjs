import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-arena-api-'));
process.env.ARENAS_FILE = path.join(TMP, 'arenas.json');
process.env.BOARDS_FILE = path.join(TMP, 'boards.json');
process.env.TRUST_PROXY = '1';
const ADMIN_TOKEN = 'operator-token-0123456789abcdefghijklmn';
process.env.ARENA_ADMIN_TOKEN = ADMIN_TOKEN;

const arenaStore = require('./arenas.js');
const { _terminateCityWorker } = require('./arena-validate.js');
const arenaAdmin = require('./arena-admin.js');
const api = require('./http-api.js');
require('./arena-api.js');

const server = http.createServer((req, res) => { if (!api.handleApi(req, res)) { res.writeHead(404); res.end(); } });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

let ipCounter = 0;
const freshIp = () => `10.2.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
function request(method, route, { body, rawBody, headers = {}, ip = freshIp() } = {}) {
  return new Promise(resolve => {
    const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
    const finalHeaders = { 'x-real-ip': ip, ...headers };
    if (payload !== undefined) {
      if (!('content-type' in finalHeaders)) finalHeaders['content-type'] = 'application/json';
      finalHeaders['content-length'] = Buffer.byteLength(payload);
    }
    const req = http.request({ host: '127.0.0.1', port, path: route, method, headers: finalHeaders }, res => {
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });
    req.on('error', error => resolve({ status: 0, error }));
    req.end(payload);
  });
}

const arenaDef = (name, seed = 'CHK001', edits = {}) => ({
  v: 1, name, size: 'P', seed, edits: { roads: [], blocks: [], landmarks: [], ...edits },
});
const publish = (def, options) => request('POST', '/arenas', { body: def, ...options });
const bearer = token => ({ authorization: `Bearer ${token}` });

console.log('# operator delete');
const operatorTarget = (await publish(arenaDef('Operator target', 'OPR001'))).body;
const operatorBearer = bearer(ADMIN_TOKEN);
const wrongOperator = await request('DELETE', `/arenas/${operatorTarget.id}`, { headers: bearer(`${ADMIN_TOKEN}x`) });
ok(wrongOperator.status === 401 && wrongOperator.body.error === 'bad_token', 'a wrong operator token answers 401 bad_token');
ok((await request('GET', `/arenas/${operatorTarget.id}`)).status === 200, 'arena survives a wrong operator token');
const operatorUnknown = await request('DELETE', '/arenas/zzzzzzzzzzzz', { headers: operatorBearer });
ok(operatorUnknown.status === 404 && operatorUnknown.body.error === 'not_found', 'operator delete of an unknown id answers 404 not_found');
const operatorBadId = await request('DELETE', '/arenas/NOPE', { headers: operatorBearer });
ok(operatorBadId.status === 400 && operatorBadId.body.error === 'bad_request', 'operator delete of a malformed id answers 400');
const capturedLines = [];
const originalLog = console.log;
console.log = (...parts) => capturedLines.push(parts.join(' '));
const operatorDeleted = await request('DELETE', `/arenas/${operatorTarget.id}`, { headers: operatorBearer });
console.log = originalLog;
ok(operatorDeleted.status === 200 && operatorDeleted.body.ok === true, 'operator token deletes an arena it does not own');
ok(capturedLines.some(line => line.includes('operator delete') && line.includes(operatorTarget.id)), 'operator delete is logged with the arena id');
arenaStore.flush();
ok(!(operatorTarget.id in JSON.parse(fs.readFileSync(process.env.ARENAS_FILE, 'utf8')).arenas), 'operator delete is persisted');
ok((await request('GET', `/arenas/${operatorTarget.id}`)).status === 404, 'operator deleted arena is gone');
ok((await request('DELETE', `/arenas/${operatorTarget.id}`, { headers: operatorBearer })).status === 404, 'second operator delete answers 404');
const ownerStillWorks = await publish(arenaDef('Owner path', 'OWN001'));
ok((await request('DELETE', `/arenas/${ownerStillWorks.body.id}`, { headers: bearer(ownerStillWorks.body.token) })).status === 200, 'owner token still deletes with the operator path enabled');

const disabledScenarios = [['unset', undefined], ['shorter than 32 chars', ADMIN_TOKEN.slice(0, 31)]];
for (const [label, configured] of disabledScenarios) {
  const original = console.log;
  console.log = () => {};
  arenaAdmin._setAdminToken(configured);
  console.log = original;
  const guarded = (await publish(arenaDef(`Disabled ${label}`, 'DIS001'))).body;
  const attempt = await request('DELETE', `/arenas/${guarded.id}`, { headers: bearer(configured ?? ADMIN_TOKEN) });
  ok(attempt.status === 401 && attempt.body.error === 'bad_token', `operator token ${label}: existing arena answers 401 bad_token`);
  ok((await request('GET', `/arenas/${guarded.id}`)).status === 200, `operator token ${label}: arena survives`);
  const unknown = await request('DELETE', '/arenas/zzzzzzzzzzzz', { headers: bearer(configured ?? ADMIN_TOKEN) });
  ok(unknown.status === 404 && unknown.body.error === 'not_found', `operator token ${label}: unknown id answers 404 not_found`);
  ok((await request('DELETE', `/arenas/${guarded.id}`, { headers: bearer(guarded.token) })).status === 200, `operator token ${label}: owner token still deletes`);
}
arenaAdmin._setAdminToken(ADMIN_TOKEN);

console.log('# eviction through the API');
{
  const DAY_MS = 24 * 60 * 60 * 1000;
  const fillerId = index => index.toString(36).padStart(12, '0');
  const fillStore = (createdOf, ownerOf) => {
    arenaStore._reset();
    for (let index = 0; index < arenaStore.MAX_ARENAS; index++) {
      arenaStore.publish({ id: fillerId(index), json: '{}', name: `Fill ${index}`, size: 'S', ownerKey: ownerOf(index), now: createdOf(index) });
    }
  };
  const staleFirstId = fillerId(0);
  const evictionPublish = (name, seed) => publish(arenaDef(name, seed));

  fillStore(index => Date.now() - 40 * DAY_MS + index, index => `filler-${index}`);
  const evictingPublish = await evictionPublish('Evicting', 'EVC001');
  ok(evictingPublish.status === 200 && evictingPublish.body.ok === true, 'publish into a full store with stale arenas answers 200');
  ok((await request('GET', `/arenas/${staleFirstId}`)).status === 404, 'the oldest stale arena was evicted');
  ok((await request('GET', `/arenas/${evictingPublish.body.id}`)).status === 200, 'the new arena is stored');

  fillStore(index => Date.now() - 5 * DAY_MS + index, index => `filler-${index}`);
  const refused = await evictionPublish('Not evicting', 'EVC002');
  ok(refused.status === 507 && refused.body.error === 'store_full', 'a full store without stale arenas keeps answering 507 store_full');
  ok((await request('GET', `/arenas/${staleFirstId}`)).status === 200, 'nothing was evicted');

  const cappedOwnerKey = require('./arena-api.js').arenaOwnerKey('10.9.9.9');
  fillStore(
    index => Date.now() - 40 * DAY_MS + index,
    index => (index < arenaStore.MAX_ARENAS_PER_OWNER ? cappedOwnerKey : `filler-${index}`),
  );
  const ownerRefused = await request('POST', '/arenas', { body: arenaDef('Owner capped', 'EVC003'), ip: '10.9.9.9' });
  ok(ownerRefused.status === 429 && ownerRefused.body.error === 'owner_full', 'owner cap answers 429 owner_full on a full store');
  ok((await request('GET', `/arenas/${staleFirstId}`)).status === 200, 'a publish refused for the owner cap evicts nothing');
  arenaStore._reset();
}

arenaStore.flush();
await _terminateCityWorker();
server.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
