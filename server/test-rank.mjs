import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const modulePath = path.resolve(here, '..', 'js', 'ui/rank.js');
const require = createRequire(import.meta.url);
const {
  RANK_TIERS, RANK_LEVEL_MAX, ROMAN, RUN_XP_BASE, MEDAL_XP, NEW_BEST_XP, ACHIEVEMENT_XP, GOAL_XP, GOALS_BONUS_XP, MATCH_MIN_FRAMES,
  xpForLevel, levelForXp, rankInfo, xpForEvent, xpForMatch,
} = require(modulePath);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('1) constants');
ok(JSON.stringify(RANK_TIERS) === '["rookie","runner","driver","pro","veteran","ace","elite","legend"]', 'tiers in order');
ok(RANK_LEVEL_MAX === 23 && JSON.stringify(ROMAN) === '["I","II","III"]', 'level max and roman numerals');
ok(JSON.stringify(RUN_XP_BASE) === '{"shift":25,"daily":50,"weekly":100,"survival":25,"race":25,"call":50}', 'run xp base table');
ok(JSON.stringify(GOAL_XP) === '{"easy":40,"medium":60,"hard":90}' && GOALS_BONUS_XP === 60, 'goal xp tiers and all-goals bonus');
ok(JSON.stringify(MEDAL_XP) === '{"gold":60,"silver":35,"bronze":15}' && NEW_BEST_XP === 20 && ACHIEVEMENT_XP === 40, 'medal, new best and achievement xp');
ok(MATCH_MIN_FRAMES === 3600, 'match min frames is 60 s at 60 fps');

console.log('2) xpForLevel curve');
let monotonic = true;
for (let level = 1; level <= RANK_LEVEL_MAX + 1; level++) if (xpForLevel(level) <= xpForLevel(level - 1)) monotonic = false;
ok(monotonic, 'xpForLevel strictly increasing');
const golden = { 0: 0, 1: 100, 2: 300, 3: 600, 6: 2100, 9: 4500, 12: 7800, 15: 12000, 18: 17100, 21: 23100, 23: 27600 };
for (const [level, xp] of Object.entries(golden)) ok(xpForLevel(Number(level)) === xp, `xpForLevel(${level}) === ${xp}`);

console.log('3) levelForXp at every boundary');
let boundariesHold = true;
for (let level = 1; level <= RANK_LEVEL_MAX; level++) {
  const threshold = xpForLevel(level);
  if (levelForXp(threshold - 1) !== level - 1 || levelForXp(threshold) !== level || levelForXp(threshold + 1) !== level) {
    boundariesHold = false;
    console.log('    boundary broken at level', level);
  }
}
ok(boundariesHold, 'levelForXp exact at threshold-1, threshold, threshold+1 for levels 1..23');
ok(levelForXp(0) === 0 && levelForXp(99) === 0 && levelForXp(27600 - 0.5) === 22, 'fractional and low xp');

console.log('4) levelForXp bad and huge input');
ok(levelForXp(1e12) === RANK_LEVEL_MAX, '1e12 caps at max level');
ok(levelForXp(Infinity) === 0, 'Infinity is non-finite, gives 0');
ok(levelForXp(-5) === 0 && levelForXp(NaN) === 0, 'negative and NaN give 0');
ok(levelForXp('500') === 0 && levelForXp(undefined) === 0 && levelForXp(null) === 0, 'string, undefined and null give 0');

console.log('5) rankInfo');
const start = rankInfo(0);
ok(start.level === 0 && start.tier === 'rookie' && start.sub === 0 && start.xpInto === 0 && start.xpNext === 100 && start.progress === 0, 'rankInfo(0)');
const mid = rankInfo(750);
ok(mid.level === 3 && mid.tier === 'runner' && mid.sub === 0 && mid.xpInto === 150 && mid.xpNext === 400 && mid.progress === 0.375, 'rankInfo mid level 3');
const legendTwo = rankInfo(xpForLevel(22));
ok(legendTwo.tier === 'legend' && legendTwo.sub === 1 && legendTwo.progress === 0, 'level 22 is legend II at zero progress');
const atMax = rankInfo(27600);
ok(atMax.level === 23 && atMax.tier === 'legend' && atMax.sub === 2 && atMax.xpNext === null && atMax.progress === 1 && atMax.xpInto === 0, 'rankInfo at max');
const beyondMax = rankInfo(1e9);
ok(beyondMax.level === 23 && beyondMax.xpNext === null && beyondMax.progress === 1 && beyondMax.xpInto === 1e9 - 27600, 'rankInfo beyond max');
const bad = rankInfo('x');
ok(bad.level === 0 && bad.xpInto === 0 && bad.progress === 0 && rankInfo(NaN).level === 0 && rankInfo(-1).xpInto === 0, 'bad xp treated as 0');
let tiersCovered = true;
for (let level = 0; level <= RANK_LEVEL_MAX; level++) {
  const info = rankInfo(xpForLevel(level));
  if (info.level !== level || info.tier !== RANK_TIERS[Math.floor(level / 3)] || info.sub !== level % 3) tiersCovered = false;
}
ok(tiersCovered, 'tier and sub match every level');

console.log('6) xpForEvent job:complete');
ok(xpForEvent('job:complete', { pay: 0 }) === 10, 'zero pay');
ok(xpForEvent('job:complete', { pay: 125 }) === 22, 'pay 125');
ok(xpForEvent('job:complete', { pay: 125, tip: 3 }) === 27, 'pay 125 with tip');
ok(xpForEvent('job:complete', { pay: 125, tip: 0 }) === 22, 'zero tip adds nothing');
ok(xpForEvent('job:complete', { pay: -50 }) === 10 && xpForEvent('job:complete', { pay: NaN }) === 10 && xpForEvent('job:complete', { pay: Infinity }) === 10, 'bad pay treated as 0');

console.log('7) xpForEvent run:end');
for (const [mode, base] of Object.entries(RUN_XP_BASE)) {
  ok(xpForEvent('run:end', { complete: true, mode }) === base, `${mode} base ${base}`);
}
for (const [medal, bonus] of Object.entries(MEDAL_XP)) {
  ok(xpForEvent('run:end', { complete: true, mode: 'shift', medal }) === 25 + bonus, `${medal} medal adds ${bonus}`);
}
ok(xpForEvent('run:end', { complete: true, mode: 'weekly', medal: 'gold', newBest: true }) === 180, 'weekly gold new best');
ok(xpForEvent('run:end', { complete: true, mode: 'daily', newBest: true }) === 70, 'new best adds 20');
ok(xpForEvent('run:end', { complete: false, mode: 'weekly', medal: 'gold', newBest: true }) === 0, 'quit run gives 0');
ok(xpForEvent('run:end', { mode: 'weekly' }) === 0 && xpForEvent('run:end', { complete: 'true', mode: 'weekly' }) === 0, 'complete must be literally true');
ok(xpForEvent('run:end', { complete: true, mode: 'nope', medal: 'gold' }) === 0, 'unknown mode gives 0 total');
ok(xpForEvent('run:end', { complete: true, mode: 'toString' }) === 0, 'toString mode gives 0');
ok(xpForEvent('run:end', { complete: true, mode: 'shift', medal: 'toString' }) === 25 && xpForEvent('run:end', { complete: true, mode: 'shift', medal: 'tin' }) === 25, 'unknown medal adds nothing');

console.log('8) xpForEvent other types');
ok(xpForEvent('ach:unlock', { id: 'first' }) === 40, 'achievement unlock');
ok(xpForEvent('car:crash', { pay: 500 }) === 0 && xpForEvent(undefined, undefined) === 0, 'unknown type gives 0');
ok(xpForEvent('job:complete') === 0 && xpForEvent('run:end', null) === 0 && xpForEvent('job:complete', 'x') === 0, 'missing payload gives 0');

console.log('9) xpForMatch');
const match = (overrides) => xpForMatch({ reason: 'time', playedFrames: 3600, place: 4, players: 4, kills: 0, ...overrides });
ok(match({ reason: 'quit' }) === 0 && match({ reason: undefined }) === 0, 'reason other than time gives 0');
ok(match({ playedFrames: 3599 }) === 0 && match({ playedFrames: 3600 }) === 20, 'playedFrames gate at 3600');
ok(match({ playedFrames: NaN }) === 0 && match({ playedFrames: undefined }) === 0, 'bad playedFrames gives 0');
ok(match({ players: 1, place: 1 }) === 20, 'solo gets no place bonus');
ok(match({ players: 2, place: 1 }) === 40 && match({ players: 2, place: 2 }) === 30, 'two players place 1 and 2');
ok(match({ players: 3, place: 3 }) === 25 && match({ players: 4, place: 4 }) === 20, 'place 3 bonus and place 4 none');
ok(match({ place: 0 }) === 20 && match({ place: 'length' }) === 20, 'bad place gives no bonus');
ok(match({ kills: 7 }) === 27 && match({ kills: 20 }) === 35, 'kills added and capped at 15');
ok(match({ kills: -3 }) === 20 && match({ kills: NaN }) === 20 && match({ kills: 'x' }) === 20 && match({ kills: Infinity }) === 20, 'bad kills give 0');
ok(xpForMatch() === 0 && xpForMatch(null) === 0 && xpForMatch('x') === 0, 'missing match gives 0');

console.log('10) loads in a bare vm context');
const bareContext = vm.createContext({});
vm.runInContext(fs.readFileSync(modulePath, 'utf8'), bareContext);
ok(vm.runInContext('rankInfo(750).tier + xpForEvent("ach:unlock") + xpForMatch({ reason: "time", playedFrames: 3600 })', bareContext) === 'runner4020', 'rank.js works in vm.createContext({})');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
