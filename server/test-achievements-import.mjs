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
const context = loadContext(['race-track.js', 'achievements-import.js', 'storage-move.js']);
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
  unlocked: { firstJob: 1764000000000, futureId: 1 },
  counters: { taxi200: 37, cleanTaxi10: 0 },
  sets: { allJobs: ['taxi', 'pizza'] },
});
ok(isImportable(sample), 'sample progress is importable');
ok(isImportable(progress({})), 'empty progress is importable');
ok(decodeAchievements(sample) === JSON.stringify(sample), 'valid value carried through import unchanged, unknown ids kept');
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
ok(isImportable(progress({ counters: { a: 1000000 }, sets: { a: Array(16).fill('x'.repeat(16)) } })), 'bounds at the limit accepted');
ok(isImportable(progress({ unlocked: fill(100, () => 1), counters: fill(100, () => 1), sets: fill(100, () => []) })), '100 entries per map accepted');
ok(isImportable(progress({ unlocked: { a: -5.5 } })), 'any finite unlock date accepted');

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
  [progress({ unlocked: fill(101, () => 1) }), '101 unlocked entries'],
  [progress({ counters: fill(101, () => 1) }), '101 counters'],
  [progress({ sets: fill(101, () => []) }), '101 sets'],
  [progress({ unlocked: { 'bad-id': 1 } }), 'id with a dash'],
  [progress({ counters: { ['a'.repeat(33)]: 1 } }), 'id over 32 chars'],
  [progress({ counters: { '': 1 } }), 'empty id'],
  [JSON.parse('{"v":1,"unlocked":{"__proto__":1},"counters":{},"sets":{}}'), '__proto__ id'],
  [progress({ unlocked: { a: 'now' } }), 'unlocked value as string'],
  [progress({ unlocked: { a: null } }), 'unlocked value null'],
  [progress({ counters: { a: -1 } }), 'negative counter'],
  [progress({ counters: { a: 1.5 } }), 'fractional counter'],
  [progress({ counters: { a: 1000001 } }), 'counter over 1e6'],
  [progress({ counters: { a: '3' } }), 'counter as string'],
  [progress({ sets: { a: 'taxi' } }), 'set as string'],
  [progress({ sets: { a: Array(17).fill('x') } }), 'set with 17 items'],
  [progress({ sets: { a: ['x'.repeat(17)] } }), 'set item over 16 chars'],
  [progress({ sets: { a: [1] } }), 'set item not a string'],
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

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
