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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-arena-abuse-'));
process.env.ARENAS_FILE = path.join(TMP, 'arenas.json');
process.env.BOARDS_FILE = path.join(TMP, 'boards.json');
process.env.TRUST_PROXY = '1';

const arenaStore = require('./arenas.js');
const { _terminateCityWorker } = require('./arena-validate.js');
const rateLimit = require('./rate-limit.js');
const api = require('./http-api.js');
const { arenaOwnerKey } = require('./arena-api.js');

const server = http.createServer((req, res) => { if (!api.handleApi(req, res)) { res.writeHead(404); res.end(); } });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

let ipCounter = 0;
const freshIp = () => `10.3.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
function request(method, route, { body, rawBody, headers = {}, ip = freshIp() } = {}) {
  return new Promise(resolve => {
    const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
    const finalHeaders = { 'x-real-ip': ip, ...headers };
    if (payload !== undefined) {
      finalHeaders['content-type'] = 'application/json';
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

const arenaDef = (name, edits = {}) => ({
  v: 1, name, size: 'P', seed: 'CHK001', edits: { roads: [], blocks: [], landmarks: [], ...edits },
});
const publish = (def, options) => request('POST', '/arenas', { body: def, ...options });
const armyNode = loadCity('CROOM1', JSON.stringify(arenaDef('Probe'))).run('nodes.findIndex(node => !node.live)');
const cityRejectedDef = name => arenaDef(name, { roads: [[armyNode - 1, armyNode, 1]] });

console.log('# global publish bucket');
{
  const globalRate = api.GLOBAL_BUCKET_RATES.arenaPublish;
  ok(globalRate.perMinute * 60 === 30 && globalRate.burst === 30, 'global publish bucket is 30 per hour');
  const savedRate = { ...globalRate };
  api._reset();
  Object.assign(globalRate, { perMinute: 0.5, burst: 2 });
  const answers = [];
  for (let attempt = 0; attempt < 3; attempt++) answers.push(await publish(arenaDef(`Global ${attempt}`)));
  Object.assign(globalRate, savedRate);
  api._reset();
  ok(answers[0].status === 200 && answers[1].status === 200, 'publishes within the global budget pass');
  ok(answers[2].status === 429 && answers[2].body.error === 'rate_limited' && Number(answers[2].headers['retry-after']) >= 1, 'publish over the global budget answers 429 with retry-after');
}

console.log('# parallel publishes and the global bucket');
{
  const globalRate = api.GLOBAL_BUCKET_RATES.arenaPublish;
  const savedRate = { ...globalRate };
  api._reset();
  Object.assign(globalRate, { perMinute: 0.5, burst: 2 });
  const answers = await Promise.all([1, 2, 3, 4].map(owner => publish(arenaDef(`Parallel ${owner}`), { ip: `10.9.${owner}.1` })));
  Object.assign(globalRate, savedRate);
  api._reset();
  const statuses = answers.map(answer => answer.status).sort().join();
  ok(statuses === '200,200,429,429', `parallel publishes cannot pass the global bucket during the city check (${statuses})`);
}

console.log('# publish limits are charged only on a successful publish');
{
  const globalRate = api.GLOBAL_BUCKET_RATES.arenaPublish;
  const savedRate = { ...globalRate };
  api._reset();
  Object.assign(globalRate, { perMinute: 0.5, burst: 2 });
  const rejected = [];
  for (let attempt = 0; attempt < 3; attempt++) rejected.push(await publish(cityRejectedDef(`Spent ${attempt}`)));
  ok(rejected.every(answer => answer.status === 422), 'city-rejected publishes answer 422 and do not hit the global limit');
  const first = await publish(arenaDef('Charged first'));
  ok(first.status === 200 && typeof first.body.token === 'string', 'a valid publish after three rejected ones answers 200');
  const repeats = [];
  for (let attempt = 0; attempt < 3; attempt++) repeats.push(await publish(arenaDef('Charged first')));
  ok(repeats.every(answer => answer.status === 200 && answer.body.existing === true), 'republishing the same arena answers existing');
  const second = await publish(arenaDef('Charged second'));
  ok(second.status === 200 && typeof second.body.token === 'string', 'existing answers did not spend the global bucket');
  const third = await publish(arenaDef('Charged third'));
  ok(third.status === 429 && Number(third.headers['retry-after']) >= 1, 'only successful publishes spent the two global tokens');
  Object.assign(globalRate, savedRate);
  api._reset();
}

console.log('# per-owner publish limit');
{
  api._reset();
  const answers = [];
  for (let attempt = 0; attempt < 6; attempt++) answers.push(await publish(arenaDef(`Owner limit ${attempt}`), { ip: `2001:db8:5:${attempt + 1}::1` }));
  ok(answers.slice(0, 5).every(answer => answer.status === 200), 'five publishes from one /48 pass, each from another /64');
  ok(answers[5].status === 429 && answers[5].body.error === 'rate_limited' && Number(answers[5].headers['retry-after']) >= 1, 'the sixth publish from the same /48 answers 429 with retry-after');
  const sameArenaAgain = await publish(arenaDef('Owner limit 0'), { ip: '2001:db8:5:9::1' });
  ok(sameArenaAgain.status === 200 && sameArenaAgain.body.existing === true, 'an existing answer is still served to a limited owner');
  const otherNetwork = await publish(arenaDef('Owner limit other'), { ip: '2001:db8:6:1::1' });
  ok(otherNetwork.status === 200 && typeof otherNetwork.body.token === 'string', 'another /48 is not limited');
  api._reset();
}

console.log('# owner key by IPv6 /48');
{
  const sameNetwork = [arenaOwnerKey('2001:db8:1:1::1'), arenaOwnerKey('2001:db8:1:2::9'), arenaOwnerKey('2001:db8:1:ffff:1:2:3:4')];
  ok(new Set(sameNetwork).size === 1, 'IPv6 addresses sharing a /48 share one arena owner');
  ok(arenaOwnerKey('2001:db8:2:1::1') !== sameNetwork[0], 'IPv6 addresses in another /48 are another owner');
  ok(arenaOwnerKey('203.0.113.7') === rateLimit.hashIp('203.0.113.7'), 'IPv4 owner key is the hashed address');
  ok(arenaOwnerKey('::ffff:203.0.113.7') === arenaOwnerKey('203.0.113.7'), 'mapped IPv4 owner key equals the IPv4 one');
  ok(rateLimit.rateLimitKey('2001:db8:1:1::1') !== rateLimit.rateLimitKey('2001:db8:1:2::1'), 'run and board routes still group IPv6 by /64');
}

console.log('# CORS on state-changing arena routes');
{
  const evil = { origin: 'https://evil.example' };
  const refusedPublish = await publish(arenaDef('Cors evil'), { headers: evil });
  ok(refusedPublish.status === 200 && !('access-control-allow-origin' in refusedPublish.headers), 'POST from a foreign origin gets no allow-origin header');
  const localPublish = await publish(arenaDef('Cors local'), { headers: { origin: 'http://localhost:5173' } });
  ok(localPublish.headers['access-control-allow-origin'] === 'http://localhost:5173', 'POST from http://localhost:5173 is allowed');
  const loopbackPublish = await publish(arenaDef('Cors loopback'), { headers: { origin: 'http://127.0.0.1' } });
  ok(loopbackPublish.headers['access-control-allow-origin'] === 'http://127.0.0.1', 'POST from http://127.0.0.1 without port is allowed');
  const lookalike = await publish(arenaDef('Cors lookalike'), { headers: { origin: 'http://localhost.evil.example' } });
  ok(!('access-control-allow-origin' in lookalike.headers), 'a localhost lookalike origin is refused');
  const noOrigin = await publish(arenaDef('Cors none'));
  ok(noOrigin.status === 200 && typeof noOrigin.body.token === 'string', 'POST without Origin still works');

  const preflightEvil = await request('OPTIONS', `/arenas/${noOrigin.body.id}`, { headers: { ...evil, 'access-control-request-method': 'DELETE' } });
  ok(preflightEvil.status === 204 && !('access-control-allow-origin' in preflightEvil.headers), 'DELETE preflight from a foreign origin gets no allow-origin header');
  const preflightLocal = await request('OPTIONS', `/arenas/${noOrigin.body.id}`, { headers: { origin: 'http://localhost:8787', 'access-control-request-method': 'DELETE' } });
  ok(preflightLocal.headers['access-control-allow-origin'] === 'http://localhost:8787' && preflightLocal.headers['access-control-allow-methods'].includes('DELETE'), 'DELETE preflight from localhost is allowed');
  const preflightPost = await request('OPTIONS', '/arenas', { headers: { ...evil, 'access-control-request-method': 'POST' } });
  ok(!('access-control-allow-origin' in preflightPost.headers), 'POST preflight from a foreign origin gets no allow-origin header');
  const deleted = await request('DELETE', `/arenas/${noOrigin.body.id}`, { headers: { ...evil, authorization: `Bearer ${noOrigin.body.token}` } });
  ok(!('access-control-allow-origin' in deleted.headers), 'DELETE response to a foreign origin has no allow-origin header');
  ok((await request('GET', '/arenas', { headers: evil })).headers['access-control-allow-origin'] === '*', 'GET /arenas keeps allow-origin *');
  ok((await request('GET', `/arenas/${localPublish.body.id}`, { headers: evil })).headers['access-control-allow-origin'] === '*', 'GET /arenas/:id keeps allow-origin *');
  ok((await request('GET', '/boards?id=shift:taxi:all', { headers: evil })).headers['access-control-allow-origin'] === '*', 'board routes keep allow-origin *');
  ok((await request('OPTIONS', '/arenas', { headers: { ...evil, 'access-control-request-method': 'GET' } })).headers['access-control-allow-origin'] === '*', 'GET preflight keeps allow-origin *');
}

console.log('# one city check per owner');
{
  const ip = freshIp();
  const answers = await Promise.all([publish(arenaDef('Owner one'), { ip }), publish(arenaDef('Owner two'), { ip })]);
  const statuses = answers.map(answer => answer.status).sort();
  ok(statuses[0] === 200 && statuses[1] === 503, 'two concurrent publishes from one owner: one passes, one answers 503');
  ok(answers.some(answer => answer.body.error === 'busy'), 'the refused publish answers busy');
  ok((await publish(arenaDef('Owner three'), { ip })).status === 200, 'the slot is free again once the check settles');

  const otherIp = freshIp();
  const rejected = await publish(cityRejectedDef('Owner rejected'), { ip: otherIp });
  ok(rejected.status === 422, 'a city-rejected publish answers 422');
  ok((await publish(arenaDef('Owner after rejection'), { ip: otherIp })).status === 200, 'a rejected check releases the owner slot');
}

console.log('# deep JSON');
{
  const depth = 30000;
  const rawBody = `{"a":${'['.repeat(depth)}${']'.repeat(depth)}}`;
  const deep = await request('POST', '/arenas', { rawBody });
  ok(deep.status === 400 && deep.body.error === 'bad_request', '30000-deep body answers 400 bad_request');
  const depthUnderContainerBound = 8000;
  const unserializable = await request('POST', '/arenas', { rawBody: `{"a":${'['.repeat(depthUnderContainerBound)}${']'.repeat(depthUnderContainerBound)}}` });
  ok(unserializable.status === 400 && unserializable.body.error === 'bad_request', '8000-deep body passes the container bound and still answers 400 bad_request');
}

console.log('# bearer scheme');
{
  const created = await publish(arenaDef('Bearer case'));
  const lower = await request('DELETE', `/arenas/${created.body.id}`, { headers: { authorization: `bearer ${created.body.token}` } });
  ok(lower.status === 200, 'lowercase bearer scheme is accepted');
  const second = await publish(arenaDef('Bearer upper'));
  const upper = await request('DELETE', `/arenas/${second.body.id}`, { headers: { authorization: `BEARER ${second.body.token}` } });
  ok(upper.status === 200, 'uppercase BEARER scheme is accepted');
}

arenaStore.flush();
await _terminateCityWorker();
server.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
