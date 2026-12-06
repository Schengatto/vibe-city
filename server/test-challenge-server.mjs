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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-challenge-server-'));
process.env.BOARDS_FILE = path.join(TMP, 'boards.json');
process.env.TRUST_PROXY = '1';

const boards = require('./boards.js');
const api = require('./http-api.js');
const { hasValidator, worldSize } = require('./run-validate.js');
require('./validators');
const { checkShiftLog, shiftScoreExtras } = require('./validators/shift.js');
shiftScoreExtras.length = 0;
const { checkStart, validateChallenge, pruneChallengeBoards, currentChallenge } = require('./validators/challenge.js');
const { loadPureScript } = require('./pure-scripts.js');
const { challengeById, currentChallengeIds } = loadPureScript('challenges/challenge-def.js', ['challengeById', 'currentChallengeIds']);
const { jobScore, SHIFT_RULES_VERSION } = loadPureScript('missions/job-score.js', ['jobScore', 'SHIFT_RULES_VERSION']);

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const MINUTE_MS = 60_000;
const FRAMES_PER_MINUTE = 3600;
const MUTATOR_POOL = ['night', 'traffic2x', 'glassCars', 'tightClock', 'crowds'];
const fareTip = (pay, timerLeft) => timerLeft > 0 ? Math.ceil(pay * 0.5 / 5) * 5 : 0;
const quickBonus = (pay, timerLeft, timerTotal) => timerLeft > timerTotal * 0.5 ? 20 : 0;
const inTimeBonus = (pay, timerLeft) => timerLeft > 0 ? 20 : 0;
const ladderFactor = jobIndex => Math.max(0.65, 1 - 0.05 * jobIndex);
const MISSION_FORMULAS = {
  taxi: { pay: distance => 15 + Math.round(distance * 0.022 / 5) * 5, timer: (distance, jobIndex) => (Math.round(distance / 3.3) + 240) * ladderFactor(jobIndex), tip: fareTip, pickup: true },
  pizza: { pay: distance => 20 + Math.round(distance * 0.025 / 5) * 5, timer: (distance, jobIndex) => (Math.round(distance / 3.4) + 240) * ladderFactor(jobIndex), tip: fareTip, pickup: true },
  ambulance: { pay: distance => 30 + Math.round(distance * 0.03 / 5) * 5, timer: (distance, jobIndex) => (Math.round(distance / 3.3) + 240) * ladderFactor(jobIndex), tip: fareTip, pickup: true },
  patrol: { pay: () => 45, timer: distance => Math.round(distance / 2.9) + 840, tip: inTimeBonus, pickup: false },
  fire: { pay: distance => 35 + Math.round(distance * 0.02 / 5) * 5, timer: (distance, jobIndex) => (Math.round(distance / 2.9) + 960) * ladderFactor(jobIndex), tip: quickBonus, pickup: false },
};
const JOB_PLAN = Array.from({ length: 10 }, (_, index) => ({ distance: 1000 + index * 50, pxPerFrame: index === 9 ? 1 : 6 }));

function jobEvents(job, startFrame, { distance, pxPerFrame, timerScale }, jobIndex) {
  const formula = MISSION_FORMULAS[job];
  const pay = formula.pay(distance);
  const timerTotal = Math.round(formula.timer(distance, jobIndex) * timerScale);
  const travelFrames = Math.ceil(distance / pxPerFrame);
  const timerLeft = Math.max(0, timerTotal - travelFrames);
  const tip = formula.tip(pay, timerLeft, timerTotal);
  const endFrame = startFrame + travelFrames;
  const pickup = formula.pickup ? [['jp', startFrame, 1200, 1300]] : [];
  return {
    events: [...pickup, ['js', startFrame, 1200, 1300, pay, timerTotal], ['jc', endFrame, 2200, 1300, pay, tip, timerLeft, timerTotal, distance]],
    endFrame,
    points: jobScore({ job, pay, tip, timerLeft, timerTotal }),
  };
}

function shiftLog(job, { minutes, mutators, timerScale }) {
  const events = [];
  let frame = 120, score = 0;
  for (const [jobIndex, plan] of JOB_PLAN.entries()) {
    const built = jobEvents(job, frame, { ...plan, timerScale }, jobIndex);
    events.push(...built.events);
    score += built.points;
    frame = built.endFrame + 200;
  }
  return { v: 1, rules: SHIFT_RULES_VERSION, job, minutes, frames: minutes * FRAMES_PER_MINUTE, score, mutators: [...mutators], events };
}

const timerScaleOf = def => def.mutators.includes('tightClock') ? 0.7 : 1;
const challengeLog = (def, overrides = {}) =>
  shiftLog(def.job, { minutes: def.minutes, mutators: def.mutators, timerScale: timerScaleOf(def), ...overrides });
const challengeRun = (def, startedAt) => ({
  mode: def.kind, job: def.job, roomCode: def.roomCode, challengeId: def.id, race: null,
  mutators: [...def.mutators], startedAt, nonce: 'nonce',
});
const playedMs = def => def.minutes * MINUTE_MS;
const mutated = (log, change) => { const copy = structuredClone(log); change(copy); return copy; };
const otherMutator = def => MUTATOR_POOL.find(mutatorId => !def.mutators.includes(mutatorId));

function findDef(kind, predicate) {
  const stepMs = kind === 'daily' ? DAY_MS : WEEK_MS;
  for (let index = 0; index < 400; index++) {
    const def = challengeById(currentChallengeIds(Date.UTC(2026, 11, 1, 12) + index * stepMs)[kind]);
    if (def && predicate(def)) return JSON.parse(JSON.stringify(def));
  }
  return null;
}

const server = http.createServer((req, res) => { if (!api.handleApi(req, res)) { res.writeHead(404); res.end(); } });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

let ipCounter = 0;
const freshIp = () => `10.2.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
function request(method, route, { body } = {}) {
  return new Promise(resolve => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = { 'x-real-ip': freshIp() };
    if (payload !== undefined) Object.assign(headers, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
    const req = http.request({ host: '127.0.0.1', port, path: route, method, headers }, res => {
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
const post = (route, body) => request('POST', route, { body });
const startBody = def => ({ mode: def.kind, roomCode: def.roomCode, job: def.job, challengeId: def.id, mutators: [...def.mutators] });

console.log('# registry');
{
  ok(hasValidator('daily') && hasValidator('weekly'), 'daily and weekly validators registered through validators/index.js');
}

console.log('# GET /challenges');
{
  const response = await request('GET', '/challenges');
  const { body } = response;
  ok(response.status === 200 && body && body.ok === true && Number.isFinite(body.now), 'GET /challenges 200 with ok and now');
  const ids = currentChallengeIds(body.now);
  ok(body.weekly && body.weekly.id === ids.weekly && body.weekly.endsAt === challengeById(ids.weekly).endsAt, 'weekly is the current weekly def with endsAt');
  ok(JSON.stringify(body.daily) === JSON.stringify(currentChallenge('daily', body.now)), 'daily matches currentChallenge(daily, now)');
  ok(body.daily === null || (body.daily.id === ids.daily && Number.isFinite(body.daily.endsAt)), 'daily, when live, is the current daily id with endsAt');
  ok(response.headers['cache-control'] === 'no-store' && response.headers['access-control-allow-origin'] === '*', 'no-store and CORS * headers');
  ok((await post('/challenges', {})).status === 405, 'POST /challenges is 405');
}

console.log('# currentChallenge');
{
  const beforeEpoch = Date.UTC(2026, 10, 30, 12);
  ok(currentChallenge('daily', beforeEpoch) === null, 'daily is null before 2026-12-01');
  ok(currentChallenge('weekly', beforeEpoch)?.id === 'weekly:2026-W49', 'weekly:2026-W49 is live on 2026-11-30');
  ok(Object.getPrototypeOf(currentChallenge('weekly', beforeEpoch)) === Object.prototype, 'defs are plain objects');
}

console.log('# start over HTTP');
for (const kind of ['daily', 'weekly']) {
  const def = currentChallenge(kind, Date.now());
  if (!def) {
    const response = await post('/runs/start', { mode: kind, roomCode: 'PABCDE', job: 'taxi', challengeId: 'daily:2026-11-30', mutators: [] });
    ok(response.status === 409 && response.body.error === 'challenge_not_current', `${kind}: no live def -> 409 challenge_not_current`);
    continue;
  }
  const accepted = await post('/runs/start', { ...startBody(def), roomCode: def.roomCode.toLowerCase(), mutators: [...def.mutators].reverse() });
  ok(accepted.status === 200 && typeof accepted.body.token === 'string', `${kind}: current def accepted (lowercase room, mutators in any order)`);
  const otherJob = Object.keys(MISSION_FORMULAS).find(job => job !== def.job);
  const otherRoom = def.roomCode.slice(0, -1) + (def.roomCode.endsWith('A') ? 'B' : 'A');
  for (const [label, change] of [['roomCode', { roomCode: otherRoom }], ['job', { job: otherJob }], ['mutators', { mutators: [otherMutator(def), ...def.mutators.slice(1)] }]]) {
    const response = await post('/runs/start', { ...startBody(def), ...change });
    ok(response.status === 400 && response.body.error === 'challenge_mismatch', `${kind}: wrong ${label} -> 400 challenge_mismatch`);
  }
  const previousId = currentChallengeIds(Date.now() - (kind === 'daily' ? DAY_MS : WEEK_MS))[kind];
  const stale = await post('/runs/start', { ...startBody(def), challengeId: previousId });
  ok(stale.status === 409 && stale.body.error === 'challenge_not_current', `${kind}: previous period id -> 409 challenge_not_current`);
}

console.log('# checkStart with explicit now');
{
  const now = Date.UTC(2026, 11, 5, 12);
  const def = currentChallenge('daily', now);
  ok(checkStart(startBody(def), now).ok === true, 'daily: current def accepted');
  ok(checkStart({ ...startBody(def), mutators: undefined }, now).ok === true, 'daily: missing mutators accepted');
  const yesterday = checkStart({ ...startBody(def), challengeId: 'daily:2026-12-04' }, now);
  ok(yesterday.error === 'challenge_not_current' && yesterday.status === 409, "daily: yesterday's id -> challenge_not_current 409");
  const mismatch = checkStart({ ...startBody(def), mutators: [otherMutator(def)] }, now);
  ok(mismatch.error === 'challenge_mismatch' && mismatch.status === 400, 'daily: other mutators -> challenge_mismatch 400');
  ok(checkStart({ ...startBody(def), mutators: 'night' }, now).error === 'challenge_mismatch', 'daily: non-array mutators -> challenge_mismatch');
}

console.log('# submit accepted');
{
  const def = currentChallenge('daily', Date.UTC(2026, 11, 5, 12));
  const startedAt = Date.UTC(2026, 11, 5, 12);
  const log = challengeLog(def);
  const verdict = validateChallenge({ run: challengeRun(def, startedAt), log, now: startedAt + playedMs(def) + 5000 });
  ok(verdict.ok && verdict.value === log.score && verdict.boards.join() === def.id, `daily ${def.job}: accepted on board ${def.id}`);
  ok(verdict.meta && verdict.meta.jobs === 10 && Math.abs(verdict.ms - playedMs(def)) < 1, 'daily: meta.jobs 10 and ms from frames');
}
{
  const def = findDef('weekly', candidate => candidate.mutators.includes('tightClock'));
  ok(def && def.minutes === 10 && def.roomCode.startsWith('M') && worldSize(def.roomCode).h === 368 * 32, `weekly tightClock def found (${def && def.id})`);
  const startedAt = def.endsAt - 2 * DAY_MS;
  const log = challengeLog(def, { mutators: [...def.mutators].reverse() });
  ok(log.frames === 36000, 'weekly log runs 10 minutes = 36000 frames');
  const verdict = validateChallenge({ run: challengeRun(def, startedAt), log, now: startedAt + playedMs(def) + 5000 });
  ok(verdict.ok && verdict.value === log.score && verdict.boards.join() === def.id, `weekly ${def.job}: accepted with tightClock timers and mutators in any order`);
  const unscaled = challengeLog(def, { timerScale: 1 });
  ok(!validateChallenge({ run: challengeRun(def, startedAt), log: unscaled, now: startedAt + playedMs(def) + 5000 }).ok, 'weekly tightClock: unscaled timers rejected');
}

console.log('# submit rejected');
{
  const def = currentChallenge('daily', Date.UTC(2026, 11, 5, 12));
  const startedAt = Date.UTC(2026, 11, 5, 12);
  const run = challengeRun(def, startedAt);
  const log = challengeLog(def);
  const onTime = startedAt + playedMs(def) + 5000;
  const reasonOf = (candidateLog, now = onTime, candidateRun = run) => validateChallenge({ run: candidateRun, log: candidateLog, now }).reason;
  ok(reasonOf(mutated(log, copy => { copy.mutators = [otherMutator(def)]; })) === 'shape', 'different mutators -> shape');
  ok(reasonOf(mutated(log, copy => { copy.minutes = 10; })) === 'shape', 'wrong minutes -> shape');
  ok(reasonOf(null) === 'shape', 'missing log -> shape');
  ok(reasonOf(log, startedAt + playedMs(def) - 6000) === 'elapsed', 'wall time too short -> elapsed');
  ok(reasonOf(log, startedAt + playedMs(def) + 30 * MINUTE_MS + 1000) === 'elapsed', 'wall time too long -> elapsed');
  ok(reasonOf(mutated(log, copy => { copy.score += 1; })) === 'combo_mismatch', 'score mismatch on rules 3 -> combo_mismatch');
  ok(reasonOf(log, startedAt + 8 * DAY_MS) === 'expired', 'past retention -> expired');
  ok(reasonOf(log, onTime, { ...run, mode: 'weekly' }) === 'challenge', 'daily id on a weekly run -> challenge');
  ok(reasonOf(log, onTime, { ...run, challengeId: 'daily:2026-11-20' }) === 'challenge', 'pre-epoch id -> challenge');
}

console.log('# reset straddle');
{
  const def = currentChallenge('daily', Date.UTC(2026, 11, 5, 12));
  const startedAt = Date.UTC(2026, 11, 5, 23, 58);
  ok(checkStart(startBody(def), startedAt).ok === true, 'start at 23:58 accepted with that day id');
  const verdict = validateChallenge({ run: challengeRun(def, startedAt), log: challengeLog(def), now: Date.UTC(2026, 11, 6, 0, 4) });
  ok(verdict.ok && verdict.boards.join() === 'daily:2026-12-05', 'submit at 00:04 next day accepted on daily:2026-12-05');
}

console.log('# pruning');
{
  boards._reset();
  const now = Date.UTC(2027, 1, 10, 12);
  for (let daysBack = 0; daysBack <= 9; daysBack++) boards.submit(currentChallengeIds(now - daysBack * DAY_MS).daily, { name: 'SEED', value: 1 });
  for (let weeksBack = 0; weeksBack <= 5; weeksBack++) boards.submit(currentChallengeIds(now - weeksBack * WEEK_MS).weekly, { name: 'SEED', value: 1 });
  boards.submit('shift:taxi:all', { name: 'SEED', value: 1 });
  ok(boards.listBoards('daily:').length === 10 && boards.listBoards('weekly:').length === 6, 'seeded 10 daily and 6 weekly boards');
  const deleted = pruneChallengeBoards(now);
  ok(deleted.length === 5, `pruned 5 boards (${deleted.join(', ')})`);
  ok(boards.listBoards('daily:').length === 7 && boards.listBoards('weekly:').length === 4, '7 daily and 4 weekly boards left');
  ok(boards.listBoards('daily:').includes(currentChallengeIds(now).daily) && boards.listBoards('weekly:').includes(currentChallengeIds(now).weekly), 'current boards kept');
  ok(boards.listBoards('shift:').length === 1, 'shift boards untouched');
}

console.log('# shift validator keeps 5 minutes by default');
{
  const tenMinuteShift = shiftLog('taxi', { minutes: 10, mutators: [], timerScale: 1 });
  ok(checkShiftLog(tenMinuteShift, { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', mutators: [] }).reason === 'shape', '10-minute log rejected by the default shift check');
}

server.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
