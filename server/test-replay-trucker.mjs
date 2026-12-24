import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { bootWith, createClientSim } from './replay-test-kit.mjs';
import { createTaxiBot } from './tools/replay-taxi-bot.mjs';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const BUILD = 'trucker-test';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-replay-trucker-'));
Object.assign(process.env, {
  BOARDS_FILE: path.join(TMP, 'boards.json'), REPLAY_STATS_FILE: path.join(TMP, 'stats.json'),
  REPLAY_MODE_FILE: path.join(TMP, 'replay-mode'), REPLAY_MODE: 'enforce', LC_BUILD: BUILD,
});

const { SHIFT_ROOM_CODE } = require('./validators/shift.js');
require('./validators');
const boards = require('./boards.js');
const replayStats = require('./replay-stats.js');
const { replayPool } = require('./replay-pool.js');
const { replayRun, unpackReplayPayload, REPLAY_JS_DIR } = require('./replay-runtime.js');
const { startRun, submitRun, runStatus } = require('./run-routes.js');
const { loadPureScript } = require('./pure-scripts.js');
const { packReplay, REPLAY_HASH_EVERY } = loadPureScript('race/replay-pack.js', ['packReplay', 'REPLAY_HASH_EVERY']);

const FULL_SHIFT_FRAMES = 18000;
const SUBMIT_DELAY_MS = 5000;
const STATUS_POLL_MS = 100;
const STATUS_DEADLINE_MS = 130000;
const CHROME = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
const PLAYER = 'TRUCKER';
const RUN_LOG_SOURCE = fs.readFileSync(path.join(REPLAY_JS_DIR, 'runs/run-log.js'), 'utf8');
const TRUCKER_BOOT = bootWith({ roomCode: SHIFT_ROOM_CODE, job: 'trucker' });

const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const createTruckerBot = client => createTaxiBot({ ...client, read: expression => client.read(expression.replaceAll('taxi', 'trucker')) });

async function recordShift(maxDeliveries) {
  const client = createClientSim(TRUCKER_BOOT);
  const bot = createTruckerBot(client);
  for (let tick = 0; tick < FULL_SHIFT_FRAMES && !client.ended(); tick++) {
    if (client.read('trucker.deliveries') < maxDeliveries) bot.step(); else bot.stop();
    client.tick();
  }
  const { ticks, records, hashes } = client.read('runState.replay');
  const log = JSON.parse(client.read(`${RUN_LOG_SOURCE}\n;JSON.stringify(encodeShiftLog(runState, ${ticks}, runConfig))`));
  const replay = await packReplay({ build: BUILD, frames: ticks, boot: TRUCKER_BOOT, records, hashes }, { deflateRaw: bytes => zlib.deflateRawSync(bytes) });
  return { ...client.result(), jobsDone: client.read('runState.jobsDone'), log, replay: JSON.parse(JSON.stringify(replay)) };
}

function firstDivergence(recorded, replayed) {
  const index = recorded.hashes.findIndex((hash, position) => hash !== replayed.hashes?.[position]);
  return index < 0 ? 'none' : `within the ${REPLAY_HASH_EVERY} frames up to ${Math.min((index + 1) * REPLAY_HASH_EVERY, recorded.ticks)}`;
}

function checkReplay(name, recorded) {
  const { header, records } = unpackReplayPayload(recorded.replay);
  const replayed = replayRun(header, records, { budgetMs: Infinity });
  ok(replayed.ok && replayed.ticks === recorded.ticks && same(replayed.hashes, recorded.hashes),
    `${name}: ${recorded.ticks} ticks, ${recorded.hashes.length} equal hashes (first divergence: ${firstDivergence(recorded, replayed)}, ${replayed.reason || 'ok'})`);
  ok(replayed.score === recorded.score && replayed.runEnd === recorded.runEnd,
    `${name}: same score and run end (recorded ${recorded.score} ${recorded.runEnd}, replayed ${replayed.score} ${replayed.runEnd})`);
}

async function finalAnswer(token) {
  const deadline = Date.now() + STATUS_DEADLINE_MS;
  let answer = runStatus(null, null, { body: { token }, now: Date.now() });
  while (answer.pending && Date.now() < deadline) {
    await wait(STATUS_POLL_MS);
    answer = runStatus(null, null, { body: { token }, now: Date.now() });
  }
  return answer;
}

function enforcedOutcomes() {
  return Object.values(replayStats.snapshot().days).flatMap(Object.values)
    .map(byRunMode => byRunMode.shift?.enforce?.outcomes).filter(Boolean);
}

console.log('1) a trucker shift that delivers and then ends early');
const earlyEnd = await recordShift(Infinity);
ok(earlyEnd.jobsDone >= 1 && earlyEnd.score > 0 && earlyEnd.ticks < FULL_SHIFT_FRAMES, `the bot delivers ${earlyEnd.jobsDone} loads, then the shift ends as ${earlyEnd.runEnd}`);
checkReplay('early end', earlyEnd);

console.log('2) a trucker shift that delivers and runs to the end of the 5 minutes');
const fullShift = await recordShift(2);
ok(fullShift.runEnd === 'time' && fullShift.ticks === FULL_SHIFT_FRAMES && fullShift.jobsDone === 2, `${fullShift.ticks} frames, ${fullShift.jobsDone} deliveries, run end ${fullShift.runEnd}`);
checkReplay('full shift', fullShift);

console.log('3) the full shift goes through the enforce flow with the real pool');
const playedMs = FULL_SHIFT_FRAMES * 1000 / 60 + SUBMIT_DELAY_MS;
const started = startRun(null, null, { body: { mode: 'shift', job: 'trucker', roomCode: SHIFT_ROOM_CODE, mutators: [], build: BUILD }, now: Date.now() - playedMs });
ok(started.ok && typeof started.token === 'string', 'the server issues a token for the trucker shift');
const submission = { body: { token: started.token, name: PLAYER, log: fullShift.log, replay: fullShift.replay }, now: Date.now(), ip: '10.5.0.1' };
const submitted = submitRun({ headers: { 'user-agent': CHROME } }, null, submission);
ok(submitted.ok && submitted.pending === true, `the submit answers pending (${JSON.stringify(submitted)})`);
const answer = await finalAnswer(started.token);
ok(answer.ok && !answer.pending && answer.value === fullShift.score, `the status answers the replayed score ${fullShift.score} (${JSON.stringify(answer).slice(0, 200)})`);
const entry = boards.top('shift:trucker:all', 10).entries.find(({ name }) => name === PLAYER);
ok(entry?.value === fullShift.score, `the score is ranked on the trucker board (${JSON.stringify(entry)})`);
await wait(STATUS_POLL_MS);
ok(same(enforcedOutcomes(), [{ 'replay-ok': 1 }]), `one replay-ok outcome is counted (${JSON.stringify(enforcedOutcomes())})`);

replayPool.stop();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
