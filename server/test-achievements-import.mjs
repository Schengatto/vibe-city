import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const globals = { TextEncoder, TextDecoder, URLSearchParams, btoa, atob, Uint8Array, JSON, Object, Array, String, Math };
const loadContext = files => {
  const context = vm.createContext({ ...globals });
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
  return context;
};
const context = loadContext(['race/race-track.js', 'achievements/achievements-freight-rules.js', 'achievements/achievements-rules.js', 'achievements/achievements.js', 'achievements/achievements-import.js', 'core/import-validators.js', 'core/storage-move.js']);
const run = source => vm.runInContext(source, context);
const b64url = text => Buffer.from(text, 'utf8').toString('base64url');
const decodeEntries = entries => { context.__e = b64url(JSON.stringify(entries)); return run('decodeStorageImport(__e)'); };
const decodeAchievements = value => (decodeEntries({ 'vibeCity.achievements': JSON.stringify(value) }) || {})['vibeCity.achievements'];
const isImportable = value => { context.__v = value; return run('achIsImportable(__v)'); };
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
const fill = (count, valueOf) => Object.fromEntries(Array.from({ length: count }, (_, index) => ['a' + index, valueOf(index)]));
const progress = patch => ({ v: 1, unlocked: {}, counters: {}, sets: {}, ...patch });

console.log('valid values');
const sample = progress({
  unlocked: { firstShift: 1764000000000, tankDriver: 0 },
  counters: { taxi25: 20, cleanTaxi10: 0 },
  sets: { allRounder: ['taxi', 'pizza'] },
});
ok(isImportable(sample), 'sample progress is importable');
ok(isImportable(progress({})), 'empty progress is importable');
ok(decodeAchievements(sample) === JSON.stringify(sample), 'valid value carried through import unchanged');
const exportStorage = makeStorage({ 'vibeCity.achievements': JSON.stringify(sample), 'vibeCity.lang': '"en"' });
context.__s = exportStorage;
const exported = run('encodeStorageExport(__s)');
context.__e = exported;
ok(run('decodeStorageImport(__e)')['vibeCity.achievements'] === JSON.stringify(sample), 'export then import round trip keeps achievements');
const importTarget = makeStorage({});
context.__s = importTarget;
context.__e = run('decodeStorageImport(__e)');
run('importStorage(__s, __e)');
ok(importTarget.getItem('vibeCity.achievements') === JSON.stringify(sample), 'importStorage writes the achievements key');
ok(isImportable(progress({ counters: { jobs200: 1000000 }, sets: { garage: Array(16).fill('x'.repeat(16)) } })), 'bounds at the limit accepted');
ok(isImportable(progress({ unlocked: { firstShift: 8.64e15 } })), 'unlock date at the Date limit accepted');
const catalogue = run('ACH_CATALOGUE');
const idsOfKind = kind => catalogue.filter(row => !kind || row.kind === kind).map(row => row.id);
const fullProgress = progress({
  unlocked: Object.fromEntries(idsOfKind(null).map(id => [id, 1])),
  counters: Object.fromEntries(idsOfKind('counter').map(id => [id, 1])),
  sets: Object.fromEntries(idsOfKind('set').map(id => [id, ['x']])),
});
ok(isImportable(fullProgress), 'every catalogue id in each map accepted');

console.log('unknown ids dropped, real progress kept');
const paddedCounters = progress({ unlocked: { firstShift: 7 }, counters: { ...fill(100, () => 1), taxi25: 4 }, sets: { garage: ['car'] } });
const keptOnly = progress({ unlocked: { firstShift: 7 }, counters: { taxi25: 4 }, sets: { garage: ['car'] } });
ok(!isImportable(paddedCounters), 'strict validator still rejects unknown ids');
ok(decodeAchievements(paddedCounters) === JSON.stringify(keptOnly), 'import with a0..a99 junk keeps only the catalogue ids');
const sanitize = value => { context.__v = value; return run('JSON.stringify(achSanitizeImport(__v))'); };
const pruneCases = [
  [progress({ unlocked: { futureId: 1, firstShift: 2 } }), progress({ unlocked: { firstShift: 2 } }), 'unknown unlocked id'],
  [progress({ sets: { futureSet: [], garage: [] } }), progress({ sets: { garage: [] } }), 'unknown set id'],
  [progress({ counters: { tankDriver: 1, taxi25: 1 } }), progress({ counters: { taxi25: 1 } }), 'flag id in counters'],
  [progress({ sets: { taxi25: [] } }), progress({}), 'counter id in sets'],
  [progress({ counters: { garage: 1 } }), progress({}), 'set id in counters'],
  [progress({ unlocked: fill(101, () => 1) }), progress({}), '101 unknown unlocked entries'],
  [progress({ unlocked: { 'bad-id': 1, '': 1, constructor: 1, hasOwnProperty: 1 } }), progress({}), 'malformed and prototype member ids'],
];
for (const [value, expected, label] of pruneCases) ok(sanitize(value) === JSON.stringify(expected), 'dropped: ' + label);
const protoSave = JSON.parse('{"v":1,"unlocked":{"__proto__":{"polluted":1},"firstShift":3},"counters":{},"sets":{}}');
context.__v = protoSave;
ok(run('const kept = achSanitizeImport(__v); Object.getPrototypeOf(kept.unlocked) === Object.prototype && !("polluted" in kept.unlocked) && JSON.stringify(kept.unlocked) === \'{"firstShift":3}\''), '__proto__ id dropped without touching the prototype');
ok(run('({}).polluted === undefined'), 'Object.prototype not polluted');

console.log('exploit inputs');
for (const date of [1e300, -1e300, 8.64e15 + 1, -1, 1.5, Infinity]) {
  const value = progress({ unlocked: { firstShift: date } });
  ok(!isImportable(value) && decodeAchievements(value) === undefined, 'unlock date rejected: ' + date);
}

console.log('invalid shapes');
const rejected = [
  [null, 'null'],
  ['x', 'string'],
  [[], 'array'],
  [{ unlocked: {}, counters: {}, sets: {} }, 'missing v'],
  [progress({ v: 2 }), 'unknown version'],
  [progress({ v: '1' }), 'string version'],
  [progress({ extra: 1 }), 'unknown top-level key'],
  [{ v: 1, counters: {}, sets: {} }, 'missing unlocked'],
  [{ v: 1, unlocked: {}, sets: {} }, 'missing counters'],
  [{ v: 1, unlocked: {}, counters: {} }, 'missing sets'],
  [progress({ unlocked: [] }), 'unlocked as array'],
  [progress({ counters: null }), 'counters null'],
  [progress({ sets: 'x' }), 'sets as string'],
  [JSON.parse('{"__proto__":{"v":1},"unlocked":{},"counters":{},"sets":{}}'), 'top-level __proto__ key'],
  [progress({ unlocked: { firstShift: 'now' } }), 'unlocked value as string'],
  [progress({ unlocked: { firstShift: null } }), 'unlocked value null'],
  [progress({ counters: { taxi25: -1 } }), 'negative counter'],
  [progress({ counters: { taxi25: 1.5 } }), 'fractional counter'],
  [progress({ counters: { taxi25: 1000001 } }), 'counter over 1e6'],
  [progress({ counters: { taxi25: '3' } }), 'counter as string'],
  [progress({ sets: { garage: 'taxi' } }), 'set as string'],
  [progress({ sets: { garage: Array(17).fill('x') } }), 'set with 17 items'],
  [progress({ sets: { garage: ['x'.repeat(17)] } }), 'set item over 16 chars'],
  [progress({ sets: { garage: [1] } }), 'set item not a string'],
];
for (const [value, label] of rejected) {
  ok(!isImportable(value) && sanitize(value) === 'null', 'rejected: ' + label);
  ok(decodeAchievements(value) === undefined, 'dropped on import: ' + label);
}

console.log('typeof guard');
const bareContext = loadContext(['race/race-track.js', 'core/import-validators.js', 'core/storage-move.js']);
bareContext.__e = b64url(JSON.stringify({ 'vibeCity.achievements': JSON.stringify(sample), 'vibeCity.lang': '"en"' }));
const bareDecoded = vm.runInContext('decodeStorageImport(__e)', bareContext);
ok(bareDecoded !== null && bareDecoded['vibeCity.achievements'] === undefined && bareDecoded['vibeCity.lang'] === '"en"', 'without achievements-import.js the key is dropped and nothing throws');

console.log('wiring');
const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptAt('achievements/achievements-import.js') >= 0 && scriptAt('achievements/achievements-import.js') < scriptAt('core/storage-move.js'), 'index.html loads achievements-import.js before storage-move.js');
ok(scriptAt('achievements/achievements.js') >= 0 && scriptAt('achievements/achievements.js') < scriptAt('achievements/achievements-import.js'), 'index.html loads the catalogue before the import validator');

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
