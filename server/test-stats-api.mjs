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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-stats-api-'));
const STATS_FILE = path.join(TMP, 'stats.json');
const ADMIN_TOKEN = 'a'.repeat(40);
process.env.STATS_FILE = STATS_FILE;
process.env.ARENA_ADMIN_TOKEN = ADMIN_TOKEN;
process.env.TRUST_PROXY = '1';

const stats = require('./stats-store.js');
const { validateStatsEvent } = require('./stats-api.js');
const api = require('./http-api.js');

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

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 5, 15, 12);
const dayAt = (offsetDays, nowMs = NOW) => new Date(nowMs + offsetDays * DAY_MS).toISOString().slice(0, 10);
const uuid = n => `${String(n).padStart(8, '0')}-abcd-4abc-8abc-000000000000`;
const eventBody = (overrides = {}) => ({
  id: uuid(1), day0: dayAt(0, Date.now()), event: 'visit', lang: 'it', touch: true, ...overrides,
});
const payloadOf = (n, overrides = {}) => ({ id: uuid(n), day0: dayAt(0), event: 'visit', lang: 'it', touch: false, ...overrides });
const bearer = token => ({ authorization: `Bearer ${token}` });
const today = () => stats.summary(1, Date.now())[0];

const first = await request('POST', '/stats/event', { body: eventBody() });
ok(first.status === 200 && first.body.ok === true, 'valid visit answers 200 ok');
const todaySummary = today();
ok(todaySummary.newIds === 1 && todaySummary.newByLang.it === 1 && todaySummary.newTouch === 1, 'visit counted as new id, it, touch');

stats._reset();
ok(stats.recordEvent(payloadOf(2), NOW) === 'counted', 'first visit counted');
ok(stats.recordEvent(payloadOf(2), NOW) === 'duplicate', 'same id and event the same day is a duplicate');
ok(stats.summary(1, NOW)[0].events.visit === 1, 'duplicate does not increment events.visit');
ok(stats.recordEvent(payloadOf(2, { day0: dayAt(1) }), NOW + DAY_MS) === 'counted', 'next server day counts again');

stats._reset();
stats.recordEvent(payloadOf(3, { day0: dayAt(-1) }), NOW);
stats.recordEvent(payloadOf(4, { day0: dayAt(-7) }), NOW);
stats.recordEvent(payloadOf(5, { day0: dayAt(-3) }), NOW);
const returns = stats.summary(8, NOW);
ok(returns[1].returnD1 === 1 && returns[1].returnD7 === 0, 'day0 yesterday gives returnD1 on yesterday');
ok(returns[7].returnD7 === 1 && returns[7].returnD1 === 0, 'day0 today-7 gives returnD7 on that record');
ok(returns[3].returnD1 === 0 && returns[3].returnD7 === 0, 'day0 today-3 gives neither');
ok(returns[0].newIds === 0 && returns[0].events.visit === 3, 'returning visits are events but not new ids');

stats._reset();
stats.recordEvent(payloadOf(6, { event: 'name_set' }), NOW);
stats.recordEvent(payloadOf(7, { event: 'name_set', day0: dayAt(-5) }), NOW);
const nameSet = stats.summary(1, NOW)[0];
ok(nameSet.events.name_set === 2 && nameSet.newEvents.name_set === 1, 'name_set counts newEvents only for day0 today');
ok(nameSet.newIds === 0, 'name_set never counts as a new id');

stats._reset();
const before = JSON.stringify(stats.summary(2, Date.now()));
const rejected = {
  'extra key': { ...eventBody(), name: 'x' },
  'uppercase id': eventBody({ id: uuid(1).toUpperCase() }),
  'v1 uuid': eventBody({ id: '00000001-0000-1000-8000-000000000000' }),
  'day0 too far ahead': eventBody({ day0: dayAt(2, Date.now()) }),
  'day0 too old': eventBody({ day0: dayAt(-401, Date.now()) }),
  'impossible date': eventBody({ day0: '2026-02-30' }),
  'unknown event': eventBody({ event: 'click' }),
  'unknown lang': eventBody({ lang: 'fr' }),
  'string touch': eventBody({ touch: 'yes' }),
};
for (const [label, body] of Object.entries(rejected)) {
  const response = await request('POST', '/stats/event', { body });
  ok(response.status === 400 && response.body.error === 'bad_request', `${label} answers 400 bad_request`);
}
const arrayBody = await request('POST', '/stats/event', { rawBody: '[]' });
ok(arrayBody.status === 400, 'array body answers 400');
ok(JSON.stringify(stats.summary(2, Date.now())) === before, 'rejected bodies leave the summary unchanged');
ok(validateStatsEvent({ ...eventBody(), touch: false }, Date.now())?.touch === false, 'validator accepts a valid body');
ok(validateStatsEvent(null, Date.now()) === null, 'validator rejects null');

const plain = await request('POST', '/stats/event', { rawBody: JSON.stringify(eventBody()), headers: { 'content-type': 'text/plain' } });
ok(plain.status === 415, 'text/plain body answers 415');

const burstIp = freshIp();
const burst = [];
for (let attempt = 0; attempt < 13; attempt++) burst.push(await request('POST', '/stats/event', { body: eventBody({ id: uuid(100 + attempt) }), ip: burstIp }));
ok(burst.slice(0, 12).every(response => response.status === 200), 'first 12 posts from one IP pass');
ok(burst[12].status === 429 && Boolean(burst[12].headers['retry-after']), 'the 13th post from one IP is 429 with retry-after');

stats._reset({ maxKeys: 3 });
const results = [1, 2, 3, 4].map(n => stats.recordEvent(payloadOf(200 + n), NOW));
ok(results[3] === 'capped' && results.slice(0, 3).every(result => result === 'counted'), 'fourth new id is capped');
ok(stats.summary(1, NOW)[0].events.visit === 3, 'capped event is not counted');
ok(stats.recordEvent(payloadOf(201), NOW) === 'duplicate', 'known key stays a duplicate when the cap is reached');
const cappedHttp = await request('POST', '/stats/event', { body: eventBody({ id: uuid(300) }) });
ok(cappedHttp.status === 200 && cappedHttp.body.ok === true, 'capped event still answers 200');

stats._reset();
const noHeader = await request('GET', '/stats/summary');
ok(noHeader.status === 401 && noHeader.body.error === 'bad_token', 'summary without header answers 401');
const wrongToken = await request('GET', '/stats/summary', { headers: bearer('b'.repeat(40)) });
ok(wrongToken.status === 401, 'summary with a wrong token answers 401');
const summaryResponse = await request('GET', '/stats/summary', { headers: bearer(ADMIN_TOKEN) });
const dayList = summaryResponse.body.days;
ok(summaryResponse.status === 200 && summaryResponse.body.ok === true && dayList.length === 30, 'summary with the right token answers 30 days');
ok(dayList[0].day === dayAt(0, Date.now()) && dayList[0].day > dayList[1].day, 'summary is newest first');
ok(dayList[0].d1Rate === null && dayList[0].d7Rate === null && dayList[0].newIds === 0, 'rates are null when newIds is 0');
const sevenDays = await request('GET', '/stats/summary?days=7', { headers: bearer(ADMIN_TOKEN) });
ok(sevenDays.body.days.length === 7, 'days query param is honoured');
const badDays = await request('GET', '/stats/summary?days=401', { headers: bearer(ADMIN_TOKEN) });
ok(badDays.status === 400, 'days above 400 answers 400');

stats._reset();
stats.recordEvent(payloadOf(400, { day0: dayAt(-1) }), NOW);
stats.recordEvent(payloadOf(401), NOW);
stats.recordEvent(payloadOf(402), NOW);
const rates = stats.summary(2, NOW);
ok(rates[0].newIds === 2 && rates[1].returnD1 === 1 && rates[1].newIds === 0, 'new ids and returns land on their own days');

stats._reset();
stats.recordEvent(payloadOf(500, { touch: true }), NOW);
stats.recordEvent(payloadOf(501, { day0: dayAt(-1) }), NOW);
const expectedAggregates = JSON.stringify(stats.summary(3, NOW));
stats.flush();
const rawFile = fs.readFileSync(STATS_FILE, 'utf8');
ok(!rawFile.includes(uuid(500)) && !rawFile.includes(uuid(501)) && !rawFile.includes('10.'), 'file holds no id and no IP');
ok(JSON.parse(rawFile).version === 1, 'file has version 1');
for (const modulePath of ['./stats-store.js', './stats-file.js']) delete require.cache[require.resolve(modulePath)];
const reloaded = require('./stats-store.js');
ok(JSON.stringify(reloaded.summary(3, NOW)) === expectedAggregates, 'aggregates survive a reload');

reloaded._reset();
fs.writeFileSync(STATS_FILE, '{not json');
for (const modulePath of ['./stats-store.js', './stats-file.js']) delete require.cache[require.resolve(modulePath)];
const afterCorrupt = require('./stats-store.js');
ok(fs.readdirSync(TMP).some(name => name.startsWith('stats.json.bad-')), 'corrupt file is renamed to stats.json.bad-*');
ok(afterCorrupt.summary(1, NOW)[0].events.visit === 0, 'store starts empty after a corrupt file');

server.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
