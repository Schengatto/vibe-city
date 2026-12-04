import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUiSource } from './render-test-kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext({});
vm.runInContext(`
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  var toasts = [];
  function toast(message) { toasts.push(message); }
  var coins = 0;
  var sfx = { coin() { coins++; } };
  function $() { return null; }
  function t(key, params) { return params ? key + JSON.stringify(params) : key; }
  var gameEvents = {
    handlers: {},
    on(type, handler) { (this.handlers[type] || (this.handlers[type] = [])).push(handler); },
    emit(type, payload) { for (const handler of this.handlers[type] || []) handler(payload); },
  };
`, context);
vm.runInContext(read('js/ui/rank.js'), context, { filename: 'ui/rank.js' });
vm.runInContext(read('js/missions/career.js'), context, { filename: 'missions/career.js' });

const exec = source => vm.runInContext(source, context);
const run = expr => JSON.parse(exec(`JSON.stringify((() => { const value = (${expr}); return value === undefined ? null : value; })())`));
const reset = (xp = null) => exec(`
  storeData = {}; toasts = []; coins = 0; lastRunXp = 0;
  ${xp === null ? '' : `store.set('careerXp', { v: 1, xp: ${xp} });`}
`);
const storedXp = () => run(`storeData.careerXp === undefined ? null : JSON.parse(storeData.careerXp).xp`);

console.log('1) api');
ok(run('CAREER_XP_MAX') === 10000000, 'CAREER_XP_MAX is ten million');
reset();
ok(run('careerXp()') === 0 && run('currentRankLevel()') === 0, 'empty store reads as 0 xp, level 0');
reset(750);
ok(run('careerXp()') === 750 && run('currentRankLevel()') === run('levelForXp(750)'), 'stored xp read back and leveled');
ok(run('rankLabel(0)') === 'rank.tier.rookie I' && run('rankLabel(5)') === 'rank.tier.runner III' && run('rankLabel(23)') === 'rank.tier.legend III', 'rankLabel joins tier and roman sub level');

console.log('2) bus events award the rank.js amounts');
const jobPayload = { job: 'taxi', pay: 120, tip: 3 };
reset();
exec(`gameEvents.emit('job:complete', ${JSON.stringify(jobPayload)})`);
ok(storedXp() === run(`xpForEvent('job:complete', ${JSON.stringify(jobPayload)})`) && storedXp() > 0, 'job:complete awards xpForEvent amount');
reset();
exec(`gameEvents.emit('ach:unlock', { id: 'first' })`);
ok(storedXp() === run('ACHIEVEMENT_XP'), 'ach:unlock awards ACHIEVEMENT_XP');
const runEndPayload = { mode: 'daily', complete: true, medal: 'gold', newBest: true };
reset();
exec(`var renderedRunXp = []; function renderRunXp(xp) { renderedRunXp.push(xp); }`);
exec(`gameEvents.emit('run:start', {})`);
exec(`gameEvents.emit('job:complete', ${JSON.stringify(jobPayload)})`);
exec(`gameEvents.emit('run:end', ${JSON.stringify(runEndPayload)})`);
const runTotal = run(`xpForEvent('job:complete', ${JSON.stringify(jobPayload)}) + xpForEvent('run:end', ${JSON.stringify(runEndPayload)})`);
ok(storedXp() === runTotal, 'run:end awards xpForEvent amount on top of the job');
ok(JSON.stringify(run('renderedRunXp')) === JSON.stringify([runTotal]), 'run:end renders lastRunXp through renderRunXp');
exec(`gameEvents.emit('run:start', {})`);
ok(run('lastRunXp') === 0, 'run:start resets lastRunXp');
exec(`gameEvents.emit('run:end', { mode: 'daily', complete: false })`);
ok(JSON.stringify(run('renderedRunXp')) === JSON.stringify([runTotal, 0]), 'incomplete run renders 0 run xp');

console.log('3) cap');
reset(9999990);
let result = run('awardXp(50)');
ok(result.gained === 10 && storedXp() === 10000000, 'award clipped at CAREER_XP_MAX');
exec('toasts = []; coins = 0');
result = run('awardXp(50)');
ok(result.gained === 0 && result.leveledUp === false && storedXp() === 10000000, 'award at the cap gains 0');
ok(run('toasts.length') === 0 && run('coins') === 0, 'no toast and no coin at the cap');

console.log('4) corrupt store values read as 0 and stay untouched');
for (const corrupt of ['null', '"x"', '{"v":2,"xp":5}', '{"v":1,"xp":-1}', '{"v":1,"xp":1.5}', '{"v":1,"xp":100000000}', '[]']) {
  exec(`storeData = { careerXp: ${JSON.stringify(corrupt)} }`);
  ok(run('careerXp()') === 0 && run('storeData.careerXp') === corrupt, `corrupt ${corrupt} reads as 0, not rewritten`);
}

console.log('5) invalid amounts ignored');
for (const amount of ['0', '-5', '1.5', 'NaN', 'Infinity', '"10"', 'undefined', 'null']) {
  reset(100);
  result = run(`awardXp(${amount})`);
  ok(result.gained === 0 && result.leveledUp === false && result.level === run('levelForXp(100)') && run('storeData.careerXp') === '{"v":1,"xp":100}' && run('lastRunXp') === 0, `amount ${amount} ignored`);
}

console.log('6) level up feedback');
reset();
result = run('awardXp(50)');
ok(result.gained === 50 && result.leveledUp === false && run('toasts.length') === 0 && run('coins') === 0, 'no toast below the first level');
reset();
result = run('awardXp(xpForLevel(5))');
ok(result.leveledUp === true && result.level === 5, 'multi-level jump reports the new level');
ok(JSON.stringify(run('toasts')) === JSON.stringify(['rank.up{"rank":"rank.tier.runner III"}']) && run('coins') === 1, 'one toast and one coin on a multi-level jump');
reset();
exec('var menuRankRenders = 0; function renderMenuRank() { menuRankRenders++; }');
exec('awardXp(10)');
ok(run('menuRankRenders') === 1, 'awardXp re-renders the menu rank');

console.log('7) match xp');
reset();
ok(run(`awardMatchXp({ reason: 'quit', playedFrames: 7200, place: 1, players: 4, kills: 3 })`).gained === 0 && storedXp() === null, 'quit match awards nothing');
ok(run(`awardMatchXp({ reason: 'time', playedFrames: 3599, place: 1, players: 4, kills: 3 })`).gained === 0 && storedXp() === null, 'match under 60 s awards nothing');
const validMatch = `{ reason: 'time', playedFrames: 3600, place: 1, players: 4, kills: 3 }`;
ok(run(`awardMatchXp(${validMatch})`).gained === run(`xpForMatch(${validMatch})`) && storedXp() === run(`xpForMatch(${validMatch})`), 'valid match awards xpForMatch');

console.log('8) code guards');
const indexHtml = read('index.html');
const careerTag = indexHtml.indexOf('<script src="js/missions/career.js"></script>');
ok(careerTag > indexHtml.indexOf('<script src="js/ui/rank.js"></script>') && careerTag < indexHtml.indexOf('<script src="js/ui/ui-hud.js"></script>'), 'index.html loads career.js after rank.js and before ui-*.js');
ok(!read('server/sim-runtime.js').includes('missions/career.js'), 'sim-runtime.js does not bundle career.js');
ok(!read('js/sim-worker.js').includes('missions/career.js'), 'sim-worker.js does not load career.js');
const ui = readUiSource();
const endGameBody = ui.slice(ui.indexOf('function endGame('), ui.indexOf('function startMatch('));
ok(endGameBody.includes('awardMatchXp({ reason, playedFrames: matchElapsedFrames, place: my, players: rows.length, kills: net.kills })'), 'ui-*.js endGame awards match xp in multiplayer');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
