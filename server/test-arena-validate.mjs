import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadCity } from './arena-test-kit.mjs';

const require = createRequire(import.meta.url);
const validatePath = fileURLToPath(new URL('./arena-validate.js', import.meta.url));
const { loadPureScript } = require('./pure-scripts.js');
const {
  validateArenaText, checkArenaCity, _terminateCityWorker,
  ARENA_TEXT_MAX_CHARS, ARENA_MAX_REPORTED_ERRORS, MAX_PENDING_CITY_CHECKS, CITY_CHECK_TIMEOUT_MS,
} = require(validatePath);
const { arenaId } = loadPureScript('arena/arena-def.js', ['arenaId']);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaDef = (size, seed, edits = {}) => ({
  v: 1, name: 'Check arena', size, seed,
  edits: { roads: [], blocks: [], landmarks: [], ...edits },
});

console.log('# constants');
ok(ARENA_TEXT_MAX_CHARS === 32768 && ARENA_MAX_REPORTED_ERRORS === 20, 'text cap 32768 chars, at most 20 reported errors');
ok(MAX_PENDING_CITY_CHECKS === 4 && CITY_CHECK_TIMEOUT_MS === 10000, 'at most 4 pending city checks, 10 s timeout');

console.log('# validateArenaText');
const valid = validateArenaText(JSON.stringify(arenaDef('P', 'CHK001')));
ok(valid.ok === true && valid.id === arenaId(valid.json) && valid.id.length === 12, 'a valid text gives ok with the 12-char content id ' + JSON.stringify(valid.id));
ok(valid.def && valid.def.size === 'P' && Object.getPrototypeOf(valid.def) === Object.prototype, 'the parsed def is a plain object of this realm');
const tooLarge = validateArenaText(' '.repeat(40000));
ok(tooLarge.ok === false && tooLarge.error === 'too_large' && !('errors' in tooLarge), 'a 40000-char text gives too_large');
const badRoads = Array.from({ length: 500 }, () => [0, 0, 0]);
const invalid = validateArenaText(JSON.stringify(arenaDef('P', 'CHK001', { roads: badRoads })));
ok(invalid.ok === false && invalid.error === 'invalid_arena', 'a text with 500 bad roads gives invalid_arena');
ok(Array.isArray(invalid.errors) && invalid.errors.length === 20, 'the errors are capped at 20 ' + (invalid.errors || []).length);
ok(invalid.errors.every(error => Array.isArray(error.at) && typeof error.code === 'string'), 'each error has a code and an array at');
ok(JSON.stringify(JSON.parse(JSON.stringify(invalid.errors))) === JSON.stringify(invalid.errors), 'the errors are JSON-safe');
ok(validateArenaText('{').error === 'invalid_arena', 'bad JSON gives invalid_arena');

console.log('# checkArenaCity');
const validJson = valid.json;
ok(JSON.stringify(await checkArenaCity(validJson)) === '{"ok":true}', 'a city-valid arena resolves ok');

const armyDef = arenaDef('G', 'CHK001');
const armyNode = loadCity('ARENA0', JSON.stringify(armyDef)).run('nodes.findIndex(node => !node.live)');
const armyRoad = [armyNode - 1, armyNode, 1];
const armyText = validateArenaText(JSON.stringify(arenaDef('G', 'CHK001', { roads: [armyRoad] })));
ok(armyText.ok === true, 'the army road edit passes the static checks');
const armyResult = await checkArenaCity(armyText.json);
ok(armyResult.ok === false && armyResult.error === 'invalid_arena', 'a road edit on the army node resolves invalid_arena ' + JSON.stringify(armyResult));
ok((armyResult.errors || []).some(error => error.code === 'road-on-army'), 'the errors include road-on-army');

const burst = await Promise.all(Array.from({ length: 6 }, () => checkArenaCity(validJson)));
const busy = burst.filter(result => result.error === 'busy');
ok(busy.length >= 1, `6 concurrent checks give at least one busy (${busy.length})`);
ok(burst.every(result => result.ok === true || result.error === 'busy'), 'the other concurrent checks resolve ok ' + JSON.stringify(burst));

const pending = checkArenaCity(validJson);
await _terminateCityWorker();
ok((await pending).error === 'check_failed', 'terminating the worker resolves the pending check as check_failed');
ok(JSON.stringify(await checkArenaCity(validJson)) === '{"ok":true}', 'the next check starts a new worker and resolves ok');

console.log('# process lifetime');
const childScript = `const { checkArenaCity } = require(${JSON.stringify(validatePath)});
checkArenaCity(${JSON.stringify(validJson)}).then(result => console.log(JSON.stringify(result)));`;
const child = spawnSync(process.execPath, ['-e', childScript], { encoding: 'utf8', timeout: 30000 });
ok(child.status === 0 && child.stdout.trim() === '{"ok":true}', 'a process gets its pending answer, then exits on its own ' + JSON.stringify({ status: child.status, out: child.stdout.trim(), err: (child.stderr || '').slice(0, 200) }));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
