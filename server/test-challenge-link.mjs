import vm from 'node:vm';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const DAY_MS = 86400000;
const NOW_MS = Date.UTC(2026, 11, 4, 12);
const linkSource = readSource('challenges/challenge-link.js');
const shiftGlobalsSource = `${extractTopLevel(readSource('missions/shift.js'), 'SHIFT_JOBS')}\n${extractTopLevel(readSource('missions/job-score.js'), 'SHIFT_MINUTES')}`;
const survivalGlobalsSource = `${extractTopLevel(readSource('ui/ui-host.js'), 'makeSizedRoomCode')}\n${extractTopLevel(readSource('runs/survival-run.js'), 'survivalRunConfig')}`;

function loadCodec({ withChallengeDef, withRace = false }) {
  const context = vm.createContext({ TextEncoder, TextDecoder, btoa, atob, Uint8Array });
  vm.runInContext(readSource('core/import-validators.js'), context, { filename: 'core/import-validators.js' });
  vm.runInContext(readSource('core/storage-move.js'), context, { filename: 'core/storage-move.js' });
  vm.runInContext(shiftGlobalsSource, context, { filename: 'shift-globals.js' });
  vm.runInContext(survivalGlobalsSource, context, { filename: 'survival-globals.js' });
  if (withChallengeDef) vm.runInContext(readSource('challenges/challenge-def.js'), context, { filename: 'challenges/challenge-def.js' });
  vm.runInContext(linkSource, context, { filename: 'challenges/challenge-link.js' });
  if (withRace) for (const file of ['race/race-track.js', 'race/race-link.js']) vm.runInContext(readSource(file), context, { filename: file });
  const call = (name, ...args) => { context.__args = args; return vm.runInContext(`${name}(...__args)`, context); };
  return {
    encode: run => call('encodeChallengeLink', run),
    decode: (encoded, nowMs = NOW_MS) => JSON.parse(JSON.stringify(call('decodeChallengeLink', encoded, nowMs))),
    url: encoded => call('challengeLinkUrl', encoded),
    compare: (score, target) => call('compareWithTarget', score, target),
    register: (mode, spec) => call('registerChallengeLinkMode', mode, spec),
    hasMode: mode => vm.runInContext(`challengeLinkModes.has(${JSON.stringify(mode)})`, context),
  };
}

const codec = loadCodec({ withChallengeDef: true });
const b64url = text => Buffer.from(text, 'utf8').toString('base64url');
const encodeJson = value => b64url(JSON.stringify(value));
const shiftPayload = overrides => ({ v: 1, m: 'shift', j: 'pizza', r: 'K7XR2D', k: 1, s: 4320, p: 'Enrico', ...overrides });
const rejects = (encoded, reason, msg) => {
  const result = codec.decode(encoded);
  ok(result.ok === false && result.reason === reason, `${msg} rejected as ${reason} (got ${JSON.stringify(result)})`);
};

console.log('Encode');
const shiftRun = { mode: 'shift', job: 'pizza', roomCode: 'K7XR2D', violence: true, score: 4320, from: 'Enrico' };
const shiftLink = codec.encode(shiftRun);
ok(shiftLink === encodeJson(shiftPayload({})), 'shift run encodes to base64url of {"v":1,"m":"shift","j":"pizza","r":"K7XR2D","k":1,"s":4320,"p":"Enrico"}');
ok(/^[A-Za-z0-9_-]+$/.test(shiftLink) && shiftLink.length < 140, `shift link is short base64url (${shiftLink.length} chars)`);
ok(codec.encode({ ...shiftRun, violence: false, from: '  Enrico ' }) === encodeJson(shiftPayload({ k: 0 })), 'violence off encodes k:0 and the name is trimmed');
const dailyLink = codec.encode({ mode: 'daily', challengeId: 'daily:2026-12-04', score: 4320, from: 'Enrico' });
ok(dailyLink === encodeJson({ v: 1, m: 'daily', c: 'daily:2026-12-04', s: 4320, p: 'Enrico' }), 'daily run encodes to {"v":1,"m":"daily","c":...,"s","p"}');
ok(codec.encode({ ...shiftRun, mode: 'notAMode' }) === null, 'unregistered mode encodes to null');
const survivalLink = codec.encode({ mode: 'survival', roomCode: 'PK3X9Q', score: 252000, from: 'Enrico' });
ok(survivalLink === encodeJson({ v: 1, m: 'survival', s: 252000, p: 'Enrico' }), 'survival run encodes to {"v":1,"m":"survival","s","p"} only');
ok(codec.url('abc_-') === 'https://vibecity.schengatto.com/#ch=abc_-', 'challengeLinkUrl uses CANONICAL_ORIGIN, not the current origin');

console.log('Round-trips');
const shiftDecoded = codec.decode(shiftLink);
ok(shiftDecoded.ok === true && shiftDecoded.link.mode === 'shift' && shiftDecoded.link.practice === false, 'shift link decodes, ranked');
ok(JSON.stringify(shiftDecoded.link.runConfig) === JSON.stringify({ mode: 'shift', job: 'pizza', minutes: 5, roomCode: 'K7XR2D', mutators: [], target: { score: 4320, from: 'Enrico' } }),
  'shift runConfig = {mode, job, minutes: SHIFT_MINUTES, roomCode, mutators: [], target}');
ok(JSON.stringify(shiftDecoded.link.payload) === JSON.stringify(shiftPayload({})), 'decoded payload keeps the link fields');
ok(shiftDecoded.link.describe.titleKey === 'ch.what.shift' && shiftDecoded.link.describe.params.job === 'pizza'
  && shiftDecoded.link.describe.params.violence === true && shiftDecoded.link.describe.params.roomCode === 'K7XR2D', 'shift describe gives the card key and params');
ok(codec.decode(encodeJson(shiftPayload({ k: 0, s: 0 }))).link.describe.params.violence === false, 'violence off and score 0 decode');

const survivalDecoded = codec.decode(survivalLink);
const survivalConfig = survivalDecoded.link.runConfig;
ok(survivalDecoded.ok === true && survivalDecoded.link.mode === 'survival' && survivalDecoded.link.practice === false, 'survival link decodes, ranked');
ok(survivalConfig.mode === 'survival' && /^P[A-Z0-9]{5}$/.test(survivalConfig.roomCode) && JSON.stringify(survivalConfig.mutators) === '[]',
  `survival toRunConfig gives a fresh P city without mutators (${survivalConfig.roomCode})`);
ok(survivalConfig.target.score === 252000 && survivalConfig.target.from === 'Enrico', 'survival target is the ms survived from the s key');
ok(survivalDecoded.link.describe.titleKey === 'ch.what.survival', 'survival describe gives the card key');
rejects(encodeJson({ v: 1, m: 'survival', r: 'PK3X9Q', s: 252000, p: 'Enrico' }), 'keys', 'survival link with a room key');
rejects(encodeJson({ v: 1, m: 'survival', j: 'taxi', s: 252000, p: 'Enrico' }), 'keys', 'survival link with a job key');
rejects(encodeJson({ v: 1, m: 'survival', s: -1, p: 'Enrico' }), 'score', 'negative survival target');

const currentDaily = codec.decode(dailyLink);
ok(currentDaily.ok === true && currentDaily.link.practice === false, 'current daily link decodes as ranked');
ok(currentDaily.link.runConfig.mode === 'daily' && currentDaily.link.runConfig.challengeId === 'daily:2026-12-04'
  && currentDaily.link.runConfig.roomCode === '4WQSVF' && currentDaily.link.runConfig.job === 'pizza'
  && JSON.stringify(currentDaily.link.runConfig.mutators) === '["traffic2x"]' && currentDaily.link.runConfig.minutes === 5,
  'daily runConfig re-derives the rules with challengeById');
ok(currentDaily.link.runConfig.target.score === 4320 && currentDaily.link.runConfig.target.from === 'Enrico', 'daily runConfig carries the target');
ok(currentDaily.link.describe.titleKey === 'ch.what.daily' && currentDaily.link.describe.params.challengeId === 'daily:2026-12-04', 'daily describe gives the card key');
const pastDaily = codec.decode(encodeJson({ v: 1, m: 'daily', c: 'daily:2026-12-01', s: 10, p: 'Ann' }));
ok(pastDaily.ok === true && pastDaily.link.practice === true, 'past daily link decodes as practice');
const tomorrowDaily = codec.decode(encodeJson({ v: 1, m: 'daily', c: 'daily:2026-12-05', s: 10, p: 'Ann' }));
ok(tomorrowDaily.ok === true && tomorrowDaily.link.practice === true, 'daily starting within one day decodes as practice');
const currentWeekly = codec.decode(encodeJson({ v: 1, m: 'weekly', c: 'weekly:2026-W49', s: 900, p: 'Ann' }));
ok(currentWeekly.ok === true && currentWeekly.link.practice === false && currentWeekly.link.runConfig.minutes === 10
  && currentWeekly.link.runConfig.roomCode.startsWith('M'), 'current weekly link decodes as ranked with weekly rules');
ok(codec.decode(encodeJson({ v: 1, m: 'weekly', c: 'weekly:2026-W49', s: 900, p: 'Ann' }), NOW_MS + 7 * DAY_MS).link.practice === true, 'ended weekly link decodes as practice');
ok(codec.decode(encodeJson({ v: 1, m: 'weekly', c: 'weekly:2026-W49', s: 900, p: 'Ann' })).link.runConfig.mutators.length === 2, 'weekly carries two mutators');

console.log('Rejects: encoding');
rejects('A'.repeat(513), 'format', '513-char payload');
ok(codec.decode(b64url(JSON.stringify(shiftPayload({ p: 'Enrico' })).padEnd(380, ' '))).ok === true, 'payload of ~507 chars still decodes');
rejects(shiftLink + '=', 'format', '"=" padding');
rejects(shiftLink.slice(0, 10) + '+' + shiftLink.slice(10), 'format', '"+" char');
rejects(shiftLink.slice(0, 10) + '/' + shiftLink.slice(10), 'format', '"/" char');
rejects(shiftLink.slice(0, 10) + '%' + shiftLink.slice(10), 'format', '"%" char');
rejects('', 'format', 'empty payload');
ok(codec.decode(null).reason === 'format' && codec.decode(42).reason === 'format' && codec.decode(['a']).reason === 'format', 'non-string input rejected as format');
rejects(Buffer.from([0x7b, 0xff, 0xfe, 0x7d]).toString('base64url'), 'payload', 'invalid UTF-8');
rejects(b64url('not json'), 'payload', 'non-JSON');
rejects('A', 'payload', 'truncated base64');
rejects(encodeJson([1, 2]), 'payload', 'array');
rejects(encodeJson(null), 'payload', 'null');
rejects(encodeJson(42), 'payload', 'number');
rejects(encodeJson('shift'), 'payload', 'string');

console.log('Rejects: keys and version');
rejects(encodeJson(shiftPayload({ x: 1 })), 'keys', 'extra key');
const { k: _dropped, ...missingViolence } = shiftPayload({});
rejects(encodeJson(missingViolence), 'keys', 'missing key');
rejects(encodeJson({ v: 1, m: 'shift', j: 'pizza', r: 'K7XR2D', s: 4320, p: 'Enrico', c: 'daily:2026-12-04' }), 'keys', 'key of another mode');
rejects(b64url('{"v":1,"m":"shift","j":"pizza","r":"K7XR2D","k":1,"s":4320,"p":"Enrico","__proto__":{"polluted":1}}'), 'keys', '__proto__ key');
rejects(b64url('{"v":1,"m":"shift","j":"pizza","r":"K7XR2D","s":4320,"p":"Enrico","__proto__":1}'), 'keys', '__proto__ replacing a key');
rejects(encodeJson(shiftPayload({ constructor: 'x' })), 'keys', 'constructor key');
ok(vm.runInContext('({}).polluted', vm.createContext({})) === undefined, 'no prototype pollution');
rejects(encodeJson(shiftPayload({ v: 2 })), 'version', 'v: 2');
rejects(encodeJson(shiftPayload({ v: '1' })), 'version', 'v: "1"');
rejects(encodeJson(shiftPayload({ m: 'notAMode' })), 'mode', 'unknown mode');
rejects(encodeJson(shiftPayload({ m: '__proto__' })), 'mode', '__proto__ mode');
rejects(encodeJson(shiftPayload({ m: 'toString' })), 'mode', 'toString mode');
rejects(encodeJson(shiftPayload({ m: ['shift'] })), 'mode', 'array mode');
const { m: _droppedMode, ...missingMode } = shiftPayload({});
rejects(encodeJson(missingMode), 'mode', 'missing mode');

console.log('Rejects: score and name');
rejects(encodeJson(shiftPayload({ s: 1.5 })), 'score', 'float score');
rejects(encodeJson(shiftPayload({ s: -1 })), 'score', 'negative score');
rejects(encodeJson(shiftPayload({ s: 10000001 })), 'score', 'score above 10,000,000');
rejects(encodeJson(shiftPayload({ s: '4320' })), 'score', 'string score');
ok(codec.decode(encodeJson(shiftPayload({ s: 10000000 }))).ok === true, 'score 10,000,000 accepted');
rejects(encodeJson(shiftPayload({ p: '' })), 'name', 'empty name');
rejects(encodeJson(shiftPayload({ p: 'A'.repeat(15) })), 'name', '15-char name');
ok(codec.decode(encodeJson(shiftPayload({ p: 'A'.repeat(14) }))).ok === true, '14-char name accepted');
rejects(encodeJson(shiftPayload({ p: 'Eve‮x' })), 'name', 'name with U+202E');
rejects(encodeJson(shiftPayload({ p: 'Eve​x' })), 'name', 'name with U+200B');
rejects(encodeJson(shiftPayload({ p: 'Eve⁦x' })), 'name', 'name with U+2066');
rejects(encodeJson(shiftPayload({ p: 'Eve\nx' })), 'name', 'name with \\n');
rejects(encodeJson(shiftPayload({ p: 'Eve\u0000' })), 'name', 'name with NUL');
rejects(b64url('{"v":1,"m":"shift","j":"pizza","r":"K7XR2D","k":1,"s":4320,"p":"Eve\\ud800"}'), 'name', 'name with a lone surrogate');
rejects(encodeJson(shiftPayload({ p: ' Eve' })), 'name', 'untrimmed name');
rejects(encodeJson(shiftPayload({ p: '   ' })), 'name', 'blank name');
rejects(encodeJson(shiftPayload({ p: 7 })), 'name', 'numeric name');
ok(codec.decode(encodeJson(shiftPayload({ p: '<img src=x>' }))).link.runConfig.target.from === '<img src=x>', 'markup in a name stays plain text for textContent rendering');

console.log('Rejects: shift rules');
rejects(encodeJson(shiftPayload({ j: 'tank' })), 'job', 'bad job');
rejects(encodeJson(shiftPayload({ j: ['pizza'] })), 'job', 'array job');
rejects(encodeJson(shiftPayload({ r: 'k7xr2d' })), 'room', 'lowercase room code');
rejects(encodeJson(shiftPayload({ r: 'ABCDEFGHJKMNP' })), 'room', '13-char room code');
rejects(encodeJson(shiftPayload({ r: 'ABC' })), 'room', '3-char room code');
rejects(encodeJson(shiftPayload({ r: ['K7XR2D'] })), 'room', 'array room code');
ok(codec.decode(encodeJson(shiftPayload({ r: 'PSHIFT' }))).ok === true, 'PSHIFT room code accepted');
rejects(encodeJson(shiftPayload({ k: 2 })), 'violence', 'k: 2');
rejects(encodeJson(shiftPayload({ k: true })), 'violence', 'k: true');

console.log('Rejects: challenge ids');
const dailyPayload = c => encodeJson({ v: 1, m: 'daily', c, s: 1, p: 'Ann' });
rejects(dailyPayload('daily:2026-13-01'), 'challenge', 'malformed daily id');
rejects(dailyPayload('daily:2026-12-4'), 'challenge', 'unpadded daily id');
rejects(dailyPayload('weekly:2026-W49'), 'challenge', 'weekly id in a daily link');
rejects(dailyPayload('daily:2026-11-30'), 'challenge', 'daily before the epoch');
rejects(dailyPayload('daily:2026-12-06'), 'challenge', 'future daily (more than one day ahead)');
rejects(dailyPayload(20261204), 'challenge', 'numeric challenge id');
rejects(encodeJson({ v: 1, m: 'weekly', c: 'weekly:2026-W51', s: 1, p: 'Ann' }), 'challenge', 'future weekly');
rejects(encodeJson({ v: 1, m: 'weekly', c: 'weekly:2026-W54', s: 1, p: 'Ann' }), 'challenge', 'week 54');
ok(codec.decode(encodeJson({ v: 1, m: 'weekly', c: 'weekly:2026-W49', s: 1, p: 'Ann' }), Number.NaN).ok === false, 'NaN clock rejects');

console.log('Fuzz');
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=+/%';
let seed = 12345;
const random = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
let threw = 0, accepted = 0;
for (let i = 0; i < 2000; i++) {
  let input = '';
  if (i % 2) {
    const length = Math.floor(random() * 600);
    for (let c = 0; c < length; c++) input += alphabet[Math.floor(random() * alphabet.length)];
  } else {
    const chars = shiftLink.split('');
    const flips = 1 + Math.floor(random() * 4);
    for (let f = 0; f < flips; f++) chars[Math.floor(random() * chars.length)] = alphabet[Math.floor(random() * 64)];
    input = chars.join('');
  }
  try {
    const result = codec.decode(input);
    if (typeof result.ok !== 'boolean') threw++;
    if (result.ok) accepted++;
  } catch { threw++; }
}
ok(threw === 0, `2,000 random and mutated payloads never throw (accepted ${accepted})`);

console.log('Registry');
let duplicateError = null;
try { codec.register('shift', { keys: ['j'], validate: () => true, toRunConfig: () => ({}), describe: () => ({}) }); } catch (error) { duplicateError = error; }
ok(/already registered: shift$/.test(duplicateError?.message), 'duplicate registration throws naming the mode');
let unknownKeyError = null;
try { codec.register('notAMode', { keys: ['w'], validate: () => true, toRunConfig: () => ({}), describe: () => ({}) }); } catch (error) { unknownKeyError = error; }
ok(/run field: w$/.test(unknownKeyError?.message) && !codec.hasMode('notAMode'), 'registration with a key that has no run field throws naming the key');
codec.register('throwing', { keys: ['j'], validate: () => { throw new Error('boom'); }, toRunConfig: () => ({}), describe: () => ({}) });
ok(codec.decode(encodeJson({ v: 1, m: 'throwing', j: 'x', s: 1, p: 'Ann' })).ok === false, 'a throwing mode validator still yields {ok:false}');
const withoutDef = loadCodec({ withChallengeDef: false });
ok(withoutDef.hasMode('shift') && !withoutDef.hasMode('daily') && !withoutDef.hasMode('weekly'), 'without challenge-def.js only shift is registered');
ok(withoutDef.decode(dailyLink).reason === 'mode', 'without challenge-def.js a daily link is rejected');
ok(codec.hasMode('daily') && codec.hasMode('weekly'), 'with challenge-def.js daily and weekly are registered');

console.log('Race links');
const raceCodec = loadCodec({ withChallengeDef: true, withRace: true });
const raceRun = { mode: 'race', roomCode: 'GRNG72', score: 83456, from: 'Enrico' };
const raceLink = raceCodec.encode(raceRun);
ok(raceLink === encodeJson({ v: 1, m: 'race', r: 'GRNG72', s: 83456, p: 'Enrico' }), 'race run encodes to {"v":1,"m":"race","r":...,"s":ms,"p"}');
const raceDecoded = raceCodec.decode(raceLink);
ok(raceDecoded.ok === true && raceDecoded.link.mode === 'race', 'race link round-trips');
ok(JSON.stringify(raceDecoded.link.runConfig) === JSON.stringify({ mode: 'race', roomCode: 'GRNG72', race: 2, ghost: 'pb', mutators: [], target: { score: 83456, from: 'Enrico' } }),
  `race link runs the catalogue race of the code with the personal ghosts (${JSON.stringify(raceDecoded.link.runConfig)})`);
ok(raceDecoded.link.practice === false, 'a race link is never practice');
ok(raceDecoded.link.describe.titleKey === 'ch.what.race' && JSON.stringify(raceDecoded.link.describe.params) === JSON.stringify({ race: 2, roomCode: 'GRNG72', time: 'night' }), 'race describe names the track and its time of day');
ok(raceCodec.decode(encodeJson({ v: 1, m: 'race', r: 'MBRDG9', s: 1, p: 'Ann' })).link.runConfig.race === 3, 'the last catalogue code maps to race 3');
const raceRejects = (payload, reason, msg) => {
  const result = raceCodec.decode(encodeJson(payload));
  ok(result.ok === false && result.reason === reason, `${msg} rejected as ${reason} (got ${JSON.stringify(result)})`);
};
raceRejects({ v: 1, m: 'race', r: 'K7XR2D', s: 83456, p: 'Enrico' }, 'race', 'race link with a code outside the catalogue');
raceRejects({ v: 1, m: 'race', r: 7, s: 83456, p: 'Enrico' }, 'race', 'race link with a numeric code');
raceRejects({ v: 1, m: 'race', r: 'GRNG72', j: 'taxi', s: 83456, p: 'Enrico' }, 'keys', 'race link with a job key');
raceRejects({ v: 1, m: 'race', s: 83456, p: 'Enrico' }, 'keys', 'race link without a code');
ok(codec.decode(raceLink).reason === 'mode', 'without race-link.js a race link is rejected');

console.log('compareWithTarget');
ok(codec.compare(4321, { score: 4320 }) === 'beaten', 'higher score beats the target');
ok(codec.compare(4320, { score: 4320 }) === 'tie', 'equal score is a tie');
ok(codec.compare(4319, { score: 4320 }) === 'notBeaten', 'lower score does not beat the target');

console.log('Source guards');
ok(!/\b(document|window|innerHTML|localStorage|location)\b/.test(linkSource), 'challenge-link.js touches no DOM or browser state');
ok(!/^\s*\/\/|\/\*/m.test(linkSource), 'challenge-link.js has no code comments');
const html = readSource('../index.html');
const scriptIndex = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptIndex('challenges/challenge-link.js') > scriptIndex('missions/shift.js') && scriptIndex('missions/shift.js') > scriptIndex('challenges/challenge-def.js')
  && scriptIndex('challenges/challenge-link.js') > scriptIndex('core/storage-move.js') && scriptIndex('challenges/challenge-link.js') < scriptIndex('ui/ui-hud.js'),
  'index.html loads challenge-link.js after storage-move.js, challenge-def.js and shift.js, before ui-*.js');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
