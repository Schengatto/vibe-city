import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext({ TextEncoder, TextDecoder, URLSearchParams, btoa, atob, Uint8Array, JSON, Object, Array, String, Math });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'race/race-track.js'), 'utf8'), context, { filename: 'race/race-track.js' });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'missions/career-record.js'), 'utf8'), context, { filename: 'missions/career-record.js' });
for (const careerFile of ['missions/career-rewards.js', 'missions/career-goals-pool.js', 'missions/career-goals.js', 'missions/career-streak.js']) vm.runInContext(fs.readFileSync(path.join(JS_DIR, careerFile), 'utf8'), context, { filename: careerFile });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core/import-validators.js'), 'utf8'), context, { filename: 'core/import-validators.js' });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core/storage-move.js'), 'utf8'), context, { filename: 'core/storage-move.js' });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'challenges/challenge-def.js'), 'utf8'), context, { filename: 'challenges/challenge-def.js' });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'challenges/challenge-results.js'), 'utf8'), context, { filename: 'challenges/challenge-results.js' });
const run = source => vm.runInContext(source, context);
const migrateStoragePrefix = storage => { context.__s = storage; return run('migrateStoragePrefix(__s)'); };
const encodeStorageExport = storage => { context.__s = storage; return run('encodeStorageExport(__s)'); };
const decodeStorageImport = encoded => { context.__e = encoded; return run('decodeStorageImport(__e)'); };
const importStorage = (storage, entries) => { context.__s = storage; context.__e = entries; return run('importStorage(__s, __e)'); };
const legacyHostRedirectUrl = (locationLike, storage) => { context.__l = locationLike; context.__s = storage; return run('legacyHostRedirectUrl(__l, __s)'); };
const bootStorageMove = (storage, locationLike, historyLike) => { context.__s = storage; context.__l = locationLike; context.__h = historyLike; run('bootStorageMove(__s, __l, __h)'); };

const b64url = text => Buffer.from(text, 'utf8').toString('base64url');
const makeStorage = entries => {
  const map = new Map(Object.entries(entries));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    key: index => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
};
const makeThrowingStorage = () => {
  const boom = () => { throw new Error('storage blocked'); };
  return { getItem: boom, setItem: boom, removeItem: boom, key: boom, get length() { return boom(); } };
};
const makeLocation = (hostname, search, hash) => {
  const location = { hostname, search, hash, pathname: '/', replaced: null, replace(url) { location.replaced = url; } };
  return location;
};
const makeHistory = () => {
  const history = { calls: [], replaceState(...args) { history.calls.push(args); } };
  return history;
};

console.log('prefix migration');
let s = makeStorage({ 'libreCity.lang': '"en"', 'libreCity.save': '{"v":3}', 'other': '1' });
ok(migrateStoragePrefix(s) === 2 && s.getItem('vibeCity.lang') === '"en"' && s.getItem('vibeCity.save') === '{"v":3}' && s.getItem('libreCity.lang') === null && s.getItem('other') === '1', 'moves libreCity.* to vibeCity.*');
s = makeStorage({ 'libreCity.lang': '"it"', 'vibeCity.lang': '"en"' });
migrateStoragePrefix(s);
ok(s.getItem('vibeCity.lang') === '"en"' && s.getItem('libreCity.lang') === null, 'existing vibeCity key wins, legacy key removed');

console.log('export and import');
s = makeStorage({ 'vibeCity.lang': '"en"', 'vibeCity.save': '{"v":3,"code":"ABCD","name":"Zoë"}', 'other': '1' });
const encoded = encodeStorageExport(s);
ok(/^[A-Za-z0-9_-]+$/.test(encoded), 'export is base64url');
ok(JSON.stringify(decodeStorageImport(encoded)) === JSON.stringify({ 'vibeCity.lang': '"en"', 'vibeCity.save': '{"v":3,"code":"ABCD","name":"Zoë"}' }), 'round trip keeps only vibeCity keys, unicode intact');
ok(encodeStorageExport(makeStorage({})) === '', 'empty export when no keys');

console.log('hostile input');
ok(decodeStorageImport('%%%') === null, 'bad base64 rejected');
ok(decodeStorageImport(b64url('not json')) === null, 'non-JSON payload rejected');
ok(JSON.stringify(decodeStorageImport(b64url(JSON.stringify({ token: '"x"', 'vibeCity.a': 'not json', 'vibeCity.b': 5, 'vibeCity.minutes': '5' })))) === '{"vibeCity.minutes":"5"}', 'foreign keys, non-JSON and non-string values dropped');

console.log('import whitelist');
const decodeEntries = entries => decodeStorageImport(b64url(JSON.stringify(entries)));
const validScore = { name: 'ANNA', score: 120, min: 5, date: 1700000000000 };
ok(decodeEntries({ 'vibeCity.scores': 'null' })['vibeCity.scores'] === undefined, 'scores null dropped');
ok(decodeEntries({ 'vibeCity.scores': '{}' })['vibeCity.scores'] === undefined, 'scores object dropped');
ok(decodeEntries({ 'vibeCity.scores': '[null]' })['vibeCity.scores'] === undefined, 'scores with null entry dropped');
ok(decodeEntries({ 'vibeCity.scores': JSON.stringify([{ name: 'A', score: 'x' }]) })['vibeCity.scores'] === undefined, 'scores with non-numeric score dropped');
ok(decodeEntries({ 'vibeCity.scores': JSON.stringify(Array(11).fill(validScore)) })['vibeCity.scores'] === undefined, 'scores over 10 entries dropped');
ok(decodeEntries({ 'vibeCity.name': JSON.stringify('x'.repeat(15)) })['vibeCity.name'] === undefined, 'oversized name dropped');
ok(decodeEntries({ 'vibeCity.name': '""' })['vibeCity.name'] === undefined, 'empty name dropped');
ok(decodeEntries({ 'vibeCity.lang': '"fr"' })['vibeCity.lang'] === undefined, 'unknown language dropped');
ok(decodeEntries({ 'vibeCity.minutes': '"5"' })['vibeCity.minutes'] === undefined, 'non-numeric minutes dropped');
ok(decodeEntries({ 'vibeCity.audio': '1' })['vibeCity.audio'] === undefined, 'non-boolean audio dropped');
ok(decodeEntries({ 'vibeCity.save': '[1]' })['vibeCity.save'] === undefined && decodeEntries({ 'vibeCity.save': 'null' })['vibeCity.save'] === undefined, 'save must be a plain object');
const intents = decodeEntries({ 'vibeCity.hostIntent': '{"code":"X"}', 'vibeCity.spIntent': '{"code":"X"}', 'vibeCity.loadIntent': '{}', 'vibeCity.joinIntent': '{}' });
ok(Object.keys(intents).length === 0, 'one-shot intent keys dropped');
ok(Object.keys(decodeStorageImport(b64url('{"__proto__":"{}","constructor":"{}","vibeCity.name":"\\"Zed\\""}'))).join() === 'vibeCity.name', '__proto__ and constructor keys dropped');
const validEntries = { 'vibeCity.name': '"Anna"', 'vibeCity.lang': '"it"', 'vibeCity.scores': JSON.stringify([validScore]), 'vibeCity.save': '{"v":3,"code":"ABCD"}', 'vibeCity.minutes': '5', 'vibeCity.audio': 'true', 'vibeCity.music': 'false' };
ok(JSON.stringify(decodeEntries(validEntries)) === JSON.stringify(validEntries), 'valid entries import together');
ok(Object.keys(decodeEntries({ 'vibeCity.name': '"   "' })).length === 0, 'whitespace-only name dropped');
ok(Object.keys(decodeEntries({ 'vibeCity.name': '" Anna"' })).length === 0, 'padded name dropped');
ok(Object.keys(decodeEntries({ 'vibeCity.minutes': '7' })).length === 0, 'unsupported duration dropped');
ok([0, 5, 10, 15, 30, 60].every(minutes => decodeEntries({ 'vibeCity.minutes': String(minutes) })['vibeCity.minutes'] === String(minutes)), 'all UI durations accepted');
ok(Object.keys(decodeEntries({ 'vibeCity.save': '{"v":3}' })).length === 0, 'save without a string code dropped');
ok(Object.keys(decodeEntries({ 'vibeCity.save': '{"code":"ABCD","name":42}' })).length === 0, 'save with non-string name dropped');
ok(decodeEntries({ 'vibeCity.scores': JSON.stringify([{ ...validScore, extra: 'discard' }]) })['vibeCity.scores'] === JSON.stringify([validScore]), 'extra score fields dropped');
const validShiftBest = { score: 4210, medal: 'silver', jobs: 14, rules: 1, date: 1795776000000 };
const decodeShiftBests = value => decodeEntries({ 'vibeCity.shiftBests': JSON.stringify(value) })['vibeCity.shiftBests'];
ok(decodeShiftBests({ taxi: validShiftBest, fire: { ...validShiftBest, medal: null } }) === JSON.stringify({ taxi: validShiftBest, fire: { ...validShiftBest, medal: null } }), 'valid shiftBests imported');
ok(decodeShiftBests({}) === '{}', 'empty shiftBests imported');
ok(decodeShiftBests({ helicopter: validShiftBest }) === undefined, 'shiftBests with an unknown job dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, score: -1 } }) === undefined, 'shiftBests with a negative score dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, score: 1000001 } }) === undefined, 'shiftBests with a score over the cap dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, medal: 'platinum' } }) === undefined, 'shiftBests with an unknown medal dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, jobs: 1001 } }) === undefined, 'shiftBests with too many jobs dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, rules: 0 } }) === undefined, 'shiftBests with rules below 1 dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, score: 12.5 } }) === undefined, 'shiftBests with a fractional score dropped');
ok(decodeShiftBests({ taxi: { ...validShiftBest, date: 'today' } }) === undefined, 'shiftBests with a non-numeric date dropped');
ok(decodeShiftBests([validShiftBest]) === undefined && decodeShiftBests(null) === undefined, 'shiftBests that is not a plain object dropped');
const validRaceBest = { ms: 118400, splits: [512, 1104, 7104], medal: 'gold', at: 1764240000000 };
const decodeRaceBests = value => decodeEntries({ 'vibeCity.raceBests': JSON.stringify(value) })['vibeCity.raceBests'];
ok(decodeRaceBests({ 'race:PHRBR2:0': validRaceBest, 'race:MBRDG9:3': { ...validRaceBest, medal: null } }) === JSON.stringify({ 'race:PHRBR2:0': validRaceBest, 'race:MBRDG9:3': { ...validRaceBest, medal: null } }), 'valid raceBests imported');
ok(decodeRaceBests({}) === '{}', 'empty raceBests imported');
ok(decodeRaceBests({ 'race:XRACE1:0': validRaceBest }) === undefined, 'raceBests with an unknown city dropped');
ok(decodeRaceBests({ 'race:PHRBR2:4': validRaceBest }) === undefined, 'raceBests with a track index over 3 dropped');
ok(decodeRaceBests({ 'race:PHRBR2:1': validRaceBest }) === undefined, 'raceBests whose code does not match the catalogue index dropped');
ok(decodeRaceBests({ 'race:PRACE1:0': validRaceBest }) === undefined, 'raceBests from the retired PRACE1 catalogue dropped');
ok(decodeRaceBests({ 'PHRBR2:0': validRaceBest }) === undefined, 'raceBests with a malformed id dropped');
ok(decodeRaceBests({ 'race:PHRBR2:0': { ...validRaceBest, ms: 0 } }) === undefined, 'raceBests with a zero time dropped');
ok(decodeRaceBests({ 'race:PHRBR2:0': { ...validRaceBest, ms: 360001 } }) === undefined, 'raceBests over the 6 minute cap dropped');
ok(decodeRaceBests({ 'race:PHRBR2:0': { ...validRaceBest, splits: Array(13).fill(10) } }) === undefined, 'raceBests with more than 12 splits dropped');
ok(decodeRaceBests({ 'race:PHRBR2:0': { ...validRaceBest, splits: [1.5] } }) === undefined, 'raceBests with a fractional split dropped');
ok(decodeRaceBests({ 'race:PHRBR2:0': { ...validRaceBest, medal: 'platinum' } }) === undefined, 'raceBests with an unknown medal dropped');
ok(decodeRaceBests({ 'race:PHRBR2:0': { ...validRaceBest, at: 'today' } }) === undefined, 'raceBests with a non-numeric date dropped');
ok(decodeRaceBests([validRaceBest]) === undefined && decodeRaceBests(null) === undefined, 'raceBests that is not a plain object dropped');
ok(run("Object.prototype.hasOwnProperty.call(IMPORT_VALIDATORS, STORAGE_PREFIX + 'raceGhosts')") === false, 'raceGhosts is not importable');
ok(decodeEntries({ 'vibeCity.raceGhosts': JSON.stringify({ 'race:PHRBR2:0': { ghost: 'AAAAAA', at: 1 } }) })['vibeCity.raceGhosts'] === undefined, 'raceGhosts dropped from an import');
const decodeMutatorsPick = value => decodeEntries({ 'vibeCity.mutatorsPick': JSON.stringify(value) })['vibeCity.mutatorsPick'];
ok(decodeMutatorsPick(['night']) === '["night"]', 'valid mutatorsPick imported');
ok(decodeMutatorsPick([]) === '[]', 'empty mutatorsPick imported');
ok(decodeMutatorsPick('night') === undefined, 'mutatorsPick that is a string dropped');
ok(decodeMutatorsPick([1]) === undefined, 'mutatorsPick with a non-string entry dropped');
ok(decodeMutatorsPick(['a', 'b', 'c', 'd', 'e', 'f', 'g']) === undefined, 'mutatorsPick with seven entries dropped');
ok(decodeMutatorsPick(['x'.repeat(17)]) === undefined, 'mutatorsPick with an overlong id dropped');
ok(decodeMutatorsPick({ 0: 'night' }) === undefined, 'mutatorsPick that is an object dropped');
const decodeCareerXp = value => decodeEntries({ 'vibeCity.careerXp': JSON.stringify(value) })['vibeCity.careerXp'];
ok(decodeCareerXp({ v: 1, xp: 0 }) === '{"v":1,"xp":0}', 'careerXp at zero imported');
ok(decodeCareerXp({ v: 1, xp: 10000000 }) === '{"v":1,"xp":10000000}', 'careerXp at the cap imported');
ok(decodeCareerXp({ v: 2, xp: 1 }) === undefined, 'careerXp with an unknown version dropped');
ok(decodeCareerXp({ v: 1, xp: -1 }) === undefined, 'negative careerXp dropped');
ok(decodeCareerXp({ v: 1, xp: 1.5 }) === undefined, 'fractional careerXp dropped');
ok(decodeCareerXp({ v: 1, xp: 10000001 }) === undefined, 'careerXp over the cap dropped');
ok(decodeCareerXp({ v: 1 }) === undefined, 'careerXp without xp dropped');
ok(decodeCareerXp([]) === undefined && decodeCareerXp('x') === undefined, 'careerXp that is not a plain object dropped');

const decodeCareerStats = value => decodeEntries({ 'vibeCity.careerStats': JSON.stringify(value) })['vibeCity.careerStats'];
ok(decodeCareerStats({ v: 1, jobsDone: 3, runs: { race: 2 } }) !== undefined, 'careerStats valid record imported');
ok(JSON.parse(decodeCareerStats({ v: 1, jobsDone: 3, extra: 'x' })).extra === undefined, 'careerStats unknown fields stripped on import');
ok(decodeCareerStats({ v: 1, jobsDone: -1 }) === undefined, 'careerStats with a negative counter dropped');
ok(decodeCareerStats({ v: 2 }) === undefined && decodeCareerStats([]) === undefined, 'careerStats with a bad version or shape dropped');
const careerGoalsMetrics = ['jobsDone', 'tips', 'runsCompleted', 'runs.daily', 'mpMatches', 'jobsByKind.pizza', 'medals.any', 'runs.survival', 'runs.race', 'medals.gold'];
const validCareerGoals = { v: 1, day: '2026-12-05', baseline: Object.fromEntries(careerGoalsMetrics.map(metric => [metric, 0])), comboToday: 2, done: [true, false, false], bonusPaid: false };
const decodeCareerGoals = value => decodeEntries({ 'vibeCity.careerGoals': JSON.stringify(value) })['vibeCity.careerGoals'];
ok(decodeCareerGoals(validCareerGoals) === JSON.stringify(validCareerGoals), 'careerGoals valid state imported');
ok(JSON.parse(decodeCareerGoals({ ...validCareerGoals, extra: 'x' })).extra === undefined, 'careerGoals unknown fields stripped on import');
ok(decodeCareerGoals({ ...validCareerGoals, done: [true] }) === undefined && decodeCareerGoals({ ...validCareerGoals, day: 'today' }) === undefined, 'careerGoals with a bad shape dropped');
ok(decodeCareerGoals({ v: 2 }) === undefined && decodeCareerGoals([]) === undefined, 'careerGoals with a bad version or type dropped');
ok(encodeStorageExport({ length: 1, key: () => 'vibeCity.careerGoals', getItem: () => JSON.stringify(validCareerGoals) }) !== '', 'careerGoals is part of the storage export');
const validCareerStreak = { v: 1, current: 8, best: 12, shields: 1, lastDay: '2026-12-05' };
const decodeCareerStreak = value => decodeEntries({ 'vibeCity.careerStreak': JSON.stringify(value) })['vibeCity.careerStreak'];
ok(decodeCareerStreak(validCareerStreak) === JSON.stringify(validCareerStreak), 'careerStreak valid state imported');
ok(JSON.parse(decodeCareerStreak({ ...validCareerStreak, extra: 'x' })).extra === undefined, 'careerStreak unknown fields stripped on import');
ok(decodeCareerStreak({ ...validCareerStreak, shields: 5 }) === undefined && decodeCareerStreak({ ...validCareerStreak, lastDay: 'soon' }) === undefined && decodeCareerStreak({ ...validCareerStreak, best: 2 }) === undefined, 'careerStreak with a corrupt value dropped');
const validCareerLook = { v: 1, shirt: 5, title: 'jobs' };
const decodeCareerLook = value => decodeEntries({ 'vibeCity.careerLook': JSON.stringify(value) })['vibeCity.careerLook'];
ok(decodeCareerLook(validCareerLook) === JSON.stringify(validCareerLook), 'careerLook valid look imported');
ok(decodeCareerLook({ v: 1, shirt: 0, title: null }) !== undefined, 'careerLook with no title imported');
ok(JSON.parse(decodeCareerLook({ ...validCareerLook, extra: 'x' })).extra === undefined, 'careerLook unknown fields stripped on import');
ok(decodeCareerLook({ ...validCareerLook, shirt: 12 }) === undefined && decodeCareerLook({ ...validCareerLook, shirt: -1 }) === undefined && decodeCareerLook({ ...validCareerLook, title: 'hacker' }) === undefined, 'careerLook with an unknown shirt or title dropped');
ok(decodeCareerLook({ v: 2, shirt: 0, title: null }) === undefined && decodeCareerLook([]) === undefined, 'careerLook with a bad version or type dropped');
ok(encodeStorageExport({ length: 1, key: () => 'vibeCity.careerLook', getItem: () => JSON.stringify(validCareerLook) }) !== '', 'careerLook is part of the storage export');
ok(encodeStorageExport({ length: 1, key: () => 'vibeCity.careerSeen', getItem: key => key === 'vibeCity.careerSeen' ? JSON.stringify({ v: 1, ids: ['shirt:1'] }) : null }) === '', 'careerSeen is device-local and never exported');
ok(decodeEntries({ 'vibeCity.careerSeen': JSON.stringify({ v: 1, ids: [] }) })['vibeCity.careerSeen'] === undefined, 'careerSeen is dropped on import');
const validSurvivalBest = { ms: 251000, score: 2960, wave: 5, kills: { cop: 6, soldier: 2 }, at: 1764000000000 };
const decodeSurvivalBest = value => decodeEntries({ 'vibeCity.survivalBest': JSON.stringify(value) })['vibeCity.survivalBest'];
ok(decodeSurvivalBest(validSurvivalBest) === JSON.stringify(validSurvivalBest), 'valid survivalBest imported');
ok(decodeSurvivalBest({ ...validSurvivalBest, ms: 0, score: 0, wave: 1, kills: { cop: 0, soldier: 0 } }) !== undefined, 'survivalBest of an instant run imported');
ok(decodeSurvivalBest({ ...validSurvivalBest, ms: -1 }) === undefined, 'survivalBest with a negative time dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, ms: 1.5 }) === undefined, 'survivalBest with a fractional time dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, ms: 86400001 }) === undefined, 'survivalBest over the one day cap dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, wave: 0 }) === undefined, 'survivalBest with wave 0 dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, wave: 2.5 }) === undefined, 'survivalBest with a fractional wave dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, score: -5 }) === undefined, 'survivalBest with a negative score dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, kills: { cop: 1 } }) === undefined, 'survivalBest without soldier kills dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, kills: [1, 2] }) === undefined, 'survivalBest with kills as an array dropped');
ok(decodeSurvivalBest({ ...validSurvivalBest, at: 'today' }) === undefined, 'survivalBest without a numeric date dropped');
ok(decodeSurvivalBest([]) === undefined && decodeSurvivalBest(null) === undefined, 'survivalBest that is not a plain object dropped');
const survivalExport = encodeStorageExport(makeStorage({ 'vibeCity.survivalBest': JSON.stringify(validSurvivalBest) }));
ok(decodeStorageImport(survivalExport)['vibeCity.survivalBest'] === JSON.stringify(validSurvivalBest), 'survivalBest travels in the export');

const validDailyBests = { 'daily:2026-12-03': { score: 4200, at: 1764720000000 }, 'weekly:2026-W49': { score: 0, at: 1764720000000 } };
const decodeDailyBests = value => decodeEntries({ 'vibeCity.dailyBests': JSON.stringify(value) })['vibeCity.dailyBests'];
const dailyBestsOfDays = count => Object.fromEntries(Array.from({ length: count }, (_, day) => [`daily:2026-12-${String(day + 1).padStart(2, '0')}`, { score: 10, at: 1 }]));
ok(decodeDailyBests(validDailyBests) === JSON.stringify(validDailyBests), 'valid dailyBests imported');
ok(decodeDailyBests({}) === '{}', 'empty dailyBests imported');
ok(decodeDailyBests(dailyBestsOfDays(11)) !== undefined, 'dailyBests with 11 keys imported');
ok(decodeDailyBests(dailyBestsOfDays(12)) === undefined, 'dailyBests with 12 keys dropped');
ok(decodeDailyBests({ 'daily:2026-02-30': { score: 10, at: 1 } }) === undefined && decodeDailyBests({ 'shift:taxi:all': { score: 10, at: 1 } }) === undefined, 'dailyBests with a bad challenge id dropped');
ok(decodeDailyBests({ 'daily:2026-12-03': { score: -1, at: 1 } }) === undefined, 'dailyBests with a negative score dropped');
ok(decodeDailyBests({ 'daily:2026-12-03': { score: 12.5, at: 1 } }) === undefined, 'dailyBests with a fractional score dropped');
ok(decodeDailyBests({ 'daily:2026-12-03': { score: 10000001, at: 1 } }) === undefined, 'dailyBests with a score over the cap dropped');
ok(decodeDailyBests({ 'daily:2026-12-03': { score: 10, at: null } }) === undefined && decodeDailyBests({ 'daily:2026-12-03': { score: 10, at: 'today' } }) === undefined, 'dailyBests with a non-finite at dropped');
ok(decodeDailyBests([validDailyBests]) === undefined && decodeDailyBests(null) === undefined && decodeDailyBests({ 'daily:2026-12-03': 4200 }) === undefined, 'dailyBests that is not a plain object dropped');
const capPayload =JSON.stringify({ 'vibeCity.minutes': '5' });
const paddedPayload = byteLength => b64url(capPayload.padEnd(byteLength));
ok(decodeStorageImport(paddedPayload(149999))['vibeCity.minutes'] === '5', 'valid payload just under the cap accepted');
ok(decodeStorageImport(paddedPayload(150001)) === null, 'valid payload just over the cap rejected');
s = makeStorage({ 'vibeCity.save': JSON.stringify({ v: 3, pad: 'x'.repeat(200000) }) });
ok(encodeStorageExport(s) === '', 'oversize export is empty');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '?room=ABCD' }, s) === 'https://vibecity.schengatto.com/?room=ABCD', 'oversize export redirects without data');

const importedScores = entries => JSON.parse(decodeEntries({ 'vibeCity.scores': JSON.stringify(entries) })['vibeCity.scores']);
ok(JSON.stringify(importedScores([validScore, { name: 'B', score: 'x' }, null, { ...validScore, name: 'CARL' }])) === JSON.stringify([validScore, { ...validScore, name: 'CARL' }]), 'one bad score entry keeps the valid ones');

console.log('import guard');
s = makeStorage({});
ok(importStorage(s, { 'vibeCity.lang': '"en"' }) && s.getItem('vibeCity.lang') === '"en"', 'imports into empty origin');
s = makeStorage({ 'vibeCity.lang': '"it"' });
ok(!importStorage(s, { 'vibeCity.lang': '"en"' }) && s.getItem('vibeCity.lang') === '"it"', 'refuses when origin already has data');

s = makeStorage({});
let writes = 0;
const failingSetItem = s.setItem;
s.setItem = (key, value) => { if (++writes === 2) throw new Error('quota'); failingSetItem(key, value); };
ok(importStorage(s, { 'vibeCity.lang': '"en"', 'vibeCity.minutes': '5', 'vibeCity.audio': 'true' }) === false && s.length === 0, 'setItem failing partway leaves no vibeCity keys');

console.log('redirect url');
s = makeStorage({ 'vibeCity.lang': '"en"' });
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '?room=ABCD', hash: '' }, s) === `https://vibecity.schengatto.com/?room=ABCD#vc-import=${encodeStorageExport(s)}`, 'legacy host redirects with query and data');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: '#room=ABCD' }, s) === `https://vibecity.schengatto.com/#vc-import=${encodeStorageExport(s)}&room=ABCD`, 'legacy fragment room code carried after the import payload');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: '#room=ABCD' }, makeStorage({})) === 'https://vibecity.schengatto.com/#room=ABCD', 'legacy fragment room code carried without data');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: '#room=a%26b' }, makeStorage({})) === 'https://vibecity.schengatto.com/', 'malformed room code not carried');
s = makeStorage({ 'vibeCity.lang': '"en"', 'vibeCity.spIntent': '{"code":"X"}', 'vibeCity.hostIntent': '{}', 'vibeCity.joinIntent': '{}', 'vibeCity.loadIntent': '{}' });
ok(JSON.stringify(decodeStorageImport(encodeStorageExport(s))) === JSON.stringify({ 'vibeCity.lang': '"en"' }), 'export excludes one-shot intent keys');
ok(encodeStorageExport(makeStorage({ 'vibeCity.spIntent': '{}' })) === '', 'export of intent keys only is empty');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '' }, makeStorage({})) === 'https://vibecity.schengatto.com/', 'legacy host without data redirects without fragment');
ok(legacyHostRedirectUrl({ hostname: 'vibecity.schengatto.com', search: '' }, s) === null, 'new host never redirects');
const validChallengeLink = 'eyJ2IjoxLCJtIjoic2hpZnQifQ_-';
const legacyChallengeStorage = makeStorage({ 'vibeCity.lang': '"en"' });
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: `#ch=${validChallengeLink}&room=ABCD` }, legacyChallengeStorage) === `https://vibecity.schengatto.com/#vc-import=${encodeStorageExport(legacyChallengeStorage)}&room=ABCD&ch=${validChallengeLink}`, 'legacy redirect carries a valid challenge link after import and room');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: `#ch=${validChallengeLink}` }, makeStorage({})) === `https://vibecity.schengatto.com/#ch=${validChallengeLink}`, 'legacy redirect carries a challenge link without data');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: '#room=ABCD&ch=bad!value' }, makeStorage({})) === 'https://vibecity.schengatto.com/#room=ABCD', 'legacy redirect drops a challenge link with forbidden characters');
ok(legacyHostRedirectUrl({ hostname: 'libre-city.schengatto.com', search: '', hash: `#ch=${'a'.repeat(513)}` }, makeStorage({})) === 'https://vibecity.schengatto.com/', 'legacy redirect drops an oversize challenge link');

console.log('challenge fragment helpers');
const challengeLinkFromHash = hash => { context.__x = hash; return run('challengeLinkFromHash(__x)'); };
const hashWithout = (hash, key) => { context.__x = hash; context.__k = key; return run('hashWithout(__x, __k)'); };
ok(challengeLinkFromHash(`#room=ABCD&ch=${validChallengeLink}`) === validChallengeLink, 'challenge link read from the fragment');
ok(challengeLinkFromHash('#ch=bad!value') === null, 'challenge link with forbidden characters rejected');
ok(challengeLinkFromHash(`#ch=${'a'.repeat(513)}`) === null, 'oversize challenge link rejected');
ok(challengeLinkFromHash(`#ch=${'a'.repeat(512)}`) === 'a'.repeat(512), 'challenge link at the length limit accepted');
ok(challengeLinkFromHash('#ch=') === null, 'empty challenge link rejected');
ok(challengeLinkFromHash('#room=ABCD') === null && challengeLinkFromHash('') === null && challengeLinkFromHash(undefined) === null, 'missing challenge link gives null');
const importPayload = encodeStorageExport(makeStorage({ 'vibeCity.lang': '"en"' }));
ok(hashWithout(`#vc-import=${importPayload}&room=ABCD&ch=${validChallengeLink}&other=a%26b`, 'ch') === `#vc-import=${importPayload}&room=ABCD&other=a%26b`, 'hashWithout strips only the key and keeps the rest verbatim and in order');
ok(hashWithout(`#ch=${validChallengeLink}&room=ABCD`, 'ch') === '#room=ABCD', 'hashWithout strips a leading key');
ok(hashWithout('#ch=x', 'ch') === '', 'hashWithout gives an empty hash when nothing is left');
ok(hashWithout('', 'ch') === '' && hashWithout(undefined, 'ch') === '', 'hashWithout of an empty hash is empty');
ok(hashWithout('#chx=1&ch', 'ch') === '#chx=1', 'hashWithout matches the exact key, also without a value');
const roomFromUrlPattern = /room=([a-z0-9]{4,12})/i;
ok(!roomFromUrlPattern.test('#ch=roomABCD123') && challengeLinkFromHash('#ch=roomABCD123') === 'roomABCD123', 'a challenge link with room letters never looks like a room code');

console.log('boot');
const fragment = `#vc-import=${encodeStorageExport(makeStorage({ 'vibeCity.lang': '"en"' }))}`;
s = makeStorage({});
let location = makeLocation('vibecity.schengatto.com', '?room=ABCD', fragment);
let history = makeHistory();
bootStorageMove(s, location, history);
ok(s.getItem('vibeCity.lang') === '"en"', 'new host imports the fragment');
ok(history.calls.length === 1 && history.calls[0][0] === null && history.calls[0][1] === '' && history.calls[0][2] === '/?room=ABCD', 'fragment stripped through replaceState');
ok(location.replaced === null, 'new host does not redirect');

s = makeStorage({ 'vibeCity.lang': '"it"' });
location = makeLocation('vibecity.schengatto.com', '', fragment);
history = makeHistory();
bootStorageMove(s, location, history);
ok(s.getItem('vibeCity.lang') === '"it"' && history.calls.length === 1, 'existing data untouched, fragment still stripped');

s = makeStorage({});
location = makeLocation('vibecity.schengatto.com', '', `${fragment}&room=ABCD`);
history = makeHistory();
bootStorageMove(s, location, history);
ok(s.getItem('vibeCity.lang') === '"en"' && history.calls.length === 1 && history.calls[0][2] === '/#room=ABCD', 'room code restored as fragment after import');

s = makeStorage({ 'vibeCity.lang': '"it"' });
location = makeLocation('vibecity.schengatto.com', '', `${fragment}&room=ABCD`);
history = makeHistory();
bootStorageMove(s, location, history);
ok(s.getItem('vibeCity.lang') === '"it"' && history.calls[0][2] === '/#room=ABCD', 'room code preserved when import is refused');

s = makeStorage({});
location = makeLocation('vibecity.schengatto.com', '', `${fragment}&ch=${validChallengeLink}&room=ABCD`);
history = makeHistory();
bootStorageMove(s, location, history);
ok(s.getItem('vibeCity.lang') === '"en"' && history.calls[0][2] === `/#room=ABCD&ch=${validChallengeLink}`, 'import strip keeps room and a valid challenge link in order');

location = makeLocation('vibecity.schengatto.com', '', `${fragment}&ch=${validChallengeLink}`);
history = makeHistory();
bootStorageMove(makeStorage({}), location, history);
ok(history.calls[0][2] === `/#ch=${validChallengeLink}`, 'import strip keeps a valid challenge link without room');

location = makeLocation('vibecity.schengatto.com', '', `${fragment}&room=ABCD&ch=bad!value`);
history = makeHistory();
bootStorageMove(makeStorage({}), location, history);
ok(history.calls[0][2] === '/#room=ABCD', 'import strip drops an invalid challenge link');

s = makeStorage({ 'libreCity.lang': '"en"' });
location = makeLocation('libre-city.schengatto.com', '', `#room=ABCD&ch=${validChallengeLink}`);
bootStorageMove(s, location, makeHistory());
const challengeRoundTripLocation = makeLocation('vibecity.schengatto.com', '', new URL(location.replaced).hash);
const challengeRoundTripStorage = makeStorage({});
history = makeHistory();
bootStorageMove(challengeRoundTripStorage, challengeRoundTripLocation, history);
ok(challengeRoundTripStorage.getItem('vibeCity.lang') === '"en"' && history.calls[0][2] === `/#room=ABCD&ch=${validChallengeLink}`, 'legacy challenge link survives the full handoff');

s = makeStorage({ 'libreCity.lang': '"en"' });
location = makeLocation('libre-city.schengatto.com', '', '#room=ABCD');
bootStorageMove(s, location, makeHistory());
const roundTripLocation = makeLocation('vibecity.schengatto.com', '', new URL(location.replaced).hash);
const roundTripStorage = makeStorage({});
history = makeHistory();
bootStorageMove(roundTripStorage, roundTripLocation, history);
ok(roundTripStorage.getItem('vibeCity.lang') === '"en"' && history.calls[0][2] === '/#room=ABCD', 'legacy invite link survives the full handoff');

s = makeStorage({});
let partialWrites = 0;
const originalSetItem = s.setItem;
s.setItem = (key, value) => { if (++partialWrites === 2) throw new Error('quota'); originalSetItem(key, value); };
const multiKeyFragment = `#vc-import=${encodeStorageExport(makeStorage({ 'vibeCity.lang': '"en"', 'vibeCity.minutes': '5' }))}&room=ABCD`;
location = makeLocation('vibecity.schengatto.com', '', multiKeyFragment);
history = makeHistory();
bootStorageMove(s, location, history);
ok(s.length === 0 && history.calls.length === 1 && history.calls[0][2] === '/#room=ABCD', 'boot continues with fragment stripped after a partial import failure');

s = makeStorage({});
location = makeLocation('vibecity.schengatto.com', '', '#other=1');
history = makeHistory();
bootStorageMove(s, location, history);
ok(history.calls.length === 0 && s.length === 0, 'foreign fragment ignored');

s = makeStorage({ 'libreCity.lang': '"en"' });
location = makeLocation('libre-city.schengatto.com', '?room=ABCD', '');
history = makeHistory();
bootStorageMove(s, location, history);
ok(s.getItem('vibeCity.lang') === '"en"' && s.getItem('libreCity.lang') === null, 'legacy host migrates prefix first');
ok(location.replaced === `https://vibecity.schengatto.com/?room=ABCD#vc-import=${encodeStorageExport(s)}`, 'legacy host redirects with migrated data');

location = makeLocation('libre-city.schengatto.com', '', '');
history = makeHistory();
let threw = false;
try { bootStorageMove(makeThrowingStorage(), location, history); } catch { threw = true; }
ok(!threw && location.replaced === 'https://vibecity.schengatto.com/', 'throwing storage on legacy host still redirects');

const navigationOrder = [];
context.window = { stop() { navigationOrder.push('stop'); } };
location = makeLocation('libre-city.schengatto.com', '', '');
const recordingReplace = location.replace;
location.replace = url => { navigationOrder.push('replace'); recordingReplace(url); };
bootStorageMove(makeStorage({}), location, makeHistory());
delete context.window;
ok(navigationOrder.join(',') === 'stop,replace', 'legacy host stops loading before redirecting');

console.log('import validators file');
const storageMoveSource = fs.readFileSync(path.join(JS_DIR, 'core/storage-move.js'), 'utf8');
const importValidatorsSource = fs.readFileSync(path.join(JS_DIR, 'core/import-validators.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
ok(importValidatorsSource.includes('function isValidSurvivalBest(') && !storageMoveSource.includes('function isImportedShiftBest('), 'validators live in import-validators.js, not storage-move.js');
ok(storageMoveSource.includes("[STORAGE_PREFIX + 'survivalBest']: isValidSurvivalBest,"), 'IMPORT_VALIDATORS lists survivalBest');
ok(/<script src="js\/core\/import-validators\.js"><\/script>\r?\n\s*<script src="js\/core\/storage-move\.js"><\/script>/.test(indexHtml), 'index.html loads import-validators.js right before storage-move.js');
ok(storageMoveSource.split('\n').length <= 181 && importValidatorsSource.split('\n').length <= 181, 'storage-move.js and import-validators.js stay within 180 lines');

console.log('auto-boot');
const autoBootSource = fs.readFileSync(path.join(JS_DIR, 'core/storage-move.js'), 'utf8');
const blockedStorageLocation = makeLocation('libre-city.schengatto.com', '', '');
const blockedStorageContext = vm.createContext({ TextEncoder, TextDecoder, URLSearchParams, btoa, atob, Uint8Array, location: blockedStorageLocation, history: makeHistory() });
Object.defineProperty(blockedStorageContext, 'localStorage', { get() { throw new Error('SecurityError'); } });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core/import-validators.js'), 'utf8'), blockedStorageContext, { filename: 'core/import-validators.js' });
vm.runInContext(autoBootSource, blockedStorageContext, { filename: 'core/storage-move.js' });
ok(blockedStorageLocation.replaced === 'https://vibecity.schengatto.com/', 'auto-boot redirects the legacy host when localStorage access throws');

const throwingHistoryStorage = makeStorage({ 'libreCity.lang': '"en"' });
location = makeLocation('vibecity.schengatto.com', '', fragment);
bootStorageMove(throwingHistoryStorage, location, { replaceState() { throw new Error('history blocked'); } });
ok(throwingHistoryStorage.getItem('vibeCity.lang') === '"en"' && throwingHistoryStorage.getItem('libreCity.lang') === null, 'prefix migration still runs when replaceState throws');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
