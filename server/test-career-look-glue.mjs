import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import { extractTopLevel } from './render-test-kit.mjs';
const { JS_DIR } = runtime;
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const { ACH_CATALOGUE } = require(path.join(JS_DIR, 'achievements/achievements.js'));
const achByCategory = {};
for (const row of ACH_CATALOGUE) (achByCategory[row.cat] || (achByCategory[row.cat] = [])).push(row.id);
const shirtColours = source('net/net-connect.js').match(/const NET_SHIRTS = \[([^\]]*)\]/)[1].match(/#[0-9a-fA-F]{6}/g);

const NET_SHIRTS_SOURCE = `var NET_SHIRTS = ${JSON.stringify(shirtColours)};`;
function makeGlue({ level = 0, record = {}, streak = {}, achUnlockedIds = [], careerLook, careerSeen } = {}) {
  const context = vm.createContext({ Object, Array, Math, Number, JSON, Date, Set, console });
  vm.runInContext(`${NET_SHIRTS_SOURCE}
    var storeData = {};
    var store = {
      get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
      set(key, value) { storeData[key] = JSON.stringify(value); },
    };
    var toasts = [];
    var careerToastQueue = { push(text) { toasts.push(text); } };
    var t = (key, params) => params ? key + JSON.stringify(params) : key;
    var rankLabel = value => 'rank' + value;
    var rankState = { level: ${level} };
    var currentRankLevel = () => rankState.level;
    var careerRecordListeners = [];
    var careerGoalListeners = [];
    var gameEvents = { handlers: {}, on(type, handler) { (this.handlers[type] || (this.handlers[type] = [])).push(handler); } };
    var achProgress = { unlocked: ${JSON.stringify(Object.fromEntries(achUnlockedIds.map(id => [id, 1])))} };
    var player = { shirt: '#e0533a' };
    var netState = { on: false };
    var netActive = () => netState.on;
  `, context);
  for (const file of ['achievements/achievements-freight-rules.js', 'achievements/achievements-rules.js', 'achievements/achievements.js', 'missions/career-rewards.js', 'missions/career-record.js', 'missions/career-streak.js']) vm.runInContext(source(file), context, { filename: file });
  context.__seed = { record: { ...plain(vm.runInContext('emptyCareerRecord()', context)), ...record }, streak: { v: 1, current: 0, best: 0, shields: 0, lastDay: null, ...streak }, careerLook, careerSeen };
  vm.runInContext(`
    storeData.careerStats = JSON.stringify(__seed.record);
    storeData.careerStreak = JSON.stringify(__seed.streak);
    if (__seed.careerLook !== undefined) storeData.careerLook = JSON.stringify(__seed.careerLook);
    if (__seed.careerSeen !== undefined) storeData.careerSeen = JSON.stringify(__seed.careerSeen);
    function loadCareerRecord() { return sanitizeCareerRecord(store.get('careerStats', null)) || emptyCareerRecord(); }
    function loadCareerStreak() { return sanitizeStreak(store.get('careerStreak', null)) || emptyStreak(); }
  `, context);
  vm.runInContext(source('missions/career-look.js'), context, { filename: 'missions/career-look.js' });
  const run = expression => plain(vm.runInContext(expression, context));
  return { context, run, toasts: () => run('toasts'), seen: () => run("store.get('careerSeen', null)") };
}

const veteran = makeGlue({ level: 9, streak: { best: 7, current: 1, lastDay: '2026-12-05' }, record: { goalsDone: 50 } });
const veteranSeen = veteran.seen();
ok(veteran.toasts().length === 1 && veteran.toasts()[0].startsWith('look.summary') && veteran.toasts()[0].includes('"n":5'), 'seen_first_run_single_summary a veteran with an empty careerSeen gets one summary toast');
ok(veteranSeen.v === 1 && veteranSeen.ids.length === 6 && veteranSeen.ids.includes('shirt:3') && veteranSeen.ids.includes('shirt:8') && veteranSeen.ids.includes('shirt:10'), 'seen_first_run_single_summary careerSeen then holds every unlocked id');
veteran.run('checkUnlocks({ firstRun: false })');
ok(veteran.toasts().length === 1, 'seen_first_run_single_summary a second pass adds no toast');

const rookie = makeGlue();
ok(rookie.toasts().length === 0 && rookie.seen().ids.join() === 'shirt:0', 'seen_first_run_single_summary a new player gets no toast and only the default shirt marked seen');

const settled = makeGlue({ level: 3, careerSeen: { v: 1, ids: ['shirt:0', 'shirt:1'] } });
ok(settled.toasts().length === 0, 'seen_new_unlock_one_toast nothing new on load gives no toast');
settled.run('rankState.level = 6; careerRecordListeners.forEach(listener => listener({}))');
ok(settled.toasts().length === 1 && settled.toasts()[0].startsWith('look.unlocked') && settled.toasts()[0].includes('look.shirt{\\"n\\":3}'), 'seen_new_unlock_one_toast a record change after a rank up toasts the new shirt once');
settled.run('careerRecordListeners.forEach(listener => listener({})); careerGoalListeners.forEach(listener => listener([0]))');
ok(settled.toasts().length === 1 && settled.seen().ids.includes('shirt:2'), 'seen_new_unlock_one_toast repeated events never toast the same reward twice');
settled.run('rankState.level = 21; careerGoalListeners.forEach(listener => listener([0]))');
ok(settled.toasts().length === 1 + 6, 'seen_new_unlock_one_toast each later reward gets its own toast');
settled.run("rankState.level = 21; gameEvents.handlers['ach:unlock'].forEach(handler => handler({ id: 'x' }))");
ok(settled.toasts().length === 7, 'achievement unlock event re-checks without duplicates');

const achiever = makeGlue({ careerSeen: { v: 1, ids: ['shirt:0'] } });
achiever.run(`achProgress.unlocked = ${JSON.stringify(Object.fromEntries(achByCategory.chaos.map(id => [id, 1])))}; gameEvents.handlers['ach:unlock'].forEach(handler => handler({ id: 'tankDriver' }))`);
ok(achiever.toasts().length === 1 && achiever.toasts()[0].includes('look.title.chaos'), 'seen_new_unlock_one_toast completing a category toasts its title');

const corruptSeen = makeGlue({ level: 3, careerSeen: { v: 2, ids: 'x' } });
ok(corruptSeen.toasts().length === 1 && corruptSeen.toasts()[0].startsWith('look.summary'), 'look_rejects_corrupt a corrupt careerSeen is treated as a first run');
const wrongIds = makeGlue({ careerSeen: { v: 1, ids: [5, null, 'shirt:0'] } });
ok(wrongIds.toasts().length === 0 && wrongIds.run('lookLoadSeen().size') === 1, 'look_rejects_corrupt non-string seen ids are ignored without throwing');

const corruptStored = makeGlue({ level: 21, careerLook: 'garbage' });
ok(JSON.stringify(corruptStored.run('currentLook()')) === '{"shirt":0,"title":null}', 'look_rejects_corrupt a corrupt stored look reads as the default look');
const rawStored = makeGlue({ level: 21, careerLook: { v: 1, shirt: 99, title: 'hax' } });
ok(JSON.stringify(rawStored.run('currentLook()')) === '{"shirt":0,"title":null}', 'look_rejects_corrupt an out of range stored look reads as the default look');

const chooser = makeGlue({ level: 9 });
ok(JSON.stringify(chooser.run('setLook({ shirt: 3, title: null })')) === '{"shirt":3,"title":null}' && chooser.run("store.get('careerLook', null)").shirt === 3 && chooser.run("store.get('careerLook', null)").v === 1, 'setLook stores a versioned look for an unlocked shirt');
ok(chooser.run('currentLook().shirt') === 3, 'currentLook reads the stored look back');
ok(JSON.stringify(chooser.run('setLook({ shirt: 7, title: "legend" })')) === '{"shirt":0,"title":null}', 'look_locked_falls_back setLook with locked picks stores the default look');
chooser.run('setLook({ shirt: 3, title: null })');
chooser.run('rankState.level = 0');
ok(chooser.run('currentLook().shirt') === 0, 'look_locked_falls_back a saved shirt that is no longer unlocked reads as default');

const wearer = makeGlue({ level: 9 });
ok(wearer.run('lookShirtColor(player)') === '#e0533a', 'lookShirtColor keeps the player shirt when no look is stored');
wearer.run('setLook({ shirt: 3, title: null })');
ok(wearer.run('lookShirtColor(player)') === shirtColours[3], 'lookShirtColor returns the look colour for the local player');
ok(wearer.run('lookShirtColor({ shirt: "#111111" })') === '#111111', 'lookShirtColor leaves other people alone');
wearer.run('netState.on = true');
ok(wearer.run('lookShirtColor(player)') === '#e0533a', 'lookShirtColor yields to the room shirt in multiplayer');
ok(wearer.run('lookUnlockText(CAREER_REWARDS.find(reward => reward.id === "shirt:4"))').startsWith('look.unlock.rank') && wearer.run('lookUnlockText(CAREER_TITLES[0])').includes('ach.cat.jobs') && wearer.run('lookUnlockText(CAREER_SHIRT_UNLOCKS[11])').startsWith('look.unlock.mpWins'), 'lookUnlockText names the requirement by unlock type');

const runSource = source('runs/run.js');
ok(/typeof lookShirtColor === 'function' \? lookShirtColor\(person\) : person\.shirt/.test(runSource), 'playerOutfit reads the look shirt behind a typeof guard');
const outfitContext = vm.createContext({ runConfig: null });
vm.runInContext(['SHIFT_SCORED_MODES', 'isPatrolShiftRun', 'isXmasRun', 'POLICE_UNIFORM', 'SANTA_OUTFIT', 'JOB_UNIFORMS', 'jobUniform', 'playerOutfit'].map(name => extractTopLevel(runSource.replace(/\r\n/g, '\n'), name)).join('\n'), outfitContext);
ok(vm.runInContext("playerOutfit({ shirt: '#123456', hair: '#000000' }).shirt", outfitContext) === '#123456', 'playerOutfit default path is unchanged without the look module');
outfitContext.lookShirtColor = () => '#abcdef';
ok(vm.runInContext("playerOutfit({ shirt: '#123456', hair: '#000000' }).shirt", outfitContext) === '#abcdef', 'playerOutfit uses the look shirt when the player has no uniform');
vm.runInContext("runConfig = { mode: 'shift', job: 'patrol' }", outfitContext);
ok(vm.runInContext("playerOutfit({ shirt: '#123456', hair: '#000000' }).shirt", outfitContext) === '#20407a', 'playerOutfit keeps the police uniform over the look');

const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptAt('missions/career-rewards.js') > 0 && scriptAt('missions/career-rewards.js') < scriptAt('missions/career-look.js'), 'career-rewards.js loads before the look glue');
ok(scriptAt('missions/career-look.js') > scriptAt('missions/career-goals-run.js') && scriptAt('missions/career-look.js') > scriptAt('achievements/achievements-run.js') && scriptAt('missions/career-look.js') > scriptAt('ui/career-toast.js') && scriptAt('missions/career-look.js') < scriptAt('ui/ui-hud.js'), 'career-look.js loads after goals, streak, toast and achievements glue and before ui-*.js');

const vehiclesSource = source('render/render-vehicles.js');
ok((vehiclesSource.match(/c\.driver === 'player' \? playerOutfit\(player\)\.shirt :/g) || []).length === 2 && !/player\.shirt/.test(vehiclesSource), 'render-vehicles draws the player driver in the same outfit shirt as on foot');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
