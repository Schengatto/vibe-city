import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const rewards = require(path.join(JS_DIR, 'missions/career-rewards.js'));
const { ACH_CATALOGUE } = require(path.join(JS_DIR, 'achievements/achievements.js'));
const { evaluateUnlocks, sanitizeLook, newlyUnlocked, careerIsStoredLook, CAREER_SHIRT_UNLOCKS, CAREER_TITLES } = rewards;

const achByCategory = {};
for (const row of ACH_CATALOGUE) (achByCategory[row.cat] || (achByCategory[row.cat] = [])).push(row.id);
const baseContext = { level: 0, achUnlocked: new Set(), achByCategory, record: { goalsDone: 0, mpWins: 0 }, streak: { best: 0 } };
const unlockedWith = changes => evaluateUnlocks({ ...baseContext, ...changes });
const shirtIds = set => [...set].filter(id => id.startsWith('shirt:'));

ok(CAREER_SHIRT_UNLOCKS.length === 12 && CAREER_TITLES.length === 8, 'catalogue holds 12 shirts and 8 titles');
ok(CAREER_SHIRT_UNLOCKS.slice(1, 8).map(entry => entry.unlock.value).join() === '3,6,9,12,15,18,21', 'shirts 1..7 unlock at rank 3,6,9,12,15,18,21');
ok(CAREER_SHIRT_UNLOCKS.slice(8).map(entry => entry.unlock.type + ':' + entry.unlock.value).join() === 'streakBest:7,streakBest:30,goalsDone:50,mpWins:10', 'shirts 8..11 unlock by streak, goals and multiplayer wins');

const atZero = unlockedWith({});
ok(shirtIds(atZero).join() === 'shirt:0' && atZero.size === 1, 'unlock_rank_shirts level 0 unlocks only the default shirt');
ok(shirtIds(unlockedWith({ level: 9 })).join() === 'shirt:0,shirt:1,shirt:2,shirt:3', 'unlock_rank_shirts level 9 unlocks shirts 0..3');
ok(shirtIds(unlockedWith({ level: 2 })).join() === 'shirt:0', 'unlock_rank_shirts level 2 is below the first threshold');
ok(unlockedWith({ level: 21 }).has('title:legend') && !unlockedWith({ level: 20 }).has('title:legend'), 'unlock_title_rank Legend I at level 21 only');

const jobsIds = achByCategory.jobs;
ok(unlockedWith({ achUnlocked: new Set(jobsIds) }).has('title:jobs'), 'unlock_title_category every jobs achievement unlocks title:jobs');
ok(!unlockedWith({ achUnlocked: new Set(jobsIds.slice(1)) }).has('title:jobs'), 'unlock_title_category one achievement missing keeps the title locked');
ok(!unlockedWith({ achUnlocked: new Set(jobsIds) }).has('title:skill'), 'unlock_title_category is per category');
ok(!unlockedWith({ achByCategory: { jobs: [] } }).has('title:jobs'), 'unlock_title_category an empty category never unlocks');

const streakGoalsMp = unlockedWith({ streak: { best: 30 }, record: { goalsDone: 100, mpWins: 25 } });
ok(['shirt:8', 'shirt:9', 'shirt:10', 'shirt:11', 'title:streak14', 'title:goals100', 'title:mpWins25'].every(id => streakGoalsMp.has(id)), 'unlock_streak_goals_mp every threshold reached unlocks its shirt and title');
const justBelow = unlockedWith({ streak: { best: 6 }, record: { goalsDone: 49, mpWins: 9 } });
ok(!['shirt:8', 'shirt:10', 'shirt:11'].some(id => justBelow.has(id)), 'unlock_streak_goals_mp one below each threshold stays locked');
ok(unlockedWith({ streak: { best: 14 } }).has('title:streak14') && !unlockedWith({ streak: { best: 13 } }).has('title:streak14'), 'unlock_streak_goals_mp streak title at 14');
ok(evaluateUnlocks({ level: 3 }).has('shirt:1'), 'evaluateUnlocks tolerates a context without achievements, record and streak');

const lockedOnly = atZero;
ok(sanitizeLook({ v: 1, shirt: 5, title: 'jobs' }, lockedOnly).shirt === 0, 'look_locked_falls_back shirt 5 at level 0 becomes 0');
ok(sanitizeLook({ v: 1, shirt: 0, title: 'jobs' }, lockedOnly).title === null, 'look_locked_falls_back a locked title becomes null');
ok(sanitizeLook({ shirt: 0, title: 'nope' }, unlockedWith({ level: 21 })).title === null, 'look_locked_falls_back an unknown title becomes null');
const fullLook = sanitizeLook({ shirt: 3, title: 'legend' }, unlockedWith({ level: 21 }));
ok(fullLook.shirt === 3 && fullLook.title === 'legend', 'sanitizeLook keeps an unlocked shirt and title');

const corruptLooks = [null, undefined, 'x', 7, [], { shirt: '3' }, { shirt: 1.5 }, { shirt: -1 }, { shirt: 99 }, { shirt: NaN }, { title: 5 }, { title: {} }, { shirt: { toString: () => '0' } }];
ok(corruptLooks.every(value => JSON.stringify(sanitizeLook(value, unlockedWith({ level: 21 }))) === '{"shirt":0,"title":null}'), 'look_rejects_corrupt garbage values give the default look');
ok(corruptLooks.every(value => !careerIsStoredLook(value)) && careerIsStoredLook({ v: 1, shirt: 11, title: 'legend' }) && careerIsStoredLook({ v: 1, shirt: 0, title: null }), 'look_rejects_corrupt stored-shape check accepts only known shirts and titles');
ok(!careerIsStoredLook({ v: 2, shirt: 0, title: null }) && !careerIsStoredLook({ v: 1, shirt: 12, title: null }) && !careerIsStoredLook({ v: 1, shirt: 0, title: 'x' }), 'look_rejects_corrupt wrong version, shirt range and title id rejected');

ok(newlyUnlocked(new Set(['shirt:0', 'shirt:1', 'title:jobs']), new Set(['shirt:0', 'shirt:1'])).join() === 'title:jobs', 'newlyUnlocked returns only ids not yet seen');
ok(newlyUnlocked(new Set(['shirt:0']), new Set(['shirt:0', 'shirt:1'])).length === 0, 'newlyUnlocked ignores seen ids that are no longer unlocked');

const netSource = source('net/net-connect.js');
const serverConfigSource = fs.readFileSync(path.join(JS_DIR, '..', 'server', 'server-config.js'), 'utf8');
const shirtColours = netSource.match(/const NET_SHIRTS = \[([^\]]*)\]/)[1].match(/#[0-9a-fA-F]{6}/g);
ok(shirtColours.length === 12 && new Set(shirtColours.map(colour => colour.toLowerCase())).size === 12, 'net_shirts_twelve client palette has 12 distinct colours');
ok(/const SHIRTS = 12;/.test(serverConfigSource), 'net_shirts_twelve server SHIRTS is 12');
ok(!shirtColours.some(colour => colour.toLowerCase() === '#20407a') && shirtColours[0] === '#e0533a', 'net_shirts_twelve police blue absent and default stays #e0533a');

const STR = new Function('localStorage', 'navigator', 'document', source('core/i18n.js') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);
const requiredKeys = [...CAREER_TITLES.map(title => 'look.title.' + title.name), 'look.shirt', 'look.unlocked', 'look.summary', 'look.unlock.rank', 'look.unlock.achCategory', 'look.unlock.streakBest', 'look.unlock.goalsDone', 'look.unlock.mpWins'];
for (const language of ['it', 'en']) {
  const missing = requiredKeys.filter(key => typeof STR[language][key] !== 'string' || !STR[language][key].trim());
  ok(missing.length === 0, `i18n_look_keys ${language} has every look key (${missing.join(',') || 'none missing'})`);
}
ok(requiredKeys.every(key => !/\bturn[io]\b/i.test(STR.it[key])), 'i18n_look_keys Italian never says turno or turni');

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
  for (const file of ['achievements/achievements.js', 'missions/career-rewards.js', 'missions/career-record.js', 'missions/career-streak.js']) vm.runInContext(source(file), context, { filename: file });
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
vm.runInContext(runSource.split('\n').filter(line => /^const (SHIFT_SCORED_MODES|VEHICLE_LOCKED_MODES|isPatrolShiftRun|POLICE_UNIFORM|playerOutfit)\b/.test(line)).join('\n'), outfitContext);
ok(vm.runInContext("playerOutfit({ shirt: '#123456', hair: '#000000' }).shirt", outfitContext) === '#123456', 'playerOutfit default path is unchanged without the look module');
outfitContext.lookShirtColor = () => '#abcdef';
ok(vm.runInContext("playerOutfit({ shirt: '#123456', hair: '#000000' }).shirt", outfitContext) === '#abcdef', 'playerOutfit uses the look shirt when the player has no uniform');
vm.runInContext("runConfig = { mode: 'shift', job: 'patrol' }", outfitContext);
ok(vm.runInContext("playerOutfit({ shirt: '#123456', hair: '#000000' }).shirt", outfitContext) === '#20407a', 'playerOutfit keeps the police uniform over the look');

const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptAt('missions/career-rewards.js') > 0 && scriptAt('missions/career-rewards.js') < scriptAt('missions/career-look.js'), 'career-rewards.js loads before the look glue');
ok(scriptAt('missions/career-look.js') > scriptAt('missions/career-goals-run.js') && scriptAt('missions/career-look.js') > scriptAt('achievements/achievements-run.js') && scriptAt('missions/career-look.js') > scriptAt('ui/career-toast.js') && scriptAt('missions/career-look.js') < scriptAt('ui/ui-hud.js'), 'career-look.js loads after goals, streak, toast and achievements glue and before ui-*.js');

const simBundle = ['sim-runtime.js', 'replay-runtime.js'].map(file => fs.readFileSync(path.join(JS_DIR, '..', 'server', file), 'utf8')).join('\n');
ok(!/career-(look|rewards)/.test(simBundle), 'the headless sim and replay bundles do not include the career files');
for (const file of ['career-rewards.js', 'career-look.js']) {
  const text = source('missions/' + file);
  ok(text.split('\n').length <= 181 && !/\/\/|\/\*/.test(text), `${file} stays within 180 lines without comments`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
