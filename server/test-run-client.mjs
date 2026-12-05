import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const read = file => fs.readFileSync(path.join(jsDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const settle = () => new Promise(resolve => setTimeout(resolve, 30));

const RANKED_ANSWER = { ok: true, value: 4820, boards: [
  { id: 'shift:taxi:all', rank: 27, best: 4820, improved: true },
  { id: 'shift:taxi:2026-W48', rank: 3, best: 4820, improved: true },
] };
const jsonResponse = answer => Promise.resolve({ json: () => Promise.resolve(answer) });
const hangingFetch = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
const answerByPath = answers => url => jsonResponse(answers[new URL(url).pathname]);

function makeElement() {
  const classes = new Set(['hidden']);
  return { textContent: '', classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) } };
}

function makeContext(fetchHandler) {
  const calls = [];
  const delays = [];
  const callsAtDelay = [];
  const element = makeElement();
  const context = vm.createContext({
    console, AbortController, URLSearchParams,
    fetch: (url, init) => { calls.push({ url, body: init.body ? JSON.parse(init.body) : null }); return fetchHandler(url, init); },
    setTimeout: (callback, ms) => { delays.push(ms); callsAtDelay.push(calls.length); setImmediate(callback); return delays.length; },
    clearTimeout: () => {},
    $: selector => (selector === '#runBoardStatus' ? element : null),
  });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var playerName = 'Ada';
    var serverUrlForTest = 'ws://localhost:8787/';
    var netServerUrl = () => serverUrlForTest;
    var serverHttpBase = serverUrl => serverUrl.replace(/^ws/, 'http').replace(/\\/+$/, '');
    var t = (key, params) => (params ? key + ':' + Object.values(params).join(',') : key);
    var nowForTest = 1000;
    Date.now = () => nowForTest;
  `, context);
  for (const file of ['core/game-events.js', 'missions/job-score.js', 'runs/run.js', 'ui/result-screen.js', 'runs/run-log.js', 'challenges/challenge-results.js', 'runs/run-client.js']) vm.runInContext(read(file), context, { filename: file });
  return { context, calls, delays, callsAtDelay, element };
}

function playShift(harness, { mutators = [], mode = 'shift', outcome = 'time', score = 100 } = {}) {
  vm.runInContext(`
    gameEvents.enabled = true;
    runConfig = { mode: '${mode}', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: ${JSON.stringify(mutators)} };
    startRun();
  `, harness.context);
  return settle().then(() => {
    vm.runInContext(`matchElapsedFrames = 18000; runState.score = ${score}; finishRun('${outcome}');`, harness.context);
    return settle();
  });
}

const submitCalls = calls => calls.filter(call => call.url.endsWith('/runs/submit'));
const startCalls = calls => calls.filter(call => call.url.endsWith('/runs/start'));
const okAnswers = { '/runs/start': { ok: true, token: 'tok', startedAt: 1 }, '/runs/submit': RANKED_ANSWER };

console.log('1) token only for a shift with empty mutators');
let harness = makeContext(answerByPath(okAnswers));
await playShift(harness, { outcome: 'quit' });
ok(startCalls(harness.calls).length === 1, 'shift without mutators asks a token');
ok(JSON.stringify(startCalls(harness.calls)[0].body) === JSON.stringify({ mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' }), 'start body carries mode, job and roomCode');
ok(startCalls(harness.calls)[0].url === 'http://localhost:8787/runs/start', 'base URL from netServerUrl, ws to http, trailing slash stripped');
harness = makeContext(answerByPath(okAnswers));
await playShift(harness, { mutators: ['lowGravity'] });
ok(harness.calls.length === 0, 'shift with mutators asks no token and submits nothing');
harness = makeContext(answerByPath(okAnswers));
await playShift(harness, { mode: 'arena' });
ok(harness.calls.length === 0, 'other modes ask no token');

console.log('2) submit only on complete === true');
harness = makeContext(answerByPath(okAnswers));
await playShift(harness, { outcome: 'quit' });
ok(submitCalls(harness.calls).length === 0 && harness.element.classList.contains('hidden'), "finishRun('quit') never submits and shows no status");
harness = makeContext(answerByPath(okAnswers));
await playShift(harness);
const submitted = submitCalls(harness.calls);
ok(submitted.length === 1 && submitted[0].body.token === 'tok' && submitted[0].body.name === 'Ada', 'completed shift submits token and name');
ok(submitted[0].body.log.v === 1 && submitted[0].body.log.frames === 18000 && submitted[0].body.log.job === 'taxi', 'submitted log is the encoded shift log');

console.log('3) ranked status line');
const rankedText = harness.element.textContent;
ok(!harness.element.classList.contains('hidden'), 'status line visible');
ok(rankedText.startsWith('board.status.label  '), 'status line starts with the label');
ok(rankedText.indexOf('board.rankWeek:3,shift.job.taxi') > 0 && rankedText.indexOf('board.rankWeek') < rankedText.indexOf('board.rankAll:27,shift.job.taxi'), 'weekly rank then all-time rank');
ok(rankedText.endsWith('board.newBest'), 'new best marker when a board improved');

console.log('4) 8 s timeout and one retry after 3 s on network error');
harness = makeContext(hangingFetch);
const timedOut = await vm.runInContext("runClient.submit('tok', { v: 1 })", harness.context);
ok(harness.calls.length === 2, 'two attempts in total');
ok(harness.delays.filter(ms => ms === 8000).length === 2, 'each attempt has an 8 s abort timer');
ok(harness.delays.includes(3000) && harness.delays.indexOf(3000) === 1, 'retry waits 3 s after the first failure');
ok(timedOut.ok === false && timedOut.error === 'network', 'network error after the retry');
harness = makeContext(() => jsonResponse({ ok: false, error: 'rejected' }));
const refused = await vm.runInContext("runClient.submit('tok', { v: 1 })", harness.context);
ok(harness.calls.length === 1 && refused.error === 'rejected', 'a server answer is never retried');
let attempts = 0;
harness = makeContext(() => (++attempts === 1 ? Promise.reject(new TypeError('Failed to fetch')) : jsonResponse(RANKED_ANSWER)));
const recovered = await vm.runInContext("runClient.submit('tok', { v: 1 })", harness.context);
ok(harness.calls.length === 2 && recovered.ok === true, 'second attempt succeeds after a network error');
harness = makeContext(answerByPath(okAnswers));
vm.runInContext('serverUrlForTest = null', harness.context);
const noServerStart = await vm.runInContext("runClient.start({ mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' })", harness.context);
ok(noServerStart === null && harness.calls.length === 0, 'no server: start resolves null without a request');

console.log('5) status per server answer');
const statusFor = answer => vm.runInContext(`runBoardStatusFor(${JSON.stringify(answer)})`, harness.context);
const expectedStatus = {
  bad_name: 'badName', bad_token: 'serverRestarted', token_expired: 'pausedTooLong', too_large: 'tooLong', rejected: 'rejected',
  rate_limited: 'offline', server_error: 'offline', network: 'offline', bad_request: 'offline',
};
for (const [error, state] of Object.entries(expectedStatus)) ok(statusFor({ ok: false, error }) === state, `${error} -> ${state}`);
ok(statusFor(RANKED_ANSWER) === 'ranked', 'ok -> ranked');
for (const [error, key] of [['bad_token', 'board.status.serverRestarted'], ['token_expired', 'board.status.pausedTooLong'], ['bad_name', 'board.status.badName'], ['rejected', 'board.status.rejected']]) {
  harness = makeContext(answerByPath({ ...okAnswers, '/runs/submit': { ok: false, error } }));
  await playShift(harness);
  ok(harness.element.textContent === 'board.status.label  ' + key, `${error} answer shows ${key}`);
}
harness = makeContext(answerByPath({ ...okAnswers, '/runs/start': { ok: false, error: 'rate_limited' } }));
await playShift(harness);
ok(submitCalls(harness.calls).length === 0 && harness.element.textContent.endsWith('board.status.offline'), 'no token: not submitted, offline');
harness = makeContext(answerByPath(okAnswers));
vm.runInContext("playerName = ''", harness.context);
await playShift(harness);
ok(submitCalls(harness.calls).length === 0 && harness.element.textContent.endsWith('board.status.noName'), 'empty name: not submitted, set a name');
harness = makeContext(answerByPath(okAnswers));
await playShift(harness, { score: 0 });
ok(submitCalls(harness.calls).length === 0 && harness.element.classList.contains('hidden'), 'zero score: not submitted, status stays hidden');
harness = makeContext(answerByPath(okAnswers));
await playShift(harness);
ok(!harness.element.classList.contains('hidden'), 'ranked run shows the status');
await playShift(harness, { score: 0 });
ok(submitCalls(harness.calls).length === 1 && harness.element.classList.contains('hidden'), 'zero-score run after a ranked run hides the stale status');
harness = makeContext(answerByPath(okAnswers));
vm.runInContext('gameEvents.on("run:start", () => { runState.logTruncated = true; })', harness.context);
await playShift(harness);
ok(submitCalls(harness.calls).length === 0 && harness.element.textContent.endsWith('board.status.tooLong'), 'truncated log: not submitted, too long');
harness = makeContext(answerByPath(okAnswers));
vm.runInContext('gameEvents.on("run:start", () => { nowForTest += 300000 + 600001; })', harness.context);
await playShift(harness);
ok(submitCalls(harness.calls).length === 0 && harness.element.textContent.endsWith('board.status.pausedTooLong'), 'paused past the budget: not submitted');
harness = makeContext(() => new Promise(() => {}));
vm.runInContext("gameEvents.enabled = true; runConfig = { mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] }; startRun(); matchElapsedFrames = 18000; runState.score = 100; finishRun('time');", harness.context);
await settle();
ok(harness.element.textContent.endsWith('board.status.sending'), 'sending while the token or submit is pending');

console.log('6) boards URL');
harness = makeContext(answerByPath(okAnswers));
ok(vm.runInContext("runClient.boardsUrl('shift:taxi:all', 20, 'Ada')", harness.context) === 'http://localhost:8787/boards?id=shift%3Ataxi%3Aall&limit=20&name=Ada', 'boards URL with id, limit and name');
vm.runInContext('serverUrlForTest = null', harness.context);
ok(vm.runInContext("runClient.boardsUrl('shift:taxi:all', 20)", harness.context) === null, 'no server: null boards URL');

console.log('7) submit waits for the real shift time counted from the token answer');
let releaseStart;
const delayedStart = new Promise(resolve => { releaseStart = resolve; });
harness = makeContext(url => (url.endsWith('/runs/start') ? delayedStart.then(() => ({ json: () => Promise.resolve(okAnswers['/runs/start']) })) : jsonResponse(RANKED_ANSWER)));
vm.runInContext("gameEvents.enabled = true; runConfig = { mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] }; startRun(); matchElapsedFrames = 18000; runState.score = 100; finishRun('time');", harness.context);
await settle();
ok(submitCalls(harness.calls).length === 0 && harness.element.textContent.endsWith('board.status.sending'), 'sending while the start answer is late');
vm.runInContext('nowForTest += 295000', harness.context);
releaseStart();
await settle();
const shiftWaitIndex = harness.delays.findIndex(delay => Math.abs(delay - 300000) < 1);
ok(shiftWaitIndex >= 0, 'full shift time awaited after the late token answer, not the time already elapsed locally');
ok(harness.callsAtDelay[shiftWaitIndex] === 1 && submitCalls(harness.calls).length === 1, 'submit goes out only after the wait');

console.log('8) hardening');
harness = makeContext(answerByPath({ ...okAnswers, '/runs/submit': { ok: true, value: 10 } }));
await playShift(harness);
ok(harness.element.textContent.endsWith('board.status.offline'), 'ok answer without boards ends in the offline status');
const weeklyOnlyImproved = { ok: true, value: 1, boards: [
  { id: 'shift:taxi:all', rank: 9, best: 5000, improved: false },
  { id: 'shift:taxi:2026-W48', rank: 2, best: 100, improved: true },
] };
harness = makeContext(answerByPath({ ...okAnswers, '/runs/submit': weeklyOnlyImproved }));
await playShift(harness);
ok(harness.element.textContent.includes('board.rankAll:9') && !harness.element.textContent.includes('board.newBest'), 'weekly-only improvement shows no new best');
harness = makeContext(answerByPath(okAnswers));
vm.runInContext("gameEvents.enabled = true; runConfig = { mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] }; startRun(); matchElapsedFrames = 18000; gameEvents.emit('run:end', { complete: 'true', frame: 18000, job: 'taxi' });", harness.context);
await settle();
ok(submitCalls(harness.calls).length === 0, 'non-boolean complete never submits');

console.log('9) challenge runs: token with challengeId and mutators, practice never ranked');
const DAILY_CONFIG = { mode: 'daily', challengeId: 'daily:2026-12-03', job: 'taxi', minutes: 5, roomCode: 'HDBGPA', mutators: ['night'] };
function playChallenge(challengeHarness, config) {
  challengeHarness.context.configForTest = config;
  vm.runInContext('gameEvents.enabled = true; runConfig = JSON.parse(JSON.stringify(configForTest)); startRun();', challengeHarness.context);
  return settle().then(() => {
    vm.runInContext('matchElapsedFrames = configForTest.minutes * 3600; runState.score = 900; finishRun(\'time\');', challengeHarness.context);
    return settle();
  });
}
const rankedRequest = config => JSON.stringify(vm.runInContext(`rankedRunRequest(${JSON.stringify(config)})`, harness.context));
ok(rankedRequest(DAILY_CONFIG) === JSON.stringify({ mode: 'daily', job: 'taxi', roomCode: 'HDBGPA', challengeId: 'daily:2026-12-03', mutators: ['night'] }), 'daily request carries challengeId and mutators');
ok(rankedRequest({ ...DAILY_CONFIG, practice: true }) === 'null', 'practice run asks no token');
ok(rankedRequest({ ...DAILY_CONFIG, challengeId: undefined }) === 'null', 'challenge without id asks no token');
ok(rankedRequest({ mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', mutators: ['night'] }) === 'null', 'shift with mutators asks no token');
ok(rankedRequest({ mode: 'free', job: 'taxi', roomCode: 'PSHIFT', mutators: [] }) === 'null', 'free play asks no token');
ok(rankedRequest(null) === 'null', 'no run config asks no token');

harness = makeContext(answerByPath({ ...okAnswers, '/runs/submit': { ok: true, value: 900, boards: [{ id: 'daily:2026-12-03', rank: 4, best: 900, improved: true, total: 37 }] } }));
await playChallenge(harness, DAILY_CONFIG);
ok(startCalls(harness.calls).length === 1 && JSON.stringify(startCalls(harness.calls)[0].body) === rankedRequest(DAILY_CONFIG), 'daily start body sent to the server');
const dailySubmit = submitCalls(harness.calls)[0];
ok(!!dailySubmit && dailySubmit.body.log.minutes === 5 && JSON.stringify(dailySubmit.body.log.mutators) === '["night"]', 'submitted log takes minutes and mutators from the challenge');
ok(harness.element.textContent === 'board.status.label  chal.rankDaily:4,37', 'daily rank uses the daily label with the board total (' + harness.element.textContent + ')');

harness = makeContext(answerByPath(okAnswers));
await playChallenge(harness, { ...DAILY_CONFIG, mode: 'weekly', challengeId: 'weekly:2026-W49', minutes: 10, mutators: ['night', 'crowds'] });
const weeklySubmit = submitCalls(harness.calls)[0];
ok(!!weeklySubmit && weeklySubmit.body.log.minutes === 10 && JSON.stringify(weeklySubmit.body.log.mutators) === '["night","crowds"]', 'weekly log carries ten minutes and both mutators');

harness = makeContext(answerByPath(okAnswers));
await playChallenge(harness, { ...DAILY_CONFIG, practice: true });
ok(harness.calls.length === 0, 'practice challenge never calls the server');
ok(harness.element.textContent === 'board.status.label  chal.practiceUnranked' && !harness.element.classList.contains('hidden'), 'practice result shows the not ranked status');

console.log('10) race runs: token without mutators, submit the race log with its ghost');
const RACE_CONFIG = { mode: 'race', roomCode: 'PRACE1', race: 0, ghost: 'none', mutators: [] };
const RACE_RANKED = { ok: true, value: 10667, boards: [{ id: 'race:PRACE1:0', rank: 2, best: 10667, improved: true }] };
const raceSamples = count => Array.from({ length: count }, (_, index) => ({ x: 100 + index * 10, y: 200, a: 0 }));
function makeRaceContext(fetchHandler) {
  const raceHarness = makeContext(fetchHandler);
  vm.runInContext('var raceState = null; var makeRaceGhosts = runs => runs;', raceHarness.context);
  for (const file of ['race/ghost.js', 'race/race-world.js']) vm.runInContext(read(file), raceHarness.context, { filename: file });
  return raceHarness;
}
async function playRace(raceHarness, raceStateSource) {
  raceHarness.context.configForTest = RACE_CONFIG;
  vm.runInContext("gameEvents.enabled = true; runConfig = JSON.parse(JSON.stringify(configForTest)); gameEvents.emit('run:start', {});", raceHarness.context);
  await settle();
  vm.runInContext(`raceState = ${raceStateSource}; gameEvents.emit('run:end', { mode: 'race', score: 10667, complete: true });`, raceHarness.context);
  await settle();
}
ok(rankedRequest(RACE_CONFIG) === JSON.stringify({ mode: 'race', roomCode: 'PRACE1', race: 0, mutators: [] }), 'race request carries roomCode, race and empty mutators');
ok(rankedRequest({ ...RACE_CONFIG, mutators: ['fog'] }) === 'null', 'race with mutators asks no token');
harness = makeRaceContext(answerByPath({ ...okAnswers, '/runs/submit': RACE_RANKED }));
await playRace(harness, `{ splits: [300, 640], recording: ${JSON.stringify(raceSamples(108))} }`);
const raceSubmit = submitCalls(harness.calls);
ok(startCalls(harness.calls).length === 1 && raceSubmit.length === 1 && raceSubmit[0].body.token === 'tok', 'a finished race asks a token and submits once');
const raceLog = raceSubmit[0].body.log;
ok(raceLog.v === 1 && raceLog.frames === 640 && raceLog.splits.join() === '300,640', 'race log frames are the last split');
ok(vm.runInContext(`ghostDecode(${JSON.stringify(raceLog.ghost)}).length`, harness.context) === 108, 'race log carries the encoded recording');
ok(harness.element.textContent === 'board.status.label  race.rankWorld:2,shift.job.null', 'race result shows the world rank');
harness = makeRaceContext(answerByPath(okAnswers));
await playRace(harness, '{ splits: [], recording: [] }');
ok(submitCalls(harness.calls).length === 0 && harness.element.textContent === 'board.status.label  board.status.tooLong', 'a race without splits submits nothing');

console.log('10b) survival runs: token without mutators, submit delegated to the survival board');
const SURVIVAL_CONFIG = { mode: 'survival', roomCode: 'PSURV1', mutators: [] };
ok(rankedRequest(SURVIVAL_CONFIG) === JSON.stringify({ mode: 'survival', roomCode: 'PSURV1', mutators: [] }), 'survival request carries roomCode and empty mutators only');
ok(rankedRequest({ ...SURVIVAL_CONFIG, mutators: ['fog'] }) === 'null', 'survival with mutators asks no token');
const survivalHarness = makeContext(answerByPath(okAnswers));
survivalHarness.context.configForTest = SURVIVAL_CONFIG;
vm.runInContext("var survivalSubmits = []; var submitSurvivalRun = session => survivalSubmits.push(session); gameEvents.enabled = true; runConfig = configForTest; gameEvents.emit('run:start', {});", survivalHarness.context);
await settle();
vm.runInContext("gameEvents.emit('run:end', { mode: 'survival', score: 30000, complete: true });", survivalHarness.context);
ok(startCalls(survivalHarness.calls).length === 1 && vm.runInContext('survivalSubmits.length === 1 && !!survivalSubmits[0].tokenRequest', survivalHarness.context), 'a finished survival asks a token and hands the session to submitSurvivalRun');
vm.runInContext("gameEvents.emit('run:start', {}); gameEvents.emit('run:end', { mode: 'survival', score: 30000, complete: false });", survivalHarness.context);
ok(vm.runInContext('survivalSubmits.length', survivalHarness.context) === 1, 'an incomplete survival is never submitted');
vm.runInContext("showRunBoardStatus('ranked', { boards: [{ id: 'survival:all', rank: 4, improved: true }], job: null })", survivalHarness.context);
ok(survivalHarness.element.textContent === 'board.status.label  surv.rankAll:4,shift.job.null   board.newBest', `survival result shows the all-time survival rank (${survivalHarness.element.textContent})`);

console.log('11) world ghosts fetch');
const worldEntry = (name, x) => ({ name, ms: 20000, splits: [300, 640], ghost: vm.runInContext(`ghostEncode(${JSON.stringify(raceSamples(3).map(sample => ({ ...sample, x: sample.x + x })))})`, harness.context) });
const worldAnswer = { ok: true, id: 'race:PRACE1:0', ghosts: [worldEntry('Ace', 0), { name: 'Bad', ms: 1 }, worldEntry('Bo', 50), worldEntry('Cy', 90)] };
harness = makeRaceContext(() => jsonResponse(worldAnswer));
const fetched = await vm.runInContext("fetchWorldGhosts('race:PRACE1:0')", harness.context);
ok(harness.calls[0].url === 'http://localhost:8787/ghosts?id=race%3APRACE1%3A0', 'GET /ghosts with the race id');
ok(fetched.length === 2 && fetched[0].name === 'Ace' && fetched[1].name === 'Bo' && fetched[1].samples[0].x === 150 && fetched[0].splits.join() === '300,640', 'two valid ghosts decoded with names, splits and samples');
for (const [label, handler] of [['not ok', () => jsonResponse({ ok: false, error: 'bad_request' })], ['no list', () => jsonResponse({ ok: true })], ['bad JSON', () => Promise.resolve({ json: () => Promise.reject(new Error('bad')) })], ['timeout', hangingFetch], ['network', () => Promise.reject(new Error('down'))]]) {
  const answer = await vm.runInContext("fetchWorldGhosts('race:PRACE1:0')", makeRaceContext(handler).context);
  ok(Array.isArray(answer) && answer.length === 0, `${label} gives no ghosts`);
}
harness = makeRaceContext(() => jsonResponse(worldAnswer));
const loaded = await vm.runInContext("(async () => { raceState = { phase: 'racing', ghosts: [], car: {} }; const state = raceState; await loadWorldRaceGhosts(state, 'race:PRACE1:0'); return state.ghosts.length; })()", harness.context);
const stale = await vm.runInContext("(async () => { const state = { phase: 'racing', ghosts: [], car: {} }; raceState = state; const loading = loadWorldRaceGhosts(state, 'race:PRACE1:0'); raceState = { ghosts: [] }; await loading; return state.ghosts.length; })()", harness.context);
ok(loaded === 2 && stale === 0, 'world ghosts fill the running race only');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
