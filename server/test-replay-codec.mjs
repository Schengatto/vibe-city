import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadPureScript, PURE_FILES } = require('./pure-scripts.js');

const browserContext = vm.createContext({ Blob, Response, CompressionStream });
for (const file of ['race/replay-codec.js', 'race/replay-pack.js']) vm.runInContext(fs.readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8'), browserContext, { filename: file });
const browserPackReplay = vm.runInContext('packReplay', browserContext);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const codec = loadPureScript('race/replay-codec.js', ['REPLAY_KIND', 'SIM_ACTION', 'isSimActionCode', 'encodeInputs', 'decodeInputs']);
const pack = loadPureScript('race/replay-pack.js', ['REPLAY_INPUTS_MAX_CHARS', 'REPLAY_INFLATED_MAX_BYTES', 'REPLAY_HASH_EVERY', 'packReplay', 'unpackReplay', 'replayBytesToBase64Url', 'replayBase64UrlToBytes']);
const { REPLAY_KIND, SIM_ACTION, encodeInputs, decodeInputs } = codec;
const inflateRaw = (bytes, maxOutputLength) => zlib.inflateRawSync(bytes, { maxOutputLength });
const toBase64Url = bytes => Buffer.from(bytes).toString('base64url');

function seededRandom(seed) {
  let state = seed;
  return () => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) / 16777216; };
}

const sampleRecords = [
  { t: 0, kind: REPLAY_KIND.dirs, value: 9 },
  { t: 0, kind: REPLAY_KIND.fire, value: 3 },
  { t: 0, kind: REPLAY_KIND.aim, value: -804 },
  { t: 1, kind: REPLAY_KIND.fire, value: 1 },
  { t: 1, kind: REPLAY_KIND.aim, value: 804 },
  { t: 1, kind: REPLAY_KIND.action, value: SIM_ACTION.car },
  { t: 1, kind: REPLAY_KIND.action, value: SIM_ACTION.car },
  { t: 200, kind: REPLAY_KIND.drive, value: [1, -402] },
  { t: 200, kind: REPLAY_KIND.action, value: SIM_ACTION.weapon0 + 6 },
  { t: 70000, kind: REPLAY_KIND.view, value: [1920, 1080] },
  { t: 70000, kind: REPLAY_KIND.touch, value: 1 },
  { t: 3000000, kind: REPLAY_KIND.drive, value: [0, 0] },
];

console.log('1) input stream round trip');
const encoded = encodeInputs(sampleRecords);
const decoded = decodeInputs(encoded);
ok(decoded.ok && same(decoded.records, sampleRecords), 'every record kind survives encode and decode, in order');
ok(encoded[0] === 0 && encoded[1] === REPLAY_KIND.dirs && encoded[2] === 9, 'a record is varint dt, u8 kind, payload');
ok(encodeInputs([]).length === 0 && same(decodeInputs(new Uint8Array(0)), { ok: true, records: [] }), 'an empty stream round trips');
ok(encodeInputs([{ t: 5, kind: REPLAY_KIND.aim, value: 10 }, { t: 6, kind: REPLAY_KIND.aim, value: 9 }]).length === 6, 'aim is a zigzag delta: small turns take one byte');
ok(codec.isSimActionCode(1) && codec.isSimActionCode(3) && codec.isSimActionCode(4) && codec.isSimActionCode(10) && codec.isSimActionCode(63), 'enter, horn, jobs, oil and weapons are action codes');
ok(!codec.isSimActionCode(0) && !codec.isSimActionCode(5) && !codec.isSimActionCode(9) && !codec.isSimActionCode(64), 'gaps and out-of-range codes are not actions');

console.log('2) malformed streams are rejected');
const rejects = (bytes, msg) => ok(same(decodeInputs(Uint8Array.from(bytes)), { ok: false, reason: 'replay_shape' }), msg);
rejects([0, 8, 0], 'unknown kind');
rejects([0, 0, 0], 'kind zero');
rejects([0x80, 0x80, 0x80, 0x80, 0x80, 0x01, 1, 0], 'varint longer than five bytes');
rejects([0xff, 0xff, 0xff, 0xff, 0x7f, 1, 0], 'varint above uint32');
rejects([0x80], 'truncated varint');
rejects([0], 'record without kind');
rejects([0, REPLAY_KIND.dirs], 'record without payload');
rejects([0, REPLAY_KIND.dirs, 16], 'dirs above four bits');
rejects([0, REPLAY_KIND.fire, 4], 'fire above two bits');
rejects([0, REPLAY_KIND.touch, 2], 'touch not 0 or 1');
rejects([0, REPLAY_KIND.action, 5], 'unknown action code');
rejects([0, REPLAY_KIND.action, 64], 'weapon action out of range');
rejects([0, REPLAY_KIND.aim, 0xcc, 0x0c], 'aim past pi');
rejects([0, REPLAY_KIND.drive, 2, 0], 'drive active not 0 or 1');
rejects([0, REPLAY_KIND.drive, 1], 'drive without angle');
rejects([0, REPLAY_KIND.view, 0, 10], 'view of zero width');
rejects([0, REPLAY_KIND.view, 0x81, 0x80, 0x01, 10], 'view wider than the cap');
rejects([0, REPLAY_KIND.view, 10], 'view without height');

console.log('3) base64url');
const random = seededRandom(7);
const lengthsMatch = [0, 1, 2, 3, 4, 5, 31, 64, 257].every(length => {
  const bytes = Uint8Array.from({ length }, () => Math.floor(random() * 256));
  const text = pack.replayBytesToBase64Url(bytes);
  return text === toBase64Url(bytes) && same([...pack.replayBase64UrlToBytes(text)], [...bytes]);
});
ok(lengthsMatch, 'base64url matches Buffer for every tail length and decodes back');
ok(pack.replayBase64UrlToBytes('ab+c') === null && pack.replayBase64UrlToBytes('ab=c') === null && pack.replayBase64UrlToBytes('abcde') === null, 'invalid characters and impossible lengths are refused');

console.log('4) pack and unpack');
const boot = { roomCode: 'PSHIFT', peace: false, minutes: 5, mutators: [], mode: 'shift', job: 'taxi', view: [800, 600], touch: false };
const frames = 1201;
const hashes = [1, 4294967295, 77];
const packed = await browserPackReplay({ build: 'b42', frames, boot, records: sampleRecords.filter(record => record.t < frames), hashes });
ok(packed && packed.v === 1 && packed.build === 'b42' && packed.frames === frames && same(packed.boot, boot) && same(packed.hashes, hashes), 'packReplay carries the header and the hashes');
ok(/^[A-Za-z0-9_-]+$/.test(packed.inputs), 'inputs are base64url text');
ok(same([...zlib.inflateRawSync(Buffer.from(packed.inputs, 'base64url'))], [...encodeInputs(sampleRecords.slice(0, 9))]), 'inputs are deflate-raw of the binary stream');
const unpacked = pack.unpackReplay(JSON.parse(JSON.stringify(packed)), { inflateRaw });
ok(unpacked.ok && same(unpacked.records, sampleRecords.slice(0, 9)) && same(unpacked.hashes, hashes), 'unpackReplay gives back the records and the hashes');
ok(same(unpacked.header, { v: 1, build: 'b42', frames, boot }), 'unpackReplay gives back the header');

console.log('5) caps');
const noisyRecords = Array.from({ length: 100000 }, (_, index) => ({ t: index * 2 + Math.floor(random() * 2), kind: REPLAY_KIND.aim, value: Math.floor(random() * 1600) - 800 }));
const tooLong = await browserPackReplay({ build: 'b', frames: 648000, boot, records: noisyRecords, hashes: [] });
ok(tooLong === null, `a stream over ${pack.REPLAY_INPUTS_MAX_CHARS} characters packs to null`);
let deflateCalls = 0;
const hugeRecords = Array.from({ length: 200000 }, (_, index) => ({ t: index, kind: REPLAY_KIND.dirs, value: index % 16 }));
const tooBig = await browserPackReplay({ build: 'b', frames: 200001, boot, records: hugeRecords, hashes: [] }, { deflateRaw: bytes => { deflateCalls++; return bytes; } });
ok(tooBig === null && deflateCalls === 0, `a binary stream over ${pack.REPLAY_INFLATED_MAX_BYTES} bytes packs to null before compressing`);

const validReplay = overrides => Object.assign(JSON.parse(JSON.stringify(packed)), overrides);
const refusal = (replay, options = { inflateRaw }) => { const result = pack.unpackReplay(replay, options); return result.ok ? 'ok' : `${result.reason}:${result.detail}`; };
ok(refusal(null) === 'replay_shape:not_object' && refusal([]) === 'replay_shape:not_object' && refusal('x') === 'replay_shape:not_object', 'non-objects are refused');
ok(refusal(validReplay({ v: 2 })) === 'replay_shape:version', 'unknown version is refused');
ok(refusal(validReplay({ build: 7 })) === 'replay_shape:build' && refusal(validReplay({ build: 'x'.repeat(65) })) === 'replay_shape:build', 'bad build is refused');
ok(['0', 0, -1, 1.5, 648001].every(value => refusal(validReplay({ frames: value })) === 'replay_shape:frames'), 'frames must be a positive integer under the cap');
ok(refusal(validReplay({ boot: null })) === 'replay_shape:boot' && refusal(validReplay({ boot: [] })) === 'replay_shape:boot', 'boot must be an object');
ok(refusal(validReplay({ inputs: 5 })) === 'replay_shape:inputs' && refusal(validReplay({ inputs: 'A'.repeat(262145) })) === 'replay_shape:inputs', 'inputs must be text within 262144 characters');
ok(refusal(validReplay({ hashes: [1, 2] })) === 'replay_shape:hashes', `hash count must be ceil(frames / ${pack.REPLAY_HASH_EVERY})`);
ok(refusal(validReplay({ hashes: [1, 2, -1] })) === 'replay_shape:hashes' && refusal(validReplay({ hashes: [1, 2, 2 ** 32] })) === 'replay_shape:hashes' && refusal(validReplay({ hashes: [1, 2, '3'] })) === 'replay_shape:hashes', 'hashes must be uint32 numbers');
ok(refusal(validReplay({ inputs: 'ab+c' })) === 'replay_shape:inputs_encoding', 'non-base64url inputs are refused');
ok(refusal(validReplay({ inputs: 'AAAA' })) === 'replay_shape:inputs_inflate', 'inputs that do not inflate are refused');
ok(refusal(packed, {}) === 'replay_shape:inputs_inflate', 'a missing inflater refuses instead of throwing');
const bomb = toBase64Url(zlib.deflateRawSync(Buffer.alloc(pack.REPLAY_INFLATED_MAX_BYTES + 1)));
ok(bomb.length < 1000 && refusal(validReplay({ inputs: bomb })) === 'replay_shape:inputs_inflate', 'a deflate bomb over 512 KB is refused');
ok(refusal(validReplay({ inputs: toBase64Url(zlib.deflateRawSync(Buffer.from([0, 9]))) })) === 'replay_shape:inputs_stream', 'a bad record stream is refused');
const pastFrames = toBase64Url(zlib.deflateRawSync(Buffer.from(encodeInputs([{ t: frames, kind: REPLAY_KIND.dirs, value: 1 }]))));
ok(refusal(validReplay({ inputs: pastFrames })) === 'replay_shape:inputs_past_frames', 'a record at or past the last frame is refused');
const lastFrame = toBase64Url(zlib.deflateRawSync(Buffer.from(encodeInputs([{ t: frames - 1, kind: REPLAY_KIND.dirs, value: 1 }]))));
ok(refusal(validReplay({ inputs: lastFrame })) === 'ok', 'a record on the last frame is accepted');

ok(pack.REPLAY_INPUTS_MAX_CHARS === 262144, 'the inputs cap is 262144 characters');
console.log('6) shared with the server');
ok(PURE_FILES.includes('race/replay-codec.js') && PURE_FILES.includes('race/replay-pack.js'), 'both replay files are PURE_FILES');

console.log('7) job lists and view limits');
const clientShiftJobs = JSON.parse(/const SHIFT_JOBS = (\[[^\]]*\]);/.exec(fs.readFileSync(new URL('../js/missions/shift.js', import.meta.url), 'utf8').replace(/'/g, '"'))[1]);
const { SHIFT_JOBS: serverShiftJobs } = require('./shift-jobs.js');
const { replayBootError, REPLAY_VIEW_MIN, REPLAY_VIEW_MAX } = require('./replay-boot.js');
const { SHIFT_MINUTES, SHIFT_RULES_VERSION } = loadPureScript('missions/job-score.js', ['SHIFT_MINUTES', 'SHIFT_RULES_VERSION']);
const { CHALLENGE_KINDS } = loadPureScript('challenges/challenge-def.js', ['CHALLENGE_KINDS']);
const truckerBoot = overrides => ({ roomCode: 'ROOM1', peace: false, minutes: SHIFT_MINUTES, police: true, mutators: [], mode: 'shift', job: 'trucker', challengeId: null, rules: SHIFT_RULES_VERSION, view: [1280, 720], touch: 0, ...overrides });
ok(same(serverShiftJobs, clientShiftJobs), 'the server SHIFT_JOBS equals the list of js/missions/shift.js');
ok(replayBootError(truckerBoot({})) === null, 'a trucker boot is accepted for shift');
ok(replayBootError(truckerBoot({ mode: 'daily', minutes: CHALLENGE_KINDS.daily.minutes, challengeId: 'daily:2026-12-24' })) === 'job', 'a trucker boot is refused for daily');
ok(REPLAY_VIEW_MIN === 64 && REPLAY_VIEW_MAX === 8192, 'the view limits are exported');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
