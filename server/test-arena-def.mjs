import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadCity } from './arena-test-kit.mjs';
import { readCitySource } from './render-test-kit.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = name => fs.readFileSync(path.join(rootDir, name), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const bare = vm.createContext({});
for (const file of ['js/arena/arena-def.js', 'js/arena/arena-rules.js']) vm.runInContext(readSource(file), bare, { filename: file });
const call = expression => vm.runInContext(expression, bare);
bare.input = null;
const parse = value => { bare.input = typeof value === 'string' ? value : JSON.stringify(value); return call('parseArenaJson(input)'); };
const codesOf = value => (parse(value).errors || []).map(error => error.code);

const baseDef = () => ({
  v: 1, name: 'Test Arena', size: 'P', seed: 'ABCD12',
  edits: { roads: [[9, 10, 0], [9, 17, 1]], blocks: [[1, 1, 'park'], [0, 0, 'port']], landmarks: [['bank', 3, 3], ['police', 5, 5]] },
});
const withEdits = edits => ({ ...baseDef(), edits: { ...baseDef().edits, ...edits } });
const withField = (field, value) => ({ ...baseDef(), [field]: value });

console.log('lattice matches the generator');
for (const [size, code] of [['P', 'PLAT01'], ['M', 'MLAT01'], ['G', 'GLAT01']]) {
  const generated = loadCity(code).run('({ nx: NX, ny: NY, cols: DISTRICT_COLS, rows: DISTRICT_ROWS })');
  bare.size = size;
  ok(JSON.stringify(call('arenaLattice(size)')) === JSON.stringify(generated), 'arenaLattice(' + size + ') equals the lattice of ' + code);
}

console.log('canonical form and id');
const parsed = parse(baseDef());
ok(parsed.ok === true, 'valid definition with all edit kinds parses');
const shuffled = `{
  "edits": {
    "landmarks": [["police", 5, 5], ["bank", 3, 3]],
    "blocks": [[0, 0, "port"], [1, 1, "park"]],
    "roads": [[9, 17, 1], [9, 10, 0]]
  },
  "seed": "ABCD12", "size": "P", "name": "  Test Arena ", "v": 1
}`;
const reparsed = parse(shuffled);
ok(reparsed.ok && reparsed.json === parsed.json && reparsed.id === parsed.id, 'shuffled keys, edits, indentation and padded name give the same json and id');
ok(parsed.json === JSON.stringify(JSON.parse(parsed.json)), 'canonical json has no whitespace');
ok(parsed.json.startsWith('{"v":1,"name":"Test Arena","size":"P","seed":"ABCD12","edits":{"roads":[[9,10,0],[9,17,1]],"blocks":[[0,0,"port"],[1,1,"park"]],"landmarks":[["police",5,5],["bank",3,3]]}}'), 'canonical key order and sort order');
ok(parse(parsed.json).json === parsed.json, 'canonical json is a fixed point');
ok(/^[0-9a-z]{12}$/.test(parsed.id), 'id is 12 chars of [0-9a-z]');
ok(parsed.id === 'n0d3qha9xdzj', 'id is pinned across runtimes');
ok(parse(withField('name', 'Other Arena')).id !== parsed.id, 'ids differ when only the name differs');
ok(JSON.stringify(parsed.def) === parsed.json, 'def is the canonical object');

console.log('static rules, one failing case per code');
ok(codesOf(withField('v', 2)).includes('bad-version'), 'v 2 is bad-version');
ok(codesOf(withField('name', '')).includes('bad-name'), 'empty name is bad-name');
ok(codesOf(withField('name', '   ')).includes('bad-name'), 'blank name is bad-name');
ok(codesOf(withField('name', 'x'.repeat(33))).includes('bad-name'), '33 code points is bad-name');
ok(codesOf(withField('name', 'a\u0007b')).includes('bad-name'), 'control character is bad-name');
ok(codesOf(withField('name', 5)).includes('bad-name'), 'non-text name is bad-name');
ok(parse(withField('name', '\u{1F600}'.repeat(32))).ok, '32 emoji name is accepted');
ok(codesOf(withField('name', '\u{1F600}'.repeat(33))).includes('bad-name'), '33 emoji name is bad-name');
ok(codesOf(withField('name', 'evil\u202Ename')).includes('bad-name'), 'bidi override is bad-name');
ok(codesOf(withField('name', 'zero\u200Bwidth')).includes('bad-name'), 'zero-width space is bad-name');
ok(codesOf(withField('size', 'X')).includes('bad-size'), 'size X is bad-size');
ok(codesOf(withField('size', 'I')).includes('bad-size'), 'island size I is bad-size');
ok(codesOf(withField('size', ['P'])).includes('bad-size'), 'array size is bad-size');
ok(codesOf(withField('seed', 'ab')).includes('bad-seed'), 'seed ab is bad-seed');
ok(codesOf(withField('seed', 'abcd12')).includes('bad-seed'), 'lowercase seed is bad-seed');
ok(codesOf(withEdits({ blocks: Array.from({ length: 1500 }, () => [0, 0, 'mixed']) })).includes('too-large'), 'canonical bytes over 16384 is too-large');
const multibyteOversize = withEdits({ blocks: [[0, 0, 'é'.repeat(9000)]] });
bare.oversize = multibyteOversize;
const oversizeCanonical = call('canonicalArenaJson(oversize)');
ok(oversizeCanonical.length <= 16384 && Buffer.byteLength(oversizeCanonical, 'utf8') > 16384, 'multibyte fixture is within 16384 UTF-16 units but over 16384 UTF-8 bytes');
ok(codesOf(multibyteOversize).includes('too-large'), 'size cap counts UTF-8 bytes, not UTF-16 units');
ok(codesOf(withEdits({ roads: [[9, 12, 1]] })).includes('road-not-adjacent'), 'non-adjacent road');
ok(codesOf(withEdits({ roads: [[10, 9, 1]] })).includes('road-not-adjacent'), 'reversed road');
ok(codesOf(withEdits({ roads: [[7, 8, 1]] })).includes('road-not-adjacent'), 'road wrapping to the next lattice row');
ok(codesOf(withEdits({ roads: [[60, 64, 1]] })).includes('road-not-adjacent'), 'road past the last node');
ok(codesOf(withEdits({ roads: [[0, 1, 0]] })).includes('road-ring-locked'), 'ring street row is locked');
ok(codesOf(withEdits({ roads: [[0, 8, 0]] })).includes('road-ring-locked'), 'ring street column is locked');
const duplicateCodes = codesOf(withEdits({ roads: [[9, 10, 1], [9, 10, 0]] }));
ok(duplicateCodes.includes('road-duplicate') && !duplicateCodes.includes('road-ring-locked'), 'inner duplicate road is road-duplicate only');
ok(codesOf(withEdits({ blocks: [[14, 0, 'park']] })).includes('block-out-of-bounds'), 'block bx = cols is out of bounds');
ok(codesOf(withEdits({ blocks: [[0, -1, 'park']] })).includes('block-out-of-bounds'), 'negative block is out of bounds');
ok(codesOf(withEdits({ blocks: [[0, 0, 'lava']] })).includes('block-bad-kind'), 'kind lava is block-bad-kind');
ok(codesOf(withEdits({ blocks: [[2, 2, 'park'], [2, 2, 'plaza']] })).includes('block-duplicate'), 'duplicate block cell');
ok(codesOf(withEdits({ landmarks: [['castle', 1, 1]] })).includes('landmark-bad-type'), 'landmark castle is landmark-bad-type');
ok(codesOf(withEdits({ landmarks: [['bank', 14, 0]] })).includes('landmark-out-of-bounds'), 'landmark out of bounds');
ok(codesOf(withEdits({ landmarks: [['police', 1, 1], ['police', 2, 2], ['police', 3, 3]] })).includes('landmark-too-many'), 'three police is landmark-too-many');
ok(codesOf(withEdits({ landmarks: [['police', 1, 1], ['police', 2, 2]] })).length === 0, 'two police are accepted');
const noEdits = baseDef(); delete noEdits.edits;
ok(codesOf(noEdits).includes('bad-shape'), 'missing edits is bad-shape');
ok(codesOf(withEdits({ roads: [[9, 10, 2]] })).includes('bad-shape'), 'road switch outside 0/1 is bad-shape');
ok(codesOf(withEdits({ blocks: [[0, 0]] })).includes('bad-shape'), 'short block entry is bad-shape');
ok(codesOf({ ...baseDef(), extra: 1 }).includes('bad-shape'), 'unknown top-level key is bad-shape');
ok(codesOf('[]').includes('bad-shape') && codesOf('null').includes('bad-shape'), 'non-object json is bad-shape');
ok(codesOf('{').includes('bad-json'), 'text { is bad-json');
ok(codesOf('x'.repeat(140000)).includes('too-large'), 'oversized text is too-large without parsing');
ok(codesOf(withEdits({ roads: [[9, 12, 1]] })).length === 1, 'a single violation yields a single error');
const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const firstErrorAt = value => parse(value).errors[0].at;
for (const badName of ['\uD800x', 'a\u2028b', 'a\u2029b', '\uE000x', '\u3164\u3164', '\u2800', '   ', 'e\u0301\u0301\u0301\u0301']) {
  ok(codesOf(withField('name', badName)).includes('bad-name'), 'name ' + JSON.stringify(badName) + ' is bad-name');
}
for (const goodName of ['Caf\u00E9', 'e\u0301', 'Citt\u00E0 1', '\u6771\u4EAC']) {
  ok(parse(withField('name', goodName)).ok, 'name ' + JSON.stringify(goodName) + ' is accepted');
}
console.log('error locations are paths');
ok(sameJson(firstErrorAt(withEdits({ roads: [[0, 0, 7]] })), ['edits', 'roads', 0]), 'bad road entry reports edits.roads.0');
ok(sameJson(firstErrorAt(withEdits({ blocks: [[1, 1, 'park'], [0, 0, 'lava']] })), ['edits', 'blocks', 1]), 'bad block kind reports edits.blocks.1');
ok(sameJson(firstErrorAt(withEdits({ landmarks: [['castle', 1, 1]] })), ['edits', 'landmarks', 0]), 'bad landmark type reports edits.landmarks.0');
ok(sameJson(firstErrorAt(withEdits({ roads: 'x' })), ['edits', 'roads']), 'non-array section reports edits.roads');
ok(sameJson(firstErrorAt(withField('name', '')), ['name']), 'bad name reports name');
ok(sameJson(firstErrorAt(withField('size', 'X')), ['size']), 'bad size reports size');
ok(sameJson(firstErrorAt(withField('seed', 'ab')), ['seed']), 'bad seed reports seed');
ok(sameJson(firstErrorAt(withField('v', 2)), ['v']), 'bad version reports v');
ok(sameJson(firstErrorAt('[]'), []) && sameJson(firstErrorAt('null'), []), 'non-object definition reports the empty path');
ok(sameJson(firstErrorAt('{'), []), 'unparsable text reports the empty path');
ok(sameJson(firstErrorAt('x'.repeat(140000)), []), 'oversized text reports the empty path');
const oversizedErrors = parse(withEdits({ blocks: Array.from({ length: 1500 }, () => [0, 0, 'mixed']) })).errors;
ok(oversizedErrors.some(error => error.code === 'too-large' && sameJson(error.at, [])), 'oversized definition reports the empty path');
let deepEntry = [];
for (let depth = 0; depth < 20000; depth++) deepEntry = [deepEntry];
bare.deepDef = withEdits({ roads: [deepEntry] });
let serialisable = true;
try { JSON.stringify(call('arenaStaticErrors(deepDef)')); } catch { serialisable = false; }
ok(serialisable, 'errors for a 20000-deep entry serialise without throwing');
const medium = { ...baseDef(), size: 'M', edits: { roads: [[0, 1, 1]], blocks: [[13, 26, 'plaza']], landmarks: [] } };
ok(codesOf(medium).join() === 'road-ring-locked', 'medium lattice allows block 13,26 and flags the ring road');

console.log('decodeArenaGlobal');
bare.value = undefined;
ok(call('decodeArenaGlobal(value)') === null, 'undefined is null');
bare.value = '{';
ok(call('decodeArenaGlobal(value)') === null, 'bad json is null');
bare.value = 42;
ok(call('decodeArenaGlobal(value)') === null, 'non-string is null');
bare.value = parsed.json;
ok(JSON.stringify(call('decodeArenaGlobal(value)')) === parsed.json, 'valid json returns the def');
bare.value = JSON.stringify(withField('name', 'zero​width'));
ok(call('decodeArenaGlobal(value)')?.name === 'zero​width' && codesOf(bare.value).includes('bad-name'), 'decode skips the name check that the store still runs');
bare.value = JSON.stringify(withField('name', 5));
ok(call('decodeArenaGlobal(value)') === null && call('arenaDecodeError(value).message').includes('without a name'), 'a non-text name still does not decode');

console.log('bundle and load order');
const bundleRun = loadCity('PLAT01').run;
ok(bundleRun('typeof arenaStaticErrors') === 'function' && bundleRun('typeof decodeArenaGlobal') === 'function', 'bundle exposes the arena codec');
ok(bundleRun('LM_DEFS.length') === 7 && bundleRun('MAP_DIMS.G.join()') === '368,368', 'LM_DEFS and MAP_DIMS live in the bundle');
ok(bundleRun('MAP_W') === 184, 'room-code city still sized from MAP_DIMS');
const cityLines = readCitySource();
ok(!/const MAP_DIMS\b|const LM_DEFS\b/.test(cityLines), 'the city-* files do not declare MAP_DIMS or LM_DEFS');
const arenaSource = readSource('js/arena/arena-def.js') + readSource('js/arena/arena-rules.js');
ok(!/\b(random|hashStr|ROOM_CODE)\b/.test(arenaSource), 'arena codec files reference no city globals');
const indexHtml = readSource('index.html');
const scriptIndex = name => indexHtml.indexOf(`<script src="js/${name}"></script>`);
const arenaLoadOrder = ['arena/arena-def.js', 'arena/arena-rules.js', 'arena/arena-city.js', 'arena/arena-check.js', 'world/city-layout.js'];
const pageLoadOrder = [...arenaLoadOrder.slice(0, -1), 'arena/arena-boot.js', 'world/city-layout.js'];
const scriptTags = pageLoadOrder.map(name => `  <script src="js/${name}"></script>`).join('\n');
ok(indexHtml.replace(/\r\n/g, '\n').includes(scriptTags) && scriptIndex('core/i18n.js') < scriptIndex('arena/arena-def.js'), 'index.html loads the arena files and arena-boot.js in order right before city-layout.js');
const filesLine = /\['core\/dmath\.js'[^\]]*\]/;
const listedOrder = ["'core/i18n.js'", ...arenaLoadOrder.map(name => `'${name}'`)].join(', ');
for (const file of ['server/sim-runtime.js', 'js/sim-worker.js']) {
  ok(readSource(file).match(filesLine)[0].includes(listedOrder), file + ' lists the arena files in order between i18n.js and city-layout.js');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
