import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureReplay, fixtureExpect, replayWithRecords, REPLAY_KIND } from './replay-pool-test-kit.mjs';

const require = createRequire(import.meta.url);
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

delete process.env.LC_BUILD;
const { withReplay } = require('./validators/replay.js');
const { createReplayPool } = require('./replay-pool.js');
const { createReplayModeReader } = require('./replay-mode.js');
const { engineFamily, outcomeOf } = require('./replay-outcome.js');
const { sameSet } = require('./run-validate.js');
const { replayTickCap } = require('./replay-boot.js');

let mode = 'enforce';
const innerCalls = [];
const inner = {
  validate: () => ({ ok: true, value: 1 }), maxLogBytes: 123,
  checkStart: body => { innerCalls.push(body); return { ok: true, inner: true }; },
};
const wrapped = withReplay(() => mode, inner);
const { prepare, judge } = wrapped.replay;

const { boot } = fixtureReplay;
const shiftRun = { mode: 'shift', job: boot.job, roomCode: boot.roomCode, challengeId: null, mutators: [] };
const contextWith = ({ run = {}, log = {}, replay = {}, header = {} } = {}) => ({
  run: { ...shiftRun, ...run },
  log: { frames: fixtureReplay.frames, mutators: [], ...log },
  replay: { ...fixtureReplay, ...replay, boot: { ...boot, ...header } },
});
const reasonOf = context => prepare(context).reason;

console.log('# registration');
{
  ok(wrapped.validate === inner.validate && wrapped.maxLogBytes === 123, 'the wrapper keeps the inner validator');
  const probe = `
    require('./validators'); require('./http-api'); require('./run-routes');
    const { validatorFor } = require('./run-validate');
    const loaded = Object.keys(require.cache).some(file => file.endsWith('replay-runtime.js'));
    const replayed = ['shift', 'daily', 'weekly'].every(mode => validatorFor(mode).replay);
    const plain = ['race', 'survival', 'xmas'].every(mode => validatorFor(mode).replay === null);
    process.stdout.write('\\nPROBE ' + JSON.stringify({ loaded, replayed, plain }));
    process.exit(0);`;
  const output = execFileSync(process.execPath, ['-e', probe], { cwd: SERVER_DIR, encoding: 'utf8' });
  const { loaded, replayed, plain } = JSON.parse(output.split('PROBE ')[1]);
  ok(!loaded, 'validators, http-api and run-routes do not load replay-runtime.js');
  ok(replayed && plain, 'only shift, daily and weekly have a replay check');
}

console.log('# checkStart');
{
  ok(wrapped.checkStart({}, 0).inner, 'without a server build the inner check decides');
  process.env.LC_BUILD = 'build-a';
  innerCalls.length = 0;
  ok(wrapped.checkStart({}, 0).error === 'stale_build', 'enforce refuses a start without a build');
  ok(wrapped.checkStart({ build: 'build-b' }, 0).error === 'stale_build' && innerCalls.length === 0, 'another build is stale_build before the inner check');
  ok(wrapped.checkStart({ build: 'build-a' }, 0).inner, 'the same build reaches the inner check');
  for (const relaxed of ['shadow', 'off']) {
    mode = relaxed;
    ok(wrapped.checkStart({ build: 'build-b' }, 0).inner, `${relaxed} ignores the build at the start`);
  }
  mode = 'enforce';
  delete process.env.LC_BUILD;
}

console.log('# prepare');
{
  const accepted = prepare(contextWith());
  ok(accepted.ok && accepted.replay.frames === fixtureReplay.frames, 'the fixture is accepted with an empty server build');
  const withExtraKey = prepare(contextWith({ replay: { extra: { nested: [] } } }));
  ok(withExtraKey.ok && Object.keys(withExtraKey.replay).join() === 'v,build,frames,boot,inputs,hashes', 'only the validated fields are kept');
  const nestedMode = depth => JSON.parse('['.repeat(depth) + '"shift"' + ']'.repeat(depth));
  ok([1, 4000].every(depth => prepare(contextWith({ header: { mode: nestedMode(depth) } })).detail === 'mode'), 'a mode nested in arrays is replay_shape');
  ok(reasonOf(contextWith({ replay: { hashes: fixtureReplay.hashes.map(hash => [hash]) } })) === 'replay_shape', 'a hash that is not a number is replay_shape');
  ok(reasonOf({ ...contextWith(), replay: undefined }) === 'replay_missing', 'no replay is replay_missing');
  ok(reasonOf({ ...contextWith(), replay: null }) === 'replay_toolong', 'a null replay is replay_toolong');
  ok([1, 'text', []].every(replay => reasonOf({ ...contextWith(), replay }) === 'replay_shape'), 'a replay that is not an object is replay_shape');
  ok(reasonOf(contextWith({ replay: { hashes: [] } })) === 'replay_shape', 'a wrong number of hashes is replay_shape');
  ok(reasonOf(contextWith({ header: { extra: 1 } })) === 'replay_shape', 'an unknown boot key is replay_shape');
  const mismatches = {
    'another room': { run: { roomCode: 'PSHIFT' } }, 'another job': { run: { job: 'pizza' } }, 'another mode': { run: { mode: 'daily' } },
    'a challenge id': { run: { challengeId: 'daily:2026-12-03' } }, 'token mutators': { run: { mutators: ['night'] } },
    'log mutators': { log: { mutators: ['night'] } }, 'missing log mutators': { log: { mutators: undefined } },
    'a peaceful run': { header: { peace: true } }, 'a forged police false': { header: { police: false } },
    'another number of frames': { log: { frames: fixtureReplay.frames + 1 } },
  };
  for (const [label, change] of Object.entries(mismatches)) ok(reasonOf(contextWith(change)) === 'header_mismatch', `${label} is header_mismatch`);

  const daily = { mode: 'daily', challengeId: 'daily:2026-12-03' };
  const mutators = ['night', 'crowds'];
  const dailyContext = (tokenMutators, headerMutators) => contextWith({
    run: { ...daily, mutators: tokenMutators }, log: { mutators }, header: { ...daily, mutators: headerMutators },
  });
  ok(prepare(dailyContext(mutators, ['crowds', 'night'])).ok, 'mutators in another order are accepted');
  ok(reasonOf(dailyContext([], [])) === 'header_mismatch', 'a daily token and header without mutators do not match the log');

  process.env.LC_BUILD = 'another-build';
  ok(reasonOf(contextWith()) === 'stale_build', 'another build is stale_build');
  process.env.LC_BUILD = fixtureReplay.build;
  ok(prepare(contextWith()).ok, 'the same build is accepted');
  delete process.env.LC_BUILD;

  const frames = replayTickCap(boot);
  const withFrames = count => contextWith({ log: { frames: count }, replay: { frames: count, hashes: Array(Math.ceil(count / 600)).fill(1) } });
  ok(prepare(withFrames(frames)).ok, 'a replay at the tick cap is accepted');
  ok(reasonOf(withFrames(frames + 1)) === 'replay_budget', 'one tick over the cap is replay_budget');
}

console.log('# judge');
{
  const context = contextWith();
  const same = { ok: true, hashes: fixtureReplay.hashes, score: 50, runEnd: 'time', ticks: 3600, cpuMs: 10 };
  const changedAt = index => fixtureReplay.hashes.map((hash, position) => position === index ? (hash ^ 1) >>> 0 : hash);
  ok(judge(context, same).ok && judge(context, same).value === 50, 'equal hashes give the replayed score');
  ok(judge(context, { ...same, hashes: changedAt(2) }).frame === 1800, 'the first different hash gives its frame');
  ok(judge(context, { ...same, hashes: fixtureReplay.hashes.slice(0, 4) }).frame === 3000, 'fewer hashes diverge at the first missing one');
  ok(judge(context, { ...same, runEnd: null }).reason === 'replay_diverged', 'a run that does not end is replay_diverged');
  for (const score of [0, -5, 1.5, NaN, undefined]) ok(judge(context, { ...same, score }).reason === 'replay_score', `a replayed score of ${score} is refused`);
  for (const reason of ['replay_budget', 'replay_error', 'replay_crash', 'replay_load', 'replay_shape', 'replay_dropped']) {
    ok(judge(context, { ok: false, reason, detail: 'x' }).reason === reason, `${reason} passes through`);
  }
}

console.log('# outcome and engine family');
{
  ok(outcomeOf({ ok: true, value: 5 }, 5) === 'replay-ok' && outcomeOf({ ok: true, value: 5 }, 6) === 'replay-score', 'the claimed score decides between ok and score');
  const outcomes = {
    replay_shape: 'replay-shape', header_mismatch: 'replay-shape', replay_missing: 'replay-missing', replay_toolong: 'replay-toolong',
    stale_build: 'replay-stale-build', replay_budget: 'replay-budget', replay_error: 'replay-error', replay_crash: 'replay-crash',
    replay_diverged: 'replay-diverged', replay_score: 'replay-score', replay_load: 'replay-skipped', replay_dropped: 'replay-skipped',
  };
  for (const [reason, outcome] of Object.entries(outcomes)) ok(outcomeOf({ ok: false, reason }, 1) === outcome, `${reason} counts as ${outcome}`);
  const agents = {
    'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36': 'chromium',
    'Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/140.0': 'firefox',
    'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15': 'webkit',
    'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/140.0 Mobile Safari/604.1': 'webkit',
    'Mozilla/5.0 (iPad) AppleWebKit/605.1.15 FxiOS/140.0 Mobile Safari/604.1': 'webkit',
    'curl/8.0': 'other',
  };
  for (const [agent, family] of Object.entries(agents)) ok(engineFamily(agent) === family, `${agent.slice(0, 60)} is ${family}`);
  ok(engineFamily(undefined) === 'other', 'no User-Agent is other');
}

console.log('# mode and set helpers');
{
  const readerFor = environmentMode => createReplayModeReader({ file: () => path.join(SERVER_DIR, 'missing-replay-mode'), environmentMode: () => environmentMode });
  ok(readerFor('sometimes')() === 'off' && readerFor(undefined)() === 'off', 'an unknown or missing environment mode is off');
  ok(sameSet(['a', 'b'], ['b', 'a']) && !sameSet(['a', 'a'], ['a', 'b']) && !sameSet(undefined, []), 'sameSet compares two sets of ids');
}

console.log('# real worker');
{
  const pool = createReplayPool();
  const judgeReplay = async replay => judge({ ...contextWith(), replay }, await pool.run(replay));
  const result = await pool.run(fixtureReplay);
  ok(result.ok && result.score === fixtureExpect.score, 'the worker replays the fixture');
  const complete = judge(contextWith(), { ...result, runEnd: 'time' });
  ok(complete.ok && complete.value === fixtureExpect.score, 'its hashes match the header');
  ok(judge(contextWith(), result).reason === 'replay_diverged', 'a stream that stops before the end of the run is replay_diverged');
  const forged = await judgeReplay({ ...fixtureReplay, hashes: fixtureReplay.hashes.map((hash, index) => index === 0 ? (hash ^ 1) >>> 0 : hash) });
  ok(forged.reason === 'replay_diverged' && forged.frame === 600, 'a forged first hash diverges at frame 600');
  const weapon = await judgeReplay(replayWithRecords([{ t: 5, kind: REPLAY_KIND.action, value: 63 }]));
  ok(!weapon.ok && weapon.reason === 'replay_error', 'a weapon code out of range is replay_error');
  const garbage = await judgeReplay({ ...fixtureReplay, inputs: 'AAAA' });
  ok(!garbage.ok && garbage.reason === 'replay_shape', 'inputs that do not unpack are replay_shape');
  pool.stop();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
