import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCity } from './arena-test-kit.mjs';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-arena-api-'));
process.env.ARENAS_FILE = path.join(TMP, 'arenas.json');
process.env.BOARDS_FILE = path.join(TMP, 'boards.json');
process.env.TRUST_PROXY = '1';

const arenaStore = require('./arenas.js');
const { _terminateCityWorker, validateArenaText } = require('./arena-validate.js');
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

console.log('# publish, list, get');
const validDef = arenaDef('Check arena');
const published = await publish(validDef);
ok(published.status === 200 && published.body.ok === true, 'valid POST answers 200');
ok(/^[0-9a-z]{12}$/.test(published.body.id), 'POST answers a 12-char id');
ok(typeof published.body.token === 'string' && published.body.token.length > 20, 'POST answers a delete token');
const arenaId = published.body.id;
const arenaToken = published.body.token;

const listed = await request('GET', '/arenas');
const listedEntry = listed.body.arenas.find(entry => entry.id === arenaId);
ok(listed.status === 200 && Boolean(listedEntry), 'GET /arenas lists the published arena');
ok(listedEntry.name === 'Check arena' && listedEntry.size === 'P' && listedEntry.plays === 0 && Number.isFinite(listedEntry.created), 'list entry carries name, size, plays 0 and created');
ok(!('json' in listedEntry) && !('token' in listedEntry) && !('tokenHash' in listedEntry), 'list entry leaks no definition or token');

const fetched = await request('GET', `/arenas/${arenaId}`);
ok(fetched.status === 200 && fetched.body.id === arenaId && fetched.body.arena.name === 'Check arena' && fetched.body.arena.seed === 'CHK001', 'GET /arenas/:id returns the definition');
const limited = await request('GET', '/arenas?limit=1');
ok(limited.status === 200 && limited.body.arenas.length === 1, 'GET /arenas honours limit');

console.log('# idempotent republish and races');
const again = await publish(validDef);
ok(again.status === 200 && again.body.ok === true && again.body.existing === true && again.body.id === arenaId, 'same definition again answers existing');
ok(!('token' in again.body), 'existing answer carries no token');

const raceDef = arenaDef('Race arena', 'CHK002');
const raced = await Promise.all([publish(raceDef), publish(raceDef)]);
const withToken = raced.filter(answer => typeof answer.body.token === 'string');
const withExisting = raced.filter(answer => answer.body.existing === true);
ok(raced.every(answer => answer.status === 200), 'both racing POSTs answer 200');
ok(withToken.length === 1 && withExisting.length === 1, 'racing POSTs: one token, one existing');
ok(raced[0].body.id === raced[1].body.id, 'racing POSTs share the id');

console.log('# invalid input');
const badRoads = Array.from({ length: 500 }, () => [-1, -1, 5]);
const invalid = await publish(arenaDef('Bad roads', 'CHK003', { roads: badRoads }));
ok(invalid.status === 422 && invalid.body.error === 'invalid_arena', 'invalid arena answers 422 invalid_arena');
ok(Array.isArray(invalid.body.errors) && invalid.body.errors.length === 20, 'invalid arena reports exactly 20 errors');

const oversized = await publish(arenaDef('x'.repeat(40000)));
ok(oversized.status === 413 && oversized.body.error === 'too_large', '40000-char definition answers 413');
const wrongType = await request('POST', '/arenas', { rawBody: JSON.stringify(validDef), headers: { 'content-type': 'text/plain' } });
ok(wrongType.status === 415, 'non-JSON content type answers 415');
const notAnObject = await request('POST', '/arenas', { rawBody: '[1,2]' });
ok(notAnObject.status === 400, 'JSON array body answers 400');

console.log('# city check rejection');
const armyNode = loadCity('CROOM1', JSON.stringify(arenaDef('Probe', 'CHK001'))).run('nodes.findIndex(node => !node.live)');
const armyRoad = [armyNode - 1, armyNode, 1];
const cityRejectedBody = { edits: { landmarks: [], blocks: [], roads: [armyRoad] }, seed: 'CHK001', size: 'P', name: 'Army road', v: 1 };
const cityRejectedId = validateArenaText(JSON.stringify(cityRejectedBody)).id;
ok(JSON.stringify(cityRejectedBody) !== validateArenaText(JSON.stringify(cityRejectedBody)).json, 'the city-rejected body is not in canonical form');
const storedBefore = arenaStore.list(100).length;
const cityRejected = await publish(cityRejectedBody);
ok(cityRejected.status === 422 && cityRejected.body.error === 'invalid_arena', 'an arena the city rejects answers 422 invalid_arena');
ok(Array.isArray(cityRejected.body.errors) && cityRejected.body.errors.some(error => error.code === 'road-on-army'), 'city rejection reports road-on-army');
ok((await request('GET', `/arenas/${cityRejectedId}`)).status === 404, 'a city-rejected arena is not stored');
ok(arenaStore.list(100).length === storedBefore, 'a city-rejected publish leaves the store unchanged');

console.log('# publish rate limit');
{
  const ip = freshIp();
  const answers = [];
  for (let attempt = 0; attempt < 4; attempt++) answers.push(await publish(arenaDef(`Limit ${attempt}`, 'CHK004'), { ip }));
  ok(answers.slice(0, 3).every(answer => answer.status === 200), 'first three POSTs from one IP pass');
  ok(answers[3].status === 429 && Number(answers[3].headers['retry-after']) >= 1, 'fourth POST within a minute answers 429 with retry-after');
}

console.log('# ids');
ok((await request('GET', '/arenas/ABCDEF123456')).status === 400, 'uppercase id answers 400');
ok((await request('GET', '/arenas/abc')).status === 400, 'short id answers 400');
ok((await request('GET', '/arenas/%61bcdef12345')).status === 400, 'percent-encoded id answers 400');
ok((await request('GET', '/arenas/zzzzzzzzzzzz')).status === 404, 'unknown valid id answers 404');
ok((await request('DELETE', '/arenas/abc', { headers: bearer(arenaToken) })).status === 400, 'DELETE with bad id answers 400');

console.log('# delete');
const noToken = await request('DELETE', `/arenas/${arenaId}`);
ok(noToken.status === 401 && noToken.body.error === 'bad_token', 'DELETE without token answers 401');
const wrongToken = await request('DELETE', `/arenas/${arenaId}`, { headers: bearer('wrong-token') });
ok(wrongToken.status === 401, 'DELETE with wrong token answers 401');
const malformedAuth = await request('DELETE', `/arenas/${arenaId}`, { headers: { authorization: arenaToken } });
ok(malformedAuth.status === 401, 'DELETE without Bearer scheme answers 401');
ok((await request('GET', `/arenas/${arenaId}`)).status === 200, 'arena survives refused deletes');
const deleted = await request('DELETE', `/arenas/${arenaId}`, { headers: bearer(arenaToken) });
ok(deleted.status === 200 && deleted.body.ok === true, 'DELETE with the right token answers 200');
ok((await request('GET', `/arenas/${arenaId}`)).status === 404, 'GET after delete answers 404');
ok((await request('DELETE', `/arenas/${arenaId}`, { headers: bearer(arenaToken) })).status === 404, 'second DELETE answers 404');

console.log('# preflight and methods');
const preflight = await request('OPTIONS', `/arenas/${arenaId}`);
ok(preflight.status === 204 && preflight.headers['access-control-allow-methods'].includes('DELETE'), 'OPTIONS /arenas/:id answers 204 allowing DELETE');
const wrongMethod = await request('POST', `/arenas/${arenaId}`, { body: {} });
ok(wrongMethod.status === 405 && /DELETE/.test(wrongMethod.headers.allow), 'POST on an id route answers 405 listing DELETE');

arenaStore.flush();
await _terminateCityWorker();
server.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
