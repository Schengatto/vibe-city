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
const context = loadContext(['race-track.js', 'achievements.js', 'achievements-import.js', 'storage-move.js']);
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

console.log('exploit inputs');
const paddedCounters = progress({ counters: fill(100, () => 1) });
ok(!isImportable(paddedCounters) && decodeAchievements(paddedCounters) === undefined, 'counters padded with a0..a99 rejected and dropped');
ok(!isImportable(progress({ counters: { taxi25: 1, a0: 1 } })), 'one unknown counter id next to a real one rejected');
ok(!isImportable(progress({ unlocked: { futureId: 1 } })), 'unknown unlocked id rejected');
ok(!isImportable(progress({ sets: { futureSet: [] } })), 'unknown set id rejected');
ok(!isImportable(progress({ counters: { tankDriver: 1 } })), 'flag id in counters rejected');
ok(!isImportable(progress({ sets: { taxi25: [] } })), 'counter id in sets rejected');
ok(!isImportable(progress({ counters: { garage: 1 } })), 'set id in counters rejected');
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
  [progress({ unlocked: fill(101, () => 1) }), '101 unknown unlocked entries'],
  [progress({ sets: fill(101, () => []) }), '101 unknown sets'],
  [progress({ unlocked: { 'bad-id': 1 } }), 'id with a dash'],
  [progress({ counters: { '': 1 } }), 'empty id'],
  [JSON.parse('{"v":1,"unlocked":{"__proto__":1},"counters":{},"sets":{}}'), '__proto__ id'],
  [progress({ unlocked: { constructor: 1 } }), 'prototype member name as id'],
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
  ok(!isImportable(value), 'rejected: ' + label);
  ok(decodeAchievements(value) === undefined, 'dropped on import: ' + label);
}

console.log('typeof guard');
const bareContext = loadContext(['race-track.js', 'storage-move.js']);
bareContext.__e = b64url(JSON.stringify({ 'vibeCity.achievements': JSON.stringify(sample), 'vibeCity.lang': '"en"' }));
const bareDecoded = vm.runInContext('decodeStorageImport(__e)', bareContext);
ok(bareDecoded !== null && bareDecoded['vibeCity.achievements'] === undefined && bareDecoded['vibeCity.lang'] === '"en"', 'without achievements-import.js the key is dropped and nothing throws');

console.log('wiring');
const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptAt('achievements-import.js') >= 0 && scriptAt('achievements-import.js') < scriptAt('storage-move.js'), 'index.html loads achievements-import.js before storage-move.js');
ok(scriptAt('achievements.js') >= 0 && scriptAt('achievements.js') < scriptAt('achievements-import.js'), 'index.html loads the catalogue before the import validator');

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
