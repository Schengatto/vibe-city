import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fixtureReplay } from './replay-pool-test-kit.mjs';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-replay-flow-'));
const MODE_FILE = path.join(TMP, 'replay-mode');
Object.assign(process.env, {
  BOARDS_FILE: path.join(TMP, 'boards.json'), REPLAY_STATS_FILE: path.join(TMP, 'stats.json'),
  REPLAY_MODE_FILE: MODE_FILE, REPLAY_MODE: 'off', TRUST_PROXY: '1',
});
delete process.env.LC_BUILD;

require('./validators');
const api = require('./http-api.js');
const boards = require('./boards.js');
const runs = require('./runs.js');
const replayStats = require('./replay-stats.js');
const { startRun, submitRun, runStatus } = require('./run-routes.js');
const { pendingReplayCount, _setReplayPool } = require('./replay-flow.js');
const { registerValidator, validatorFor } = require('./run-validate.js');
const { shiftScoreExtras } = require('./validators/shift.js');
const { loadPureScript } = require('./pure-scripts.js');
const { jobScore, SHIFT_MINUTES, SHIFT_RULES_VERSION } = loadPureScript('missions/job-score.js', ['jobScore', 'SHIFT_MINUTES', 'SHIFT_RULES_VERSION']);
shiftScoreExtras.length = 0;

const FRAMES = SHIFT_MINUTES * 3600;
const PLAYED_MS = FRAMES * 1000 / 60 + 5000;
const BOARD = 'shift:taxi:all';
const CLAIMED = jobScore({ job: 'taxi', pay: 60, tip: 30, timerLeft: 512, timerTotal: 846 });
const CHROME = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
const HASHES = Array.from({ length: Math.ceil(FRAMES / 600) }, (_, index) => index + 1);
const runLog = {
  v: 1, rules: SHIFT_RULES_VERSION, job: 'taxi', minutes: SHIFT_MINUTES, frames: FRAMES, score: CLAIMED, mutators: [],
  events: [['jp', 120, 1200, 1300], ['js', 120, 1200, 1300, 60, 846], ['jc', 454, 2200, 1300, 60, 30, 512, 846, 2000]],
};
const replay = { ...fixtureReplay, frames: FRAMES, hashes: HASHES, boot: { ...fixtureReplay.boot, roomCode: 'PSHIFT' } };
const replayed = (score = CLAIMED) => ({ ok: true, hashes: HASHES, score, runEnd: 'time', ticks: FRAMES, cpuMs: 900 });

const logLines = [];
const originalLog = console.log;
console.log = (...parts) => { logLines.push(parts.join(' ')); originalLog(...parts); };
const outcomeLines = () => logLines.filter(line => line.includes('[replay] replay-'));

function outcomeCounts(replayMode) {
  const counts = {};
  for (const engines of Object.values(replayStats.snapshot().days)) {
    for (const byRunMode of Object.values(engines)) {
      for (const [outcome, count] of Object.entries(byRunMode.shift?.[replayMode]?.outcomes || {})) counts[outcome] = (counts[outcome] || 0) + count;
    }
  }
  return JSON.stringify(Object.fromEntries(Object.entries(counts).sort()));
}

let playerCount = 0;
const unhandled = [];
process.on('unhandledRejection', error => unhandled.push(error));
const setMode = mode => fs.writeFileSync(MODE_FILE, mode);
const tick = (ms = 15) => new Promise(resolve => setTimeout(resolve, ms));
const boardEntry = name => boards.top(BOARD, 100).entries.find(entry => entry.name === name);
const issueShift = (now = Date.now() - PLAYED_MS) => runs.issue({ mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', mutators: [] }, now).token;

function useScenario(mode, run) {
  setMode(mode);
  const jobs = [];
  _setReplayPool({ run: run || (sentReplay => new Promise((resolve, reject) => jobs.push({ sentReplay, resolve, reject }))) });
  replayStats._reset();
  fs.rmSync(process.env.REPLAY_STATS_FILE, { force: true });
  logLines.length = 0;
  return jobs;
}

function newPlayer(changes = {}) {
  playerCount++;
  const player = { token: issueShift(), name: `P${playerCount}`, ip: `10.4.0.${playerCount}`, now: Date.now(), body: { log: runLog, replay, ...changes } };
  player.submit = (now = player.now) => submitRun({ headers: { 'user-agent': CHROME } }, null, { body: { token: player.token, name: player.name, ...player.body }, now, ip: player.ip });
  player.status = () => runStatus(null, null, { body: { token: player.token }, now: player.now });
  player.stored = () => runs.storedResponse(runs.verify(player.token, player.now).run);
  return player;
}
const isRanked = (answer, value = CLAIMED) => answer.ok && !answer.pending && answer.value === value && answer.boards.length === 2;
const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);
const withoutRank = answer => ({ ...answer, boards: answer.boards.map(({ id, improved }) => ({ id, improved })) });

console.log('# off and shadow');
{
  const offJobs = useScenario('off');
  const offPlayer = newPlayer();
  const offAnswer = offPlayer.submit();
  await tick();
  ok(isRanked(offAnswer) && offJobs.length === 0 && outcomeLines().length === 0, 'off ranks the claimed score and starts no job');
  ok(offPlayer.status().ok && same(offPlayer.status(), offAnswer), 'the status route works in off');

  const jobs = useScenario('shadow');
  const player = newPlayer();
  const answer = player.submit();
  ok(jobs.length === 0, 'shadow answers before the check starts');
  ok(same(withoutRank(answer), withoutRank(offAnswer)) && same(player.stored(), answer), 'the shadow answer and nonce are those of off');
  await tick();
  ok(jobs.length === 1 && pendingReplayCount() === 0, 'the mode file enables shadow without a restart');
  jobs[0].resolve(replayed(CLAIMED + 7));
  await tick();
  ok(boardEntry(player.name).value === CLAIMED && same(player.submit(), answer), 'a different replayed score does not change the board');
  ok(outcomeCounts('shadow') === '{"replay-score":1}' && outcomeCounts('enforce') === '{}', 'the outcome is counted once under shadow');
  const [line] = outcomeLines();
  ok(['mode=shadow', 'run=shift', 'job=taxi', `ticks=${FRAMES}`, 'cpuMsPerTick=0.050', 'engine=chromium', `claimed=${CLAIMED}`, `replayed=${CLAIMED + 7}`]
    .every(part => line.includes(part)) && !line.includes('Mozilla') && !line.includes(fixtureReplay.build), 'the log line has the agreed fields only');
}

console.log('# shadow never breaks the answer');
{
  const failures = {
    'a rejected pool': () => Promise.reject(new Error('pool gone')),
    'a pool that throws': () => { throw new Error('pool threw'); },
    'a null result': () => Promise.resolve(null),
  };
  for (const [label, run] of Object.entries(failures)) {
    useScenario('shadow', run);
    const answer = newPlayer().submit();
    await tick();
    ok(isRanked(answer) && outcomeCounts('shadow') === '{"replay-skipped":1}', `${label} is replay-skipped`);
  }
  const shift = validatorFor('shift');
  registerValidator('shift', { ...shift, replay: { ...shift.replay, prepare: () => { throw new Error('bad\nprepare ' + 'x'.repeat(400)); } } });
  useScenario('shadow');
  const shadowAnswer = newPlayer().submit();
  await tick();
  ok(isRanked(shadowAnswer) && outcomeCounts('shadow') === '{"replay-skipped":1}', 'a throwing prepare is replay-skipped');
  ok(!outcomeLines()[0].includes('\n') && !outcomeLines()[0].includes('x'.repeat(200)), 'the detail is cut and has no control characters');
  useScenario('enforce');
  const enforcePlayer = newPlayer();
  ok(enforcePlayer.submit().error === 'server_busy' && !enforcePlayer.stored() && pendingReplayCount() === 0, 'a throwing prepare in enforce forgets the run');
  ok(outcomeCounts('enforce') === '{"replay-skipped":1}', 'and is counted as replay-skipped');
  registerValidator('shift', shift);

  const jobs = useScenario('shadow');
  const first = newPlayer(), second = newPlayer();
  second.ip = first.ip;
  first.submit();
  ok(isRanked(second.submit()), 'a second run from the same address is ranked in shadow');
  await tick();
  ok(jobs.length === 1 && outcomeCounts('shadow') === '{"replay-skipped":1}', 'and its replay is skipped');
  const crowd = Array.from({ length: 32 }, () => newPlayer());
  ok(crowd.every(player => isRanked(player.submit())), 'a full queue does not change a shadow answer');
  await tick();
  ok(outcomeCounts('shadow') === '{"replay-skipped":2}', 'a run over the full queue is skipped');
}

console.log('# runs without a replay job');
{
  const jobs = useScenario('shadow');
  for (const missing of [undefined, null]) newPlayer({ replay: missing }).submit();
  const forged = newPlayer({ log: { ...runLog, score: CLAIMED + 1 } });
  ok(forged.submit().error === 'rejected', 'the inner validator refuses a forged log');
  await tick();
  ok(jobs.length === 0 && outcomeCounts('shadow') === '{"replay-missing":1,"replay-toolong":1}', 'missing and too long are counted, a refused log is not');
  for (const mode of ['off', 'shadow', 'enforce']) {
    useScenario(mode);
    const sized = bytes => ({ ...runLog, pad: 'p'.repeat(bytes - JSON.stringify({ ...runLog, pad: '' }).length) });
    ok(newPlayer({ log: sized(65_000) }).submit().ok, `a log of 65 000 bytes is accepted in ${mode}`);
    ok(newPlayer({ log: sized(65_537) }).submit().error === 'too_large', `a log over 65 536 bytes is refused in ${mode}`);
    await tick();
  }
}

console.log('# enforce');
{
  const jobs = useScenario('enforce');
  const player = newPlayer(), waiting = newPlayer(), neighbour = newPlayer();
  neighbour.ip = player.ip;
  const pendingAt = position => ({ ok: true, pending: true, position });
  ok(player.status().error === 'unknown_run', 'a run that was never submitted is unknown_run');
  ok(same(player.submit(), pendingAt(0)) && same(waiting.submit(), pendingAt(1)), 'a submit is pending with its position');
  await tick();
  ok(same(player.submit(), pendingAt(0)) && same(waiting.status(), pendingAt(1)) && jobs.length === 1, 'a resubmit and the status give the pending answer');
  const busy = neighbour.submit();
  ok(busy.error === 'server_busy' && busy.retryAfter === 30 && !neighbour.stored() && outcomeCounts('enforce') === '{}', 'a second run from the same address is busy, free and not counted');
  ok(pendingReplayCount() === 2 && !boardEntry(player.name), 'nothing is ranked while pending');
  jobs[0].resolve(replayed(CLAIMED + 3));
  await tick();
  ok(isRanked(player.status(), CLAIMED + 3) && same(player.submit(), player.status()), 'the replayed score is the final answer');
  const entry = boardEntry(player.name);
  ok(entry.value === CLAIMED + 3 && entry.at === player.now, 'the board has the replayed score and the time of the submit');
  ok(boards.top(BOARD, 100).entries.filter(({ name }) => name === player.name).length === 1, 'one board entry per run');
  jobs[1].resolve({ ...replayed(), hashes: HASHES.map((hash, index) => index === 1 ? 0 : hash) });
  await tick();
  ok(same(waiting.status(), { ok: false, error: 'rejected' }) && !boardEntry(waiting.name), 'a diverged replay is rejected without details');
  ok(outcomeCounts('enforce') === '{"replay-diverged":1,"replay-score":1}' && outcomeLines()[1].includes('frame=1200'), 'each run has one outcome');
  ok(same(neighbour.submit(), pendingAt(0)), 'the busy run is accepted later');
}

console.log('# enforce refusals and forgotten runs');
{
  const jobs = useScenario('enforce');
  const forgedBoot = change => ({ replay: { ...replay, boot: { ...replay.boot, ...change } } });
  for (const [label, changes] of Object.entries({
    'no replay': { replay: undefined }, 'a null replay': { replay: null }, 'a forged police false': forgedBoot({ police: false }), 'a peaceful run': forgedBoot({ peace: true }),
  })) {
    const player = newPlayer(changes);
    ok(same(player.submit(), { ok: false, error: 'rejected' }) && same(player.stored(), player.submit()) && !boardEntry(player.name), `${label} is a final reject`);
  }
  process.env.LC_BUILD = 'new-build';
  const stale = newPlayer();
  ok(stale.submit().error === 'stale_build' && stale.stored().error === 'stale_build', 'another build is a final stale_build');
  const startBody = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' };
  ok(startRun(null, null, { body: startBody, now: Date.now() }).error === 'stale_build', 'a start without the build is stale_build');
  ok(startRun(null, null, { body: { ...startBody, build: 'new-build' }, now: Date.now() }).ok, 'a start with the build is accepted');
  delete process.env.LC_BUILD;
  ok(jobs.length === 0 && outcomeCounts('enforce') === '{"replay-missing":1,"replay-shape":2,"replay-stale-build":1,"replay-toolong":1}', 'the refusals are counted and start no job');

  const overloaded = newPlayer();
  overloaded.submit();
  await tick();
  jobs[0].resolve({ ok: false, reason: 'replay_load', detail: 'wall limit', cpuMs: 5 });
  await tick();
  ok(overloaded.status().error === 'unknown_run' && !overloaded.stored(), 'replay_load forgets the run');
  const again = overloaded.submit();
  await tick();
  ok(again.pending && jobs.length === 2, 'the same run is accepted again');
  jobs[1].reject(new Error('pool gone'));
  await tick();
  ok(overloaded.status().error === 'unknown_run' && pendingReplayCount() === 0, 'a rejected pool promise forgets the run');
  for (const reason of ['replay_crash', 'replay_error', 'replay_budget']) {
    const player = newPlayer();
    player.submit();
    await tick();
    jobs.at(-1).resolve({ ok: false, reason, detail: 'x', cpuMs: 1 });
    await tick();
    ok(player.status().error === 'rejected', `${reason} is a final reject`);
  }
  const lost = newPlayer();
  lost.submit();
  _setReplayPool({ run: () => new Promise(() => {}) });
  ok(lost.status().error === 'unknown_run', 'a pending run is unknown after a restart');
}

console.log('# leaving enforce');
{
  for (const nextMode of ['shadow', 'off']) {
    const jobs = useScenario('enforce');
    const players = [newPlayer(), newPlayer(), newPlayer()];
    for (const player of players) player.submit();
    await tick();
    setMode(nextMode);
    ok(players.every(player => player.status().pending), `the runs are pending until the next job event (${nextMode})`);
    jobs[0].resolve(replayed(CLAIMED + 9));
    await tick();
    ok(players.every(player => isRanked(player.status())) && pendingReplayCount() === 0, `${nextMode} settles every pending run with the inner answer`);
    ok(players.every(player => boardEntry(player.name).value === CLAIMED), `the boards have the claimed score (${nextMode})`);
    for (let index = 1; index < 3; index++) { jobs[index]?.resolve(replayed()); await tick(); }
    const expected = nextMode === 'shadow' ? '{"replay-ok":2,"replay-score":1}' : '{"replay-score":1,"replay-skipped":2}';
    ok(outcomeCounts('enforce') === expected, `one outcome per run under enforce (${nextMode})`);
    ok(jobs.length === (nextMode === 'shadow' ? 3 : 1), `the waiting jobs ${nextMode === 'shadow' ? 'still run' : 'are dropped'}`);
  }
  const jobs = useScenario('shadow');
  const shadowPlayer = newPlayer();
  shadowPlayer.submit();
  await tick();
  setMode('enforce');
  jobs[0].resolve({ ...replayed(), runEnd: null });
  await tick();
  ok(isRanked(shadowPlayer.status()) && outcomeCounts('shadow') === '{"replay-diverged":1}', 'a shadow job stays a shadow job in enforce');
}

console.log('# what a waiting submission keeps');
{
  const shift = validatorFor('shift');
  const keptLogs = [];
  registerValidator('shift', { ...shift, replay: { ...shift.replay, prepare: ctx => { keptLogs.push(ctx.log); return shift.replay.prepare(ctx); } } });
  for (const mode of ['shadow', 'enforce']) {
    useScenario(mode);
    newPlayer({ log: { ...runLog, extra: 'x'.repeat(1000) } }).submit();
    await tick();
  }
  ok(keptLogs.length === 2 && keptLogs.every(log => same(log, { mutators: [], frames: FRAMES })), 'only the mutators and frames of the log are kept');
  registerValidator('shift', shift);
}

console.log('# extra keys in the replay');
{
  const deeplyNested = JSON.parse('['.repeat(4000) + ']'.repeat(4000));
  const sentKeys = job => Object.keys(job.sentReplay).join();
  const cleanKeys = 'v,build,frames,boot,inputs,hashes';
  const jobs = useScenario('shadow');
  const shadowPlayer = newPlayer({ replay: { ...replay, extra: deeplyNested } });
  const plainAnswer = newPlayer().submit();
  const shadowAnswer = shadowPlayer.submit();
  ok(isRanked(shadowAnswer) && same(withoutRank(shadowAnswer), withoutRank(plainAnswer)), 'shadow gives the usual answer to a replay with a deeply nested extra key');
  await tick();
  jobs[0].resolve(replayed());
  await tick();
  ok(jobs.length === 2 && jobs.every(job => sentKeys(job) === cleanKeys), 'the extra key never reaches the pool in shadow');
  jobs[1].resolve(replayed());
  await tick();
  ok(outcomeCounts('shadow') === '{"replay-ok":2}', 'both replays are judged');

  const enforceJobs = useScenario('enforce');
  const enforcePlayer = newPlayer({ replay: { ...replay, extra: deeplyNested } });
  ok(enforcePlayer.submit().pending === true, 'enforce keeps it pending');
  await tick();
  ok(sentKeys(enforceJobs[0]) === cleanKeys, 'the extra key never reaches the pool in enforce');
  enforceJobs[0].resolve(replayed());
  await tick();
  ok(isRanked(enforcePlayer.status()), 'and its clean replay is ranked');
}

console.log('# HTTP');
{
  const server = http.createServer((req, res) => { if (!api.handleApi(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const post = (route, body, ip) => new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'x-real-ip': ip };
    const request = http.request({ host: '127.0.0.1', port: server.address().port, path: route, method: 'POST', headers }, response => {
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, retryAfter: response.headers['retry-after'], body: JSON.parse(text) }));
    });
    request.on('error', reject);
    request.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
  const jobs = useScenario('enforce');
  const [token, secondToken, staleToken] = [issueShift(), issueShift(), issueShift()];
  ok((await post('/runs/status', { token }, '10.5.0.1')).status === 404, 'unknown_run is 404');
  ok((await post('/runs/status', { token: 'x' }, '10.5.0.1')).status === 401, 'a bad token is 401 on the status route');
  const pending = await post('/runs/submit', { token, name: 'Http', log: runLog, replay }, '10.5.0.1');
  ok(pending.status === 200 && pending.body.pending === true && pending.body.position === 0, 'a pending submit is 200');
  await tick();
  const busy = await post('/runs/submit', { token: secondToken, name: 'Http', log: runLog, replay }, '10.5.0.1');
  ok(busy.status === 503 && busy.retryAfter === '30' && busy.body.error === 'server_busy', 'server_busy is 503 with Retry-After 30');
  jobs[0].resolve(replayed());
  await tick();
  ok(isRanked((await post('/runs/status', { token }, '10.5.0.1')).body), 'the status route gives the final answer');
  process.env.LC_BUILD = 'new-build';
  ok((await post('/runs/submit', { token: staleToken, name: 'Http', log: runLog, replay }, '10.5.0.2')).status === 409, 'stale_build is 409');
  delete process.env.LC_BUILD;
  const nestedToken = issueShift();
  const nestedLogBody = JSON.stringify({ token: nestedToken, name: 'Http' }).slice(0, -1) + ',"log":' + '['.repeat(8000) + ']'.repeat(8000) + '}';
  const nestedLog = await post('/runs/submit', nestedLogBody, '10.5.0.3');
  ok(nestedLog.status === 413 && nestedLog.body.error === 'too_large', 'a shift log nested too deeply to measure is over the cap');
  ok(!runs.storedResponse(runs.verify(nestedToken, Date.now()).run), 'and its nonce is not consumed');
  server.close();
}

ok(unhandled.length === 0, 'no unhandled rejection');
console.log = originalLog;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
