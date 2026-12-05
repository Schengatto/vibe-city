import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-survival-validator-')), 'boards.json');

const boards = require('./boards.js');
const { validatorFor, framesToMs } = require('./run-validate.js');
require('./validators');
const { validateSurvival, checkSurvivalStart, SURVIVAL_BOARD_ID } = require('./validators/survival.js');
const { startRun, submitRun } = require('./run-routes.js');
const { PURE_FILES, loadPureScript } = require('./pure-scripts.js');
const { survivalScore, survivalWave } = loadPureScript('runs/survival.js', ['survivalScore', 'survivalWave']);

const STARTED_AT = Date.UTC(2026, 11, 5, 12);
const FRAMES = 24120;
const finishedAt = frames => STARTED_AT + framesToMs(frames) + 500;
const survivalRun = (extra = {}) => ({ mode: 'survival', roomCode: 'PK3X9Q', mutators: [], startedAt: STARTED_AT, nonce: 'n', ...extra });
const survivalLog = (extra = {}) => {
  const log = { v: 1, frames: FRAMES, end: 'busted', kills: { cop: 14, soldier: 3 }, ...extra };
  return 'score' in extra ? log : { ...log, score: survivalScore(log.frames, log.kills) };
};
const validate = (log, { run = survivalRun(), now = finishedAt(log && Number.isInteger(log.frames) ? log.frames : FRAMES) } = {}) =>
  validateSurvival({ run, log, name: 'Ada', now });
const reasonOf = (log, options) => validate(log, options).reason;

console.log('1) registration and staging');
ok(validatorFor('survival') !== null && validatorFor('survival').maxLogBytes === 512, 'survival validator registered with a 512 byte log cap');
ok(PURE_FILES.includes('runs/survival.js'), 'runs/survival.js is staged as a pure file');
ok(boards.top(SURVIVAL_BOARD_ID, 1).ok && boards.top(SURVIVAL_BOARD_ID, 1).order === 'desc', 'survival:all board kind is defined, ranked desc');
ok(SURVIVAL_BOARD_ID === 'survival:all', 'board id is survival:all');

console.log('2) a valid log is accepted');
{
  const verdict = validate(survivalLog());
  const expectedMs = Math.round(framesToMs(FRAMES));
  ok(verdict.ok === true && verdict.value === expectedMs && verdict.ms === expectedMs, `value is the survived ms (${verdict.value})`);
  ok(JSON.stringify(verdict.boards) === '["survival:all"]', 'run lands on survival:all only');
  ok(verdict.meta.wave === survivalWave(FRAMES) && verdict.meta.kills.cop === 14 && verdict.meta.kills.soldier === 3, 'meta keeps wave and kills');
  ok(verdict.meta.score === survivalLog().score, 'meta score is the recomputed score');
  ok(validate(survivalLog({ end: 'dead' })).ok === true, 'end dead is accepted');
  ok(validate(survivalLog({ frames: 600 })).ok === true, 'exactly 600 frames (10 s) is accepted');
}

console.log('3) forged headers are refused');
ok(reasonOf(survivalLog({ frames: 599 })) === 'frames', 'runs under 600 frames are refused');
ok(reasonOf(survivalLog({ frames: 3 * 60 * 60 * 60 + 1 })) === 'frames', 'runs above 3 h of frames are refused');
ok(reasonOf(survivalLog({ frames: 1200.5 })) === 'frames', 'non-integer frames are refused');
ok(reasonOf(survivalLog({ end: 'quit' })) === 'end', 'end outside dead|busted is refused');
ok(reasonOf(survivalLog({ end: undefined })) === 'end', 'missing end is refused');
ok(reasonOf(survivalLog({ v: 2 })) === 'shape', 'wrong log version is refused');
ok(reasonOf(null) === 'shape' && reasonOf('log') === 'shape', 'non-object log is refused');
ok(reasonOf(survivalLog({ score: '4155' })) === 'shape', 'string score is refused');

console.log('4) kill counts');
ok(reasonOf(survivalLog({ kills: { cop: -1, soldier: 3 } })) === 'kills', 'negative cop kills are refused');
ok(reasonOf(survivalLog({ kills: { cop: 1, soldier: -2 } })) === 'kills', 'negative soldier kills are refused');
ok(reasonOf(survivalLog({ kills: { cop: 1.5, soldier: 0 } })) === 'kills', 'non-integer kills are refused');
ok(reasonOf(survivalLog({ kills: { cop: '3', soldier: 0 } })) === 'kills', 'string kills are refused');
ok(reasonOf(survivalLog({ kills: null })) === 'kills' && reasonOf(survivalLog({ kills: { cop: 1 } })) === 'kills', 'missing kills are refused');
ok(reasonOf(survivalLog({ kills: { cop: 2 ** 31, soldier: 0 } })) === 'kills', 'absurd kill counts are refused');
{
  const greedy = survivalLog({ kills: { cop: 400, soldier: 300 } });
  const verdict = validate(greedy);
  const minutes = framesToMs(FRAMES) / 60000;
  ok(verdict.ok === true, 'kills above the per-minute caps keep the run');
  ok(verdict.meta.kills.cop === Math.ceil(30 * minutes) && verdict.meta.kills.soldier === Math.ceil(20 * minutes), `meta kills clamped to 30/min and 20/min (${JSON.stringify(verdict.meta.kills)})`);
  ok(verdict.meta.score === survivalScore(FRAMES, verdict.meta.kills) && verdict.meta.score < greedy.score, 'meta score uses the clamped kills');
  ok(verdict.value === Math.round(framesToMs(FRAMES)), 'clamping never changes the ranked time');
}

console.log('5) score must match the reported kills');
ok(reasonOf(survivalLog({ score: survivalLog().score + 1 })) === 'score', 'score off by one is refused');
ok(reasonOf(survivalLog({ score: survivalScore(FRAMES, { cop: 15, soldier: 3 }) })) === 'score', 'score computed from other kills is refused');

console.log('6) elapsed time');
ok(reasonOf(survivalLog(), { now: STARTED_AT + framesToMs(FRAMES) - 2500 }) === 'elapsed', 'finishing faster than the frames allow is refused');
ok(reasonOf(survivalLog(), { now: STARTED_AT + framesToMs(FRAMES) + 600000 + 1000 }) === 'elapsed', 'finishing past the pause budget is refused');
ok(validate(survivalLog(), { now: STARTED_AT + framesToMs(FRAMES) - 1500 }).ok === true, 'within the 2 s slack is accepted');
ok(reasonOf(survivalLog(), { run: survivalRun({ mutators: ['fog'] }) }) === 'mutators', 'a run token with mutators is refused');

console.log('7) checkStart');
ok(checkSurvivalStart({ roomCode: 'PK3X9Q', mutators: [] }).ok === true, 'P room without mutators starts');
ok(checkSurvivalStart({ roomCode: 'PK3X9Q' }).ok === true, 'missing mutators start');
ok(checkSurvivalStart({ roomCode: 'PK3X9Q', mutators: ['fog'] }).error === 'mutators_not_allowed', 'non-empty mutators are refused');
ok(checkSurvivalStart({ roomCode: 'GK3X9Q', mutators: [] }).error === 'bad_request', 'G room is refused');
ok(checkSurvivalStart({ roomCode: 'MK3X9Q', mutators: [] }).error === 'bad_request', 'M room is refused');
ok(checkSurvivalStart({ roomCode: 'PK3X9Q', job: 'taxi' }).error === 'bad_request', 'a job is refused');
ok(checkSurvivalStart({ roomCode: 'PK3X9Q', race: 0 }).error === 'bad_request', 'a race index is refused');
ok(checkSurvivalStart({ roomCode: 'PK3X9Q', challengeId: 'daily:2026-12-05' }).error === 'bad_request', 'a challenge id is refused');

console.log('8) token, submit and board');
{
  const start = body => startRun(null, null, { body, now: STARTED_AT });
  const submit = (token, name, log, frames = log.frames) => submitRun(null, null, { body: { token, name, log }, now: finishedAt(frames), ip: '127.0.0.1' });
  ok(start({ mode: 'survival', roomCode: 'pk3x9q', mutators: ['fog'] }).error === 'mutators_not_allowed', 'start refuses mutators');
  ok(start({ mode: 'survival', roomCode: 'GABCDE', mutators: [] }).error === 'bad_request', 'start refuses a non-P room');
  const first = start({ mode: 'survival', roomCode: 'pk3x9q', mutators: [] });
  ok(first.ok === true && typeof first.token === 'string', 'start issues a survival token');
  const ranked = submit(first.token, 'Ada', survivalLog());
  ok(ranked.ok === true && ranked.boards.length === 1 && ranked.boards[0].id === 'survival:all' && ranked.boards[0].rank === 1, 'submit ranks Ada first on survival:all');
  const longer = start({ mode: 'survival', roomCode: 'PZZZZZ', mutators: [] });
  const longerLog = survivalLog({ frames: FRAMES + 3600 });
  const longerRanked = submit(longer.token, 'Bea', longerLog);
  ok(longerRanked.ok === true && longerRanked.boards[0].rank === 1, 'a longer survival ranks above');
  const board = boards.top(SURVIVAL_BOARD_ID, 10, 'Ada');
  ok(board.entries.map(entry => entry.name).join() === 'Bea,Ada' && board.me.rank === 2, 'board is sorted by time survived, desc');
  ok(board.entries[1].meta.wave === survivalWave(FRAMES) && board.entries[1].meta.kills.cop === 14, 'board entries carry wave and kills meta');
  const forged = start({ mode: 'survival', roomCode: 'PABCDE', mutators: [] });
  ok(submit(forged.token, 'Cy', survivalLog({ score: 1 })).error === 'rejected', 'forged score is rejected by submit');
  const large = start({ mode: 'survival', roomCode: 'PABCDF', mutators: [] });
  ok(submit(large.token, 'Di', { ...survivalLog(), pad: 'x'.repeat(600) }).error === 'too_large', 'logs above 512 bytes are too large');
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
