import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');

const indexHtml = source('../index.html');
const pageScripts = [...indexHtml.matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map(match => match[1]);
const storageMoveAt = pageScripts.indexOf('core/storage-move.js');
const bootScripts = pageScripts.slice(0, storageMoveAt + 1);
const context = vm.createContext({ TextEncoder, TextDecoder, URLSearchParams, btoa, atob });
for (const file of bootScripts) vm.runInContext(source(file), context, { filename: file });
const run = expression => vm.runInContext(expression, context);

console.log('validator dependencies load before storage-move.js');
const validatorSources = source('core/import-validators.js') + source('core/storage-move.js');
const guardedNames = [...new Set([...validatorSources.matchAll(/typeof (\w+) === 'function'|typeof ([A-Z_]+) !== 'undefined'/g)].map(match => match[1] || match[2]))];
ok(storageMoveAt > 0 && guardedNames.length >= 7, `storage-move.js is in index.html and its validators guard ${guardedNames.length} globals`);
const definingScript = name => pageScripts.find(file => new RegExp(`^(?:function|const|let|var) ${name}\\b`, 'm').test(source(file)));
for (const name of guardedNames) {
  const file = definingScript(name);
  ok(file !== undefined && pageScripts.indexOf(file) < storageMoveAt, `${name} comes from ${file}, loaded before storage-move.js`);
  ok(run(`typeof ${name}`) !== 'undefined', `${name} is defined when storage-move.js decodes the import`);
}

console.log('a boot-time import keeps every career key and the daily bests');
const yesterday = '2026-12-04';
const payload = {
  'vibeCity.careerXp': { v: 1, xp: 5000 },
  'vibeCity.careerStats': { ...run('emptyCareerRecord()'), jobsDone: 3 },
  'vibeCity.careerGoals': run(`freshGoalsState('${yesterday}', emptyCareerRecord())`),
  'vibeCity.careerStreak': { v: 1, current: 2, best: 5, shields: 0, lastDay: yesterday },
  'vibeCity.careerLook': { v: 1, shirt: 2, title: null },
  'vibeCity.dailyBests': { ['daily:' + yesterday]: { score: 100, at: Date.UTC(2026, 11, 4) } },
};
context.__encoded = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(payload).map(([key, value]) => [key, JSON.stringify(value)])))).toString('base64url');
const decoded = JSON.parse(JSON.stringify(run('decodeStorageImport(__encoded)')));
ok(decoded !== null && Object.keys(payload).every(key => Object.prototype.hasOwnProperty.call(decoded, key)), `decoded keys at boot: ${Object.keys(decoded || {}).join(', ')}`);
ok(decoded !== null && JSON.parse(decoded['vibeCity.careerStats']).jobsDone === 3 && JSON.parse(decoded['vibeCity.careerStreak']).best === 5, 'decoded career values survive sanitizing');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
