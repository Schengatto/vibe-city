import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = name => fs.readFileSync(path.join(rootDir, name), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext({});
for (const file of ['js/core/i18n.js', 'js/arena/arena-editor-errors.js']) vm.runInContext(readSource(file), context, { filename: file });
const run = (expression, bindings = {}) => { Object.assign(context, bindings); return vm.runInContext(expression, context); };
const plain = value => JSON.parse(JSON.stringify(value));
const target = (error, def) => plain(run('arenaEditorErrorTarget(error, def)', { error, def }));

const def = {
  edits: {
    roads: [[3, 4, 1], [10, 11, 0]],
    blocks: [[2, 5, 'park']],
    landmarks: [['hospital', 6, 7]],
  },
};

console.log('static paths');
ok(JSON.stringify(target({ code: 'road-duplicate', at: ['edits', 'roads', 1] }, def)) === JSON.stringify({ kind: 'road', a: 10, b: 11 }), 'static road path maps to road a,b');
ok(JSON.stringify(target({ code: 'block-duplicate', at: ['edits', 'blocks', 0] }, def)) === JSON.stringify({ kind: 'block', bx: 2, by: 5 }), 'static block path maps to cell');
ok(JSON.stringify(target({ code: 'landmark-bad-type', at: ['edits', 'landmarks', 0] }, def)) === JSON.stringify({ kind: 'landmark', bx: 6, by: 7 }), 'static landmark path maps to cell');
ok(target({ code: 'bad-name', at: ['name'] }, def) === null, "path ['name'] maps to null");
ok(target({ code: 'bad-shape', at: [] }, def) === null, 'empty path maps to null');
ok(target({ code: 'landmark-too-many', at: ['edits', 'landmarks'] }, def) === null, 'section-only path maps to null');
ok(target({ code: 'bad-shape', at: ['edits', 'blocks', 0] }, { edits: { blocks: ['junk'] } }) === null, 'malformed entry maps to null');

console.log('city raw values');
ok(JSON.stringify(target({ code: 'road-on-army', at: [4, 9, 1] }, def)) === JSON.stringify({ kind: 'road', a: 4, b: 9 }), 'road-on-army [a,b,on] maps to road');
ok(JSON.stringify(target({ code: 'roads-disconnected', at: 65 }, def)) === JSON.stringify({ kind: 'node', id: 65 }), 'roads-disconnected number maps to node');
ok(target({ code: 'roads-disconnected', at: 'x' }, def) === null, 'roads-disconnected non-number maps to null');
ok(JSON.stringify(target({ code: 'block-on-rail', at: [3, 1, 'park'] }, def)) === JSON.stringify({ kind: 'block', bx: 3, by: 1 }), 'block-on-rail [bx,by,kind] maps to block');
ok(JSON.stringify(target({ code: 'block-unreachable', at: [5, 6] }, def)) === JSON.stringify({ kind: 'block', bx: 5, by: 6 }), 'block-unreachable [bx,by] maps to block');
ok(JSON.stringify(target({ code: 'landmark-no-door', at: ['hospital', 2, 3] }, def)) === JSON.stringify({ kind: 'landmark', bx: 2, by: 3 }), 'landmark-no-door [type,bx,by] maps to landmark cell');
ok(JSON.stringify(target({ code: 'landmark-no-room', at: ['hospital', 4, 5] }, def)) === JSON.stringify({ kind: 'landmark', bx: 4, by: 5 }), 'landmark-no-room [type,bx,by] maps to landmark cell');
ok(target({ code: 'road-duplicate', at: ['edits', 'roads', 9] }, def) === null, 'static path out of range maps to null');
ok(target({ code: 'road-duplicate', at: ['edits', 'roads', 0] }, null) === null, 'static path without a definition maps to null');
ok(target(null, def) === null, 'missing error maps to null');

console.log('code coverage');
const codes = plain(run('ARENA_EDITOR_ERROR_CODES'));
ok(new Set(codes).size === codes.length, 'error codes are unique');
for (const code of ['too_large', 'rate_limited', 'owner_full', 'busy', 'check_failed', 'store_full', 'network', 'bad_request', 'server_error']) ok(codes.includes(code), 'server code listed: ' + code);
const sourceCodes = new Set();
for (const file of ['js/arena/arena-rules.js', 'js/arena/arena-check.js', 'js/arena/arena-city.js']) {
  for (const match of readSource(file).matchAll(/code:\s*'([^']+)'/g)) sourceCodes.add(match[1]);
}
ok(sourceCodes.size > 20, 'guard found the code literals (' + sourceCodes.size + ')');
for (const code of sourceCodes) ok(codes.includes(code), 'source code listed: ' + code);

console.log('copy');
const catalogue = plain(run('STR'));
for (const code of codes) {
  const key = 'arenaerr.' + code.replace(/-/g, '_');
  for (const lang of ['it', 'en']) {
    const text = catalogue[lang][key];
    ok(typeof text === 'string' && text.trim().length > 0, lang + ' copy for ' + key);
    if (lang === 'it') ok(!/\bturn[oi]\b/i.test(text || ''), 'no turno/turni in ' + key);
  }
}
run("LANG = 'en'");
ok(run("arenaEditorErrorText('block-unreachable')") === 'This block has no road nearby: add a road segment next to it.', 'text for block-unreachable in English');
ok(run("arenaEditorErrorText('rate_limited')") === catalogue.en['arenaerr.rate_limited'], 'text for a server code');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
