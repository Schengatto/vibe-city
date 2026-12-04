import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = name => fs.readFileSync(path.join(rootDir, name), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const storage = new Map();
const context = vm.createContext({
  store: { get: (key, fallback) => storage.has(key) ? storage.get(key) : fallback, set: (key, value) => storage.set(key, value) },
});
for (const file of ['js/arena/arena-def.js', 'js/arena/arena-rules.js', 'js/arena/arena-editor-state.js']) vm.runInContext(readSource(file), context, { filename: file });
const run = (expression, bindings = {}) => { Object.assign(context, bindings); return vm.runInContext(expression, context); };
const plain = value => JSON.parse(JSON.stringify(value));
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

const draft = () => plain(run('arenaEditorNewDraft("P", "ABCD1234")'));
const apply = (def, action) => plain(run('arenaEditorApply(def, action)', { def, action }));

console.log('new draft');
const fresh = draft();
ok(fresh.v === 1 && fresh.size === 'P' && fresh.name === '' && fresh.seed === 'ABCD1234'
  && same(fresh.edits, { roads: [], blocks: [], landmarks: [] }), 'new draft P has v1, empty edits, size P');

console.log('random seed');
const pattern = run('ARENA_SEED_PATTERN');
let allMatch = true;
for (let draw = 0; draw < 100; draw++) {
  const seed = run('arenaEditorRandomSeed()');
  if (seed.length !== 8 || !pattern.test(seed)) allMatch = false;
}
ok(allMatch, 'random seed matches ARENA_SEED_PATTERN (100 draws)');
ok(pattern.test(run('arenaEditorRandomSeed(() => 0.9999999)')) && pattern.test(run('arenaEditorRandomSeed(() => 1)')), 'random seed survives extreme random values');

console.log('apply');
const roads = apply(apply(fresh, { type: 'road', a: 9, b: 10, on: 0 }), { type: 'road', a: 9, b: 10, on: 1 });
ok(same(roads.edits.roads, [[9, 10, 1]]), 'road toggle twice keeps one override with the last value');
ok(same(apply(fresh, { type: 'road', a: 10, b: 9, on: 0 }).edits.roads, [[9, 10, 0]]), 'road endpoints are stored ordered');

const blocks = apply(apply(fresh, { type: 'block', bx: 2, by: 3, kind: 'park' }), { type: 'block', bx: 2, by: 3, kind: 'port' });
ok(same(blocks.edits.blocks, [[2, 3, 'port']]), 'block on same cell replaces kind');

let landmarks = apply(apply(fresh, { type: 'landmark', lmType: 'bank', bx: 4, by: 4 }), { type: 'landmark', lmType: 'police', bx: 4, by: 4 });
ok(same(landmarks.edits.landmarks, [['police', 4, 4]]), 'landmark on same cell replaces type');
landmarks = apply(landmarks, { type: 'landmark', lmType: 'bank', bx: 5, by: 4 });
ok(landmarks.edits.landmarks.length === 2, 'landmark on another cell is added');

let mixed = fresh;
for (const action of [
  { type: 'road', a: 9, b: 10, on: 0 }, { type: 'road', a: 9, b: 17, on: 1 },
  { type: 'block', bx: 1, by: 1, kind: 'park' }, { type: 'block', bx: 2, by: 2, kind: 'port' },
  { type: 'landmark', lmType: 'bank', bx: 3, by: 3 }, { type: 'landmark', lmType: 'police', bx: 5, by: 5 },
]) mixed = apply(mixed, action);
let erased = apply(mixed, { type: 'erase', target: { kind: 'road', a: 9, b: 10 } });
ok(same(erased.edits, { ...mixed.edits, roads: [[9, 17, 1]] }), 'erase removes only the target road');
erased = apply(mixed, { type: 'erase', target: { kind: 'block', bx: 1, by: 1 } });
ok(same(erased.edits, { ...mixed.edits, blocks: [[2, 2, 'port']] }), 'erase removes only the target block');
erased = apply(mixed, { type: 'erase', target: { kind: 'landmark', bx: 5, by: 5 } });
ok(same(erased.edits, { ...mixed.edits, landmarks: [['bank', 3, 3]] }), 'erase removes only the target landmark');
ok(same(apply(mixed, { type: 'erase', target: { kind: 'block', bx: 9, by: 9 } }), mixed), 'erase of a missing target changes nothing');

const named = apply(apply(fresh, { type: 'name', name: 'Harbor' }), { type: 'reseed', seed: 'ZZZZ9999' });
ok(named.name === 'Harbor' && named.seed === 'ZZZZ9999', 'name and reseed set their fields');

const before = JSON.stringify(mixed);
for (const action of [
  { type: 'road', a: 1, b: 2, on: 0 }, { type: 'block', bx: 1, by: 1, kind: 'port' }, { type: 'landmark', lmType: 'bank', bx: 3, by: 3 },
  { type: 'erase', target: { kind: 'road', a: 9, b: 10 } }, { type: 'erase', target: { kind: 'block', bx: 1, by: 1 } },
  { type: 'erase', target: { kind: 'landmark', bx: 3, by: 3 } }, { type: 'name', name: 'X' }, { type: 'reseed', seed: 'QQQQQQQQ' },
]) apply(mixed, action);
ok(JSON.stringify(mixed) === before, 'apply never mutates input');

console.log('history');
const history0 = plain(run('arenaEditorHistory(def)', { def: fresh }));
ok(same(history0, { past: [], present: fresh }), 'history starts with empty past');
const history1 = run('arenaEditorPush(history, def)', { history: history0, def: roads });
const undone = plain(run('arenaEditorUndo(history)', { history: history1 }));
ok(same(undone.present, fresh) && undone.past.length === 0, 'undo restores previous def');
ok(run('arenaEditorUndo(history)', { history: history0 }) === history0, 'undo on empty history returns same history');
let capped = history0;
for (let step = 0; step < 250; step++) capped = run('arenaEditorPush(history, def)', { history: capped, def: { ...fresh, name: 'n' + step } });
ok(capped.past.length === 200 && capped.present.name === 'n249' && capped.past[199].name === 'n248', 'history caps past at 200');

console.log('draft storage');
const filled = apply(mixed, { type: 'name', name: 'Harbor' });
run('arenaEditorSaveDraft(def)', { def: filled });
ok(same(plain(run('arenaEditorLoadDraft()')), plain(run('parseArenaJson(canonicalArenaJson(def)).def', { def: filled }))), 'draft round-trips through store');
storage.clear();
ok(run('arenaEditorLoadDraft()') === null, 'missing draft loads as null');
run('arenaEditorSaveDraft(def)', { def: fresh });
ok(run('arenaEditorLoadDraft()').name === '', 'unnamed draft survives a reload');
storage.set('arenaDraft', '{');
ok(run('arenaEditorLoadDraft()') === null, 'corrupt draft loads as null: truncated json');
storage.set('arenaDraft', JSON.stringify({ ...filled, v: 2 }));
ok(run('arenaEditorLoadDraft()') === null, 'corrupt draft loads as null: v2');
storage.set('arenaDraft', JSON.stringify({ ...filled, extra: 1 }));
ok(run('arenaEditorLoadDraft()') === null, 'corrupt draft loads as null: extra top key');
storage.set('arenaDraft', JSON.stringify({ ...filled, edits: { ...filled.edits, blocks: [[0, 0, 7]] } }));
ok(run('arenaEditorLoadDraft()') === null, 'corrupt draft loads as null: bad block entry');
storage.set('arenaDraft', { not: 'a string' });
ok(run('arenaEditorLoadDraft()') === null, 'corrupt draft loads as null: non-string value');
storage.set('arenaDraft', JSON.stringify({ ...filled, name: 5 }));
ok(run('arenaEditorLoadDraft()') === null, 'corrupt draft loads as null: non-text name');

console.log('draft tolerates live-validated errors');
const longestKind = run('[...ARENA_DISTRICT_KINDS, ...ARENA_CATEGORY_KINDS].sort((p, q) => q.length - p.length)[0]');
const everyBlock = [];
for (let by = 0; by < 27; by++) for (let bx = 0; bx < 27; bx++) everyBlock.push([bx, by, longestKind]);
const interiorRoads = [];
for (let row = 1; row < 15; row++) for (let column = 1; column < 14; column++) interiorRoads.push([row * 16 + column, row * 16 + column + 1, 0]);
const loadStored = value => { storage.set('arenaDraft', JSON.stringify(value)); return run('arenaEditorLoadDraft()'); };
const withEdits = (edits, extra = {}) => ({ ...filled, ...extra, edits: { ...filled.edits, ...edits } });
const threeBanks = [['bank', 0, 0], ['bank', 1, 0], ['bank', 2, 0]];
ok(loadStored(withEdits({ landmarks: threeBanks }, { name: '' })) !== null, 'unnamed draft with 3 same-type landmarks loads');
ok(loadStored({ ...filled, seed: 'bad seed!' }) !== null, 'draft with a bad seed loads');
const hugeDraft = { ...filled, size: 'G', edits: { roads: interiorRoads, blocks: everyBlock, landmarks: [] } };
ok(run('arenaStaticErrors(def)', { def: hugeDraft }).some(error => error.code === 'too-large'), 'huge draft really is too large');
ok(loadStored(hugeDraft) !== null, 'too-large draft loads');
ok(loadStored(withEdits({ roads: [[8, 16, 0]] })) === null, 'draft with a ring road edit gives null');
ok(loadStored(withEdits({ landmarks: [['bank', 99, 0]] })) === null, 'draft with an out-of-bounds landmark gives null');
ok(loadStored(withEdits({ roads: [[8, 16, 0]] }, { name: '' })) === null, 'bad name plus ring road edit gives null');
ok(loadStored({ ...filled, seed: 7 }) === null, 'non-text seed gives null');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
