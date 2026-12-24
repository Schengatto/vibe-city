import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import { bootWith } from './replay-test-kit.mjs';

const require = createRequire(import.meta.url);
const { replayRun } = require('./replay-runtime.js');
const { loadPureScript } = require('./pure-scripts.js');
const { MUTATOR_IDS } = loadPureScript('runs/mutators.js', ['MUTATOR_IDS']);
const { encodeInputs, decodeInputs, REPLAY_KIND, replayBytesToBase64Url, REPLAY_INFLATED_MAX_BYTES } =
  loadPureScript('race/replay-pack.js', ['encodeInputs', 'decodeInputs', 'REPLAY_KIND', 'replayBytesToBase64Url', 'REPLAY_INFLATED_MAX_BYTES']);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const startedAt = performance.now();

const DAILY_FRAMES = 18000, WEEKLY_FRAMES = 36000, MUTATOR_FRAMES = 1200;
const NO_BUDGET = { budgetMs: Infinity };
const header = (boot, frames) => ({ v: 1, build: 'full-length-test', frames, boot });
const dailyBoot = bootWith({ mode: 'daily', challengeId: 'daily:2026-12-03', mutators: ['night'] });
const weeklyBoot = bootWith({ mode: 'weekly', challengeId: 'weekly:2026-W49', minutes: 10, mutators: ['night'] });

console.log('1) a complete daily and a complete weekly run replay to their end');
const dailyRun = replayRun(header(dailyBoot, DAILY_FRAMES), [], NO_BUDGET);
ok(dailyRun.ok && dailyRun.runEnd === 'time' && dailyRun.ticks === DAILY_FRAMES && dailyRun.hashes.length === 30, `daily: ${DAILY_FRAMES} ticks, 30 hashes, run end time (${JSON.stringify({ ok: dailyRun.ok, reason: dailyRun.reason, detail: dailyRun.detail })})`);
const weeklyRun = replayRun(header(weeklyBoot, WEEKLY_FRAMES), [], NO_BUDGET);
ok(weeklyRun.ok && weeklyRun.runEnd === 'time' && weeklyRun.ticks === WEEKLY_FRAMES && weeklyRun.hashes.length === 60, `weekly: ${WEEKLY_FRAMES} ticks, 60 hashes, run end time (${JSON.stringify({ ok: weeklyRun.ok, reason: weeklyRun.reason, detail: weeklyRun.detail })})`);

console.log('2) every mutator runs twice with the same hashes');
ok(MUTATOR_IDS.length > 0, `MUTATOR_IDS lists ${MUTATOR_IDS.length} mutators`);
for (const mutator of MUTATOR_IDS) {
  const mutatorHeader = header(bootWith({ mutators: [mutator] }), MUTATOR_FRAMES);
  const first = replayRun(mutatorHeader, [], NO_BUDGET), second = replayRun(mutatorHeader, [], NO_BUDGET);
  ok(first.ok && second.ok && first.hashes.length === 2 && same(first.hashes, second.hashes), `${mutator}: ${MUTATOR_FRAMES} ticks, ok, same 2 hashes twice`);
}

console.log('3) the largest weekly input streams stay under the inflated limit');
const ANGLE_LIMIT = 805, ANGLE_SWING = 500, ANGLE_PERIOD_TICKS = 200, JITTER_RANGE = 129, JITTER_CENTER = 64;
let randomState = 20261224;
const nextJitter = () => {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return ((randomState >>> 16) % JITTER_RANGE) - JITTER_CENTER;
};
const jitteredAngle = (tick, previous) => {
  const angle = Math.round(ANGLE_SWING * Math.sin(tick / ANGLE_PERIOD_TICKS)) + nextJitter();
  const different = angle === previous ? angle + 1 : angle;
  return Math.max(-ANGLE_LIMIT, Math.min(ANGLE_LIMIT, different));
};
function changingStream({ aim, drive }) {
  const records = [];
  let previousAim = 0, previousDrive = 0;
  for (let tick = 0; tick < WEEKLY_FRAMES; tick++) {
    if (aim) { previousAim = jitteredAngle(tick, previousAim); records.push({ t: tick, kind: REPLAY_KIND.aim, value: previousAim }); }
    if (drive) { previousDrive = jitteredAngle(tick, previousDrive); records.push({ t: tick, kind: REPLAY_KIND.drive, value: [1, previousDrive] }); }
  }
  return records;
}
const STREAMS = [['mouse aim every tick', { aim: true, drive: false }], ['touch drive every tick', { aim: false, drive: true }], ['mouse aim and touch drive every tick', { aim: true, drive: true }]];
const sizes = [];
for (const [label, shape] of STREAMS) {
  const records = changingStream(shape);
  const inflated = encodeInputs(records);
  const packed = replayBytesToBase64Url(zlib.deflateRawSync(inflated));
  const decoded = decodeInputs(zlib.inflateRawSync(zlib.deflateRawSync(inflated)));
  sizes.push({ label, packedChars: packed.length, inflatedBytes: inflated.length });
  console.log(`  ${label}: ${records.length} records, ${packed.length} packed characters, ${inflated.length} inflated bytes`);
  ok(inflated.length < REPLAY_INFLATED_MAX_BYTES, `${label}: inflated size under ${REPLAY_INFLATED_MAX_BYTES} bytes`);
  ok(decoded.ok && decoded.records.length === records.length, `${label}: decoding gives the same ${records.length} records`);
}
const largest = sizes.reduce((best, size) => (size.packedChars > best.packedChars ? size : best));
console.log(`  largest: ${largest.label}, ${largest.packedChars} packed characters, ${largest.inflatedBytes} inflated bytes`);
const { REPLAY_INPUTS_MAX_CHARS } = loadPureScript('race/replay-pack.js', ['REPLAY_INPUTS_MAX_CHARS']);
ok(largest.packedChars <= REPLAY_INPUTS_MAX_CHARS * 0.8, `the largest packed weekly stream (${largest.packedChars}) is within 80% of the ${REPLAY_INPUTS_MAX_CHARS} cap`);

console.log(`\n${pass} passed, ${fail} failed (${((performance.now() - startedAt) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
